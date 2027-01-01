// 고친 엑셀을 원본에 넣는 일을 작은 파일로 확인한다(엑셀·GridCraft 없이)
import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { lost } from '../src/엑셀/loss.js'
import { settleOp } from '../src/엑셀/ops.js'
import { settle } from '../src/엑셀/settle.js'
import { sheetsOf } from '../src/읽기/excel.js'

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const rel = (id, type, to) => `<Relationship Id="${id}" Type="${DOC}/${type}" Target="${to}"/>`
const font = (n) => `<font><name val="맑은 고딕"/><sz val="${n}"/></font>`
const xf = (f, more = '') => `<xf numFmtId="0" fontId="${f}" fillId="0" borderId="0" xfId="0"${more}/>`
const styles = (fonts, xfs) => `<styleSheet xmlns="${MAIN}"><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`
const sst = (...l) => `<sst xmlns="${MAIN}">${l.map((x) => `<si><t>${x}</t></si>`).join('')}</sst>`
const sheet = (rows, more = '') => `<worksheet xmlns="${MAIN}"><dimension ref="A1:B2"/><sheetData>${rows}</sheetData>${more}</worksheet>`
const pack = (o) => zipSync(Object.fromEntries(Object.entries({
  '[Content_Types].xml': '<Types/>',
  '_rels/.rels': `<Relationships xmlns="${REL}">${rel('a', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
  'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${DOC}"><sheets><sheet name="가" sheetId="1" r:id="q"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${REL}">${rel('q', 'worksheet', 'worksheets/sheet1.xml')}${rel('s', 'sharedStrings', 'sharedStrings.xml')}${rel('t', 'styles', 'styles.xml')}</Relationships>`,
  'xl/other.bin': '프로그램이 모르는 것',
  ...o,
}).map(([k, v]) => [k, strToU8(v)])))
const S = 'xl/worksheets/sheet1.xml'
const W = 'xl/sharedStrings.xml'
const T = 'xl/styles.xml'
const row = (n, ...c) => `<row r="${n}">${c.join('')}</row>`
const c = (r, v, more = ' t="s"') => `<c r="${r}"${more}><v>${v}</v></c>`

const look = styles([font(11), font(20)], [xf(0), xf(1)])
const O = pack({ [S]: sheet(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1)) + row(2, c('A2', 5, '')), '<extLst><ext uri="모르는것"/></extLst>'), [W]: sst('제목', '둘째'), [T]: look })
// 프로그램이 그대로 다시 저장하면 모르는 것(extLst, other.bin)이 빠진다고 하자
const again = (rows, words, l = look) => { const z = unzipSync(pack({ [S]: sheet(rows), [W]: words, [T]: l })); delete z['xl/other.bin']; return zipSync(z) }
const base = row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1)) + row(2, c('A2', 5, ''))
const A = again(base, sst('제목', '둘째'))
const part = (b, n) => strFromU8(unzipSync(b)[n])
const words = (b) => sheetsOf(b)[0].rows.map((r) => r.map((x) => x.t).join()).join('/')

test('고치지 않았으면 저장할 것도 없음', () => {
  assert.equal(settle(O, A, A.slice()).kind, 'none')
})

test('글과 숫자를 고치면 그 칸만 바뀌고 모르는 것도 남음', () => {
  const r = settle(O, A, again(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1)) + row(2, c('A2', 7, ''), c('B2', 0)), sst('제목', '고친 &lt;글&gt;')))
  assert.equal(r.kind, 'part', r.why)
  assert.equal(words(r.bytes), '제목,고친 <글>/7,제목')
  assert.match(part(r.bytes, S), /모르는것/)
  assert.equal(part(r.bytes, 'xl/other.bin'), '프로그램이 모르는 것')
  assert.equal(part(r.bytes, T), look)
  assert.deepEqual(settle(O, A, again(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1)) + row(2, c('A2', 7, ''), c('B2', 0)), sst('제목', '고친 &lt;글&gt;'))).bytes, r.bytes, '같은 것을 고치면 같은 파일')
})

test('새 서식은 원본의 서식 표 뒤에 더함', () => {
  const r = settle(O, A, again(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1, ' s="2" t="s"')) + row(2, c('A2', 5, '')), sst('제목', '둘째'), styles([font(11), font(20), font(33)], [xf(0), xf(1), xf(2)])))
  assert.equal(r.kind, 'part', r.why)
  assert.match(part(r.bytes, T), /<sz val="20"\/>.*<sz val="33"\/>/)
  assert.match(part(r.bytes, S), /r="A1" s="1"/)
  assert.match(part(r.bytes, S), /<c r="B1"[^>]* s="2"/)
})

