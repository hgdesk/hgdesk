// 워드에서 고친 것만 원본에 넣기(src/워드)를 확인한다. o = 연 파일, a = 편집기가 그대로 다시 저장한 것, b = 고친 뒤 저장한 것
// 편집기가 하는 짓을 흉내 낸 작은 문서로 본다: 모르는 것을 버리고, 이름과 번호를 새로 붙이고, 빈 속성을 적는다
import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { checkWord, settleWord } from '../src/워드/ops.js'

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
const doc = (body, { rels = [], parts = {} } = {}) => zipSync(Object.fromEntries(Object.entries({
  '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
  'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map(([id, type, to, out]) => `<Relationship Id="${id}" Type="${REL}${type}" Target="${to}"${out ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`,
  ...parts,
}).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])))
const run = (o, a, b) => settleWord(null, { o, a, b })
const body = (z) => strFromU8(unzipSync(z)['word/document.xml'])
const p = (t, pr = '', rp = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}<w:r>${rp && `<w:rPr>${rp}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
const ed = (t, pr = '', rp = '') => `<w:p><w:pPr><w:pBdr></w:pBdr><w:spacing /><w:ind />${pr}</w:pPr><w:r><w:rPr>${rp}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r></w:p>` // 편집기가 적는 꼴
const PAGE = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:docGrid w:linePitch="360"/></w:sectPr>'
const PAGE2 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>'
const same = (o, r, but) => { const [x, y] = [o, r].map((z) => unzipSync(z)); for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (k !== but) assert.deepEqual(x[k], y[k], k) }

const O = p('첫째 줄', '<w:wordWrap w:val="0"/>') + p('둘째 줄', '', '<w:w w:val="90"/>') + p('셋째 줄')

test('고치지 않았으면 아무것도 하지 않는다', () => {
  const a = doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 줄') + PAGE2)
  assert.equal(run(doc(O + PAGE), a, a).kind, 'none')
})

test('고친 문단만 바뀌고 편집기가 버린 것은 남는다', () => {
  const o = doc(O + PAGE)
  const r = run(o, doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 줄') + PAGE2), doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 고친 줄') + PAGE2))
  assert.equal(r.kind, 'part')
  const t = body(r.bytes)
  assert.ok(t.includes('셋째 고친 줄') && !t.includes('셋째 줄'))
  assert.ok(t.includes(p('첫째 줄', '<w:wordWrap w:val="0"/>')) && t.includes(p('둘째 줄', '', '<w:w w:val="90"/>')) && t.includes('<w:docGrid w:linePitch="360"/>'))
  same(o, r.bytes, 'word/document.xml')
})

test('모양만 바꾼 문단에도 편집기가 버린 것은 남는다', () => {
  const r = run(doc(O + PAGE), doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 줄') + PAGE2), doc(ed('첫째 줄', '<w:jc w:val="center"/>') + ed('둘째 줄', '', '<w:b/>') + ed('셋째 줄') + PAGE2))
  const t = body(r.bytes)
  assert.match(t, /<w:wordWrap w:val="0"\/><w:jc w:val="center"\/>/)
  assert.match(t, /<w:b\/><w:w w:val="90"\/>/)
})

test('문단을 넣고 지우고 나눈다', () => {
  const o = doc(O + PAGE)
  const a = doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 줄') + PAGE2)
  const say = (b) => [...body(run(o, a, doc(b + PAGE2)).bytes).matchAll(/<w:p>.*?<\/w:p>/g)].map((m) => m[0].replace(/<[^>]+>/g, ''))
  assert.deepEqual(say(ed('첫째 줄') + ed('끼운 줄') + ed('둘째 줄') + ed('셋째 줄')), ['첫째 줄', '끼운 줄', '둘째 줄', '셋째 줄'])
  assert.deepEqual(say(ed('첫째 줄') + ed('셋째 줄')), ['첫째 줄', '셋째 줄'])
  assert.deepEqual(say(ed('첫째 줄') + ed('둘째') + ed(' 줄') + ed('셋째 줄')), ['첫째 줄', '둘째', ' 줄', '셋째 줄'])
})

test('표의 고친 칸만 바뀐다', () => {
  const cell = (t, f, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/>${pr}</w:tcPr>${f(t)}</w:tc>`
  const tbl = (f, rows, pr, more = '') => `<w:tbl><w:tblPr>${pr}<w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>${rows.map((r) => `<w:tr>${r.map((t) => cell(t, f, more)).join('')}</w:tr>`).join('')}</w:tbl>`
  const DIA = '<w:tcBorders><w:tl2br w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tcBorders>'
  const o = doc(tbl(p, [['가', '나'], ['다', '라']], '', DIA) + p('끝') + PAGE)
  const r = run(o, doc(tbl(ed, [['가', '나'], ['다', '라']], '') + ed('끝') + PAGE2), doc(tbl(ed, [['가', '나'], ['다', '라마']], '') + ed('끝') + PAGE2))
  assert.equal(r.kind, 'part')
  assert.equal(body(r.bytes).split('w:tl2br').length, 5)
  assert.ok(body(r.bytes).includes('라마'))
  const more = run(o, doc(tbl(ed, [['가', '나'], ['다', '라']], '') + ed('끝') + PAGE2), doc(tbl(ed, [['가', '나'], ['새', '줄'], ['다', '라']], '') + ed('끝') + PAGE2))
  assert.equal(body(more.bytes).split('<w:tr>').length, 4)
  assert.equal(body(more.bytes).split('w:tl2br').length, 5)
})