test('시트 설정까지 바뀌면 통째로 저장하고, 함께 달라지는 것을 알려 줌', () => {
  const b = again(base, sst('제목', '둘째')).slice()
  const z = unzipSync(b)
  z[S] = strToU8(sheet(base, '<pageMargins left="1" right="1" top="1" bottom="1" header="0" footer="0"/>'))
  const r = settle(O, A, zipSync(z))
  assert.equal(r.kind, 'whole')
  const less = again(row(1, c('A1', 0, ' s="1" t="s"')) + row(2, c('A2', 5, '')), sst('제목'))
  assert.deepEqual(lost(O, less).map((x) => [x.sheet, x.what, x.n]).filter((x) => x[1] === '글'), [['가', '글', 1]])
  assert.deepEqual(lost(O, A).map((x) => [x.what, x.n]), [['그 밖의 내용', 1]], '프로그램이 모르는 부품이 빠지면 그것도 알림')
  assert.deepEqual(lost(O, O), [])
})

test('한셀이 저장한 파일(앞붙임, 감싼 서식)도 번호가 밀리지 않음', () => {
  const x = (s) => s.replace(/<(\/?)(?=[a-z])/gi, '<$1x:').replace(`xmlns="${MAIN}"`, `xmlns:x="${MAIN}"`)
  const wrap = (s) => `<mc:AlternateContent xmlns:mc="mc"><mc:Choice xmlns:hs="hs" Requires="hs">${s}</mc:Choice><mc:Fallback>${s}</mc:Fallback></mc:AlternateContent>`
  const han = pack({
    [S]: x(sheet(base)), [W]: x(sst('제목', '둘째')),
    [T]: x(styles([font(11), font(20)], [xf(0), xf(1)])).replace(x(font(11)), wrap(x(font(11)))).replace(x(xf(0, '')), wrap(x(xf(0, '')))),
  })
  assert.equal(part(han, T).split('AlternateContent>').length, 3)
  assert.deepEqual(lost(han, A).map((x) => x.what), ['그 밖의 내용'], '서식과 글은 그대로')
  const r = settle(han, A, again(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1, ' s="2" t="s"')) + row(2, c('A2', 5, '')), sst('제목', '고침'), styles([font(11), font(20), font(33)], [xf(0), xf(1), xf(2)])))
  assert.equal(r.kind, 'part', r.why)
  assert.equal(words(r.bytes), '제목,고침/5')
  assert.match(part(r.bytes, S), /<c r="B1"[^>]* s="2"/)
})

test('이어진 수식의 첫 칸을 고쳐도 같은 묶음의 수식이 깨지지 않음', () => {
  const f = (r, x, v, more = '') => `<c r="${r}"${more}><f${x}</f><v>${v}</v></c>`
  const n = (r, v) => `<c r="${r}"><v>${v}</v></c>`
  const o = pack({ [S]: sheet(row(1, n('A1', 1), f('C1', ' t="shared" ref="C1:C3" si="0">A1*2', 2)) + row(2, n('A2', 2), '<c r="C2"><f t="shared" si="0"/><v>4</v></c>') + row(3, n('A3', 3), '<c r="C3"><f t="shared" si="0"/><v>6</v></c>')), [W]: sst(), [T]: look })
  const g = (c1, a2, c2, s = '') => again(row(1, n('A1', 1), f('C1', `>${c1}`, 2)) + row(2, n('A2', a2), f('C2', '>A2*2', c2)) + row(3, n('A3', 3), f('C3', '>A3*2', 6, s)), sst())
  // 첫 칸의 수식, 둘째 칸의 답(A2 를 고침), 셋째 칸의 서식이 함께 바뀜
  const r = settle(o, g('A1*2', 2, 4), g('A1*5', 9, 18, ' s="1"'))
  assert.equal(r.kind, 'part', r.why)
  const x = part(r.bytes, S)
  assert.doesNotMatch(x, /t="shared"/)
  assert.match(x, /<c r="C1"[^>]*><f>A1\*5<\/f>/)
  assert.match(x, /<c r="C2"[^>]*><f>A2\*2<\/f><v>18<\/v>/)
  assert.match(x, /<c r="C3"[^>]*s="1"[^>]*><f>A3\*2<\/f><v>6<\/v>/)
  assert.match(part(r.bytes, 'xl/workbook.xml'), /fullCalcOnLoad="1"/)
  // 첫 칸이 없어진 묶음은 깨진 것으로 본다
  const torn = unzipSync(o)
  torn[S] = strToU8(strFromU8(torn[S]).replace(/<f t="shared" ref[\s\S]*?<\/f>/, '<f>A1*5</f>'))
  assert.ok(lost(o, zipSync(torn)).some((e) => e.what === '수식' && e.n === 3))
})

test('줄이 밀리면 프로그램이 모르는 것이 옛 자리에 남으므로 통째로', () => {
  const z = '<c r="A1" t="s"><v>0</v></c>'
  const down = row(1, z) + row(2, '') + row(3, c('A3', 1))
  const lines = row(1, z) + row(2, c('A2', 1))
  const o = (more) => { const f = unzipSync(pack({ [S]: sheet(lines, more), [W]: sst('제목', '둘째'), [T]: look })); delete f['xl/other.bin']; return zipSync(f) }
  const [a, b] = [again(lines, sst('제목', '둘째')), again(down, sst('제목', '둘째'))]
  assert.equal(settle(o(''), a, b).kind, 'part')
  const spark = '<extLst><ext><x14:sparklineGroups xmlns:x14="x"><x14:sparkline><xm:f xmlns:xm="m">A1</xm:f><xm:sqref xmlns:xm="m">B2</xm:sqref></x14:sparkline></x14:sparklineGroups></ext></extLst>'
  assert.equal(settle(o(spark), a, b).kind, 'whole')
  // 통째로 저장해도 수식이 있으면 엑셀이 열 때 다시 계산한다
  const f = z + '<c r="B1"><f>1+1</f><v>2</v></c>'
  const math = settle(o(spark), again(row(1, f) + row(2, c('A2', 1)), sst('제목', '둘째')), again(row(1, f) + row(2, '') + row(3, c('A3', 1)), sst('제목', '둘째')))
  assert.equal(math.kind, 'whole')
  assert.match(part(math.bytes, 'xl/workbook.xml'), /<calcPr[^>]*fullCalcOnLoad="1"/)
  assert.doesNotMatch(part(settle(o(spark), a, b).bytes, 'xl/workbook.xml'), /fullCalcOnLoad/)
  assert.equal(settle(o(spark), a, again(row(1, z) + row(2, c('A2', 0)), sst('제목', '둘째'))).kind, 'part', '밀리지 않으면 그 칸만')
})

test('배율만 바꾼 것은 고친 것이 아니고, 칸을 함께 고치면 배율도 적음', () => {
  const zoom = (b, n) => { const z = unzipSync(b); z[S] = strToU8(strFromU8(z[S]).replace('<sheetData>', `<sheetViews><sheetView${n ? ` zoomScale="${n}" zoomScaleNormal="${n}"` : ''} workbookViewId="0"/></sheetViews><sheetData>`)); return zipSync(z) }
  assert.equal(settle(O, zoom(A), zoom(A, 150)).kind, 'none')
  const r = settle(O, zoom(A), zoom(again(row(1, c('A1', 0, ' s="1" t="s"'), c('B1', 1)) + row(2, c('A2', 7, '')), sst('제목', '둘째')), 150))
  assert.equal(r.kind, 'part', r.why)
  assert.match(part(r.bytes, S), /<sheetView zoomScale|<sheetView[^>]* zoomScale="150"/)
  assert.match(part(r.bytes, S), /모르는것/)
})

test('통째로 저장해도 매크로 이름표를 다시 달고, 수식이 있으면 다시 계산하게 함', () => {
  const edit = (b, f) => { const z = Object.fromEntries(Object.entries(unzipSync(b)).map(([k, v]) => [k, strFromU8(v)])); f(z); return zipSync(Object.fromEntries(Object.entries(z).map(([k, v]) => [k, strToU8(v)]))) }
  const code = (z) => { z['xl/vbaProject.bin'] = '매크로'; z[S] = z[S].replace('<dimension', '<sheetPr codeName="Sheet1"/><dimension'); z['xl/workbook.xml'] = z['xl/workbook.xml'].replace('<sheets>', '<workbookPr codeName="ThisWorkbook"/><sheets>') }
  const bare = (z) => { z['xl/workbook.xml'] = z['xl/workbook.xml'].replace('<sheets>', '<workbookPr/><sheets>') }
  const f = '<c r="B1"><f>1+1</f><v>2</v></c>'
  const [a, b] = [row(1, f) + row(2, c('A2', 1)), row(1, f) + row(2, '') + row(3, c('A3', 1))].map((x) => edit(again(x, sst('제목', '둘째')), bare))
  const r = settle(edit(O, code), a, b)
  assert.equal(r.kind, 'whole')
  assert.equal(r.cut, 0)
  assert.match(part(r.bytes, S), /<sheetPr codeName="Sheet1"/)
  assert.match(part(r.bytes, 'xl/workbook.xml'), /<workbookPr codeName="ThisWorkbook"[\s\S]*fullCalcOnLoad="1"/)
})

test('견주지 못하는 파일도 새 파일로는 저장할 수 있음', () => {
  const r = settleOp(null, { o: strToU8('엑셀 아님'), a: A, b: again(base, sst('제목', '고침')) })
  assert.equal(r.kind, 'whole')
  assert.deepEqual(r.lost.map((x) => x.what), ['확인하지 못한 내용'])
})