test('연결 번호가 달라도 같은 그림으로 보고, 새 그림은 새 번호로 들인다', () => {
  const pic = (id) => `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1" cy="1"/><wp:docPr id="1" name="그림"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  const [one, two] = [strToU8('그림하나'), strToU8('그림둘')]
  const o = doc(pic('rId7') + p('글') + PAGE, { rels: [['rId7', 'image', 'media/image1.png']], parts: { 'word/media/image1.png': one } })
  const a = doc(pic('rId3') + ed('글') + PAGE2, { rels: [['rId3', 'image', 'media/image9.png']], parts: { 'word/media/image9.png': one } })
  assert.equal(run(o, a, a).kind, 'none')
  const r = run(o, a, doc(pic('rId4') + ed('글') + pic('rId7') + PAGE2, { rels: [['rId4', 'image', 'media/image2.png'], ['rId7', 'image', 'media/image1.png']], parts: { 'word/media/image2.png': one, 'word/media/image1.png': two } }))
  const z = unzipSync(r.bytes)
  const rels = Object.fromEntries([...strFromU8(z['word/_rels/document.xml.rels']).matchAll(/Id="(\w+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2]]))
  const ids = [...body(r.bytes).matchAll(/r:embed="(\w+)"/g)].map((m) => strFromU8(z['word/' + rels[m[1]]]))
  assert.deepEqual(ids, ['그림하나', '그림둘'])
})

test('주석을 넣으면 번호가 이어지고 구분선은 세지 않는다', () => {
  const note = (id, t) => `<w:footnote w:id="${id}">${p(t)}</w:footnote>`
  const line = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
  const f = (more) => ({ rels: [['rId1', 'footnotes', 'footnotes.xml']], parts: { 'word/footnotes.xml': `<w:footnotes ${NS}>${line}${more}</w:footnotes>` } })
  const r = run(doc(p('글') + PAGE), doc(ed('글') + PAGE2, f('')), doc(`<w:p><w:r><w:t>글</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p>` + PAGE2, f(note(2, '주석 글'))))
  assert.equal(r.kind, 'part')
  const z = unzipSync(r.bytes)
  const id = body(r.bytes).match(/footnoteReference w:id="(\d+)"/)[1]
  assert.match(strFromU8(z['word/footnotes.xml']), new RegExp(`<w:footnote w:id="${id}">.*주석 글`))
})

test('통째로 저장해야 하면 함께 빠지는 것을 알려 준다', () => {
  const o = doc(O + PAGE)
  const a = doc(ed('첫째 줄') + ed('둘째 줄') + ed('셋째 줄') + PAGE2)
  const b = doc(ed('고침') + PAGE2)
  const r = settleWord(null, { o, a, b, all: true })
  assert.equal(r.kind, 'whole')
  assert.equal(r.bytes, b)
  assert.deepEqual(r.lost.map((x) => x.what), ['줄 격자', '글자 단위 줄바꿈', '글자 너비'])
})

test('읽지 못하는 것이면 합치지 않는다', () => {
  const a = doc(ed('첫째 줄') + PAGE2)
  const r = run(doc('<w:p><w:r><w:t>첫째 줄</w:t></w:p>'), a, doc(ed('고친 줄') + PAGE2))
  assert.equal(r.kind, 'whole')
  assert.ok(r.lost.length)
  assert.throws(() => checkWord(null, { buf: doc('<w:p><w:r></w:p>').buffer }))
  assert.equal(checkWord(null, { buf: a.slice().buffer }).pages, 1)
})
