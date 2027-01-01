// 엑셀 글 읽기를 확인한다. EXCEL = 가짜 엑셀 폴더(tests/excel/make_view.py). 없으면 숫자 모양만 본다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { readExcel, shown } from '../src/읽기/excel.js'

test('숫자 모양', () => {
  const is = (n, code, want, id = 164) => assert.equal(shown(n, code, id, false), want, code)
  is(46380, 'yyyy"년" m"월" d"일"', '2026.12.24.')
  is(46380.75, 'yyyy-mm-dd hh:mm', '2026.12.24. 18:00')
  is(46380, 'yyyy"년" m"월"', '2026.12.')
  is(0.5, '[$-412]AM/PM h:mm', '12:00')
  is(46380, undefined, '2026.12.24.', 14)
  is(46380, undefined, '46380', 0)
  is(1234567, '_-* #,##0_-;-* #,##0_-;_-* "-"_-;_-@_-', '1,234,567')
  is(1234567, '#,##0,', '1,235')
  is(1234567, '#,##0"원"', '1,234,567원')
  is(0.125, '0.0%', '12.5%')
  is(0.1 + 0.2, 'General', '0.3')
  is(5, '[Red]0', '5')
  is(1012345678, '000-0000-0000', '1012345678')
})

const sheet = (rows, more = '') => zipSync(Object.fromEntries(Object.entries({
  '_rels/.rels': '<Relationships><Relationship Id="a" Type="http://x/officeDocument" Target="/xl/book.xml"/></Relationships>',
  'xl/book.xml': '<x:workbook xmlns:r="r"><x:sheets><x:sheet name="가&amp;나" sheetId="1" r:id="q"/><x:sheet name="숨김" state="veryHidden" sheetId="2" r:id="z"/></x:sheets></x:workbook>',
  'xl/_rels/book.xml.rels': '<Relationships><Relationship Id="q" Type="http://x/worksheet" Target="sheets/s1.xml"/><Relationship Id="s" Type="http://x/sharedStrings" Target="sst.xml"/></Relationships>',
  'xl/sst.xml': '<sst><si><t/></si><si><r><t>두 </t></r><r><rPr><b/></rPr><t xml:space="preserve">조각</t></r><rPh sb="0" eb="1"><t>발음</t></rPh></si></sst>',
  'xl/sheets/s1.xml': `<x:worksheet><x:sheetData>${rows}</x:sheetData>${more}</x:worksheet>`,
}).map(([k, v]) => [k, strToU8(v)])))
test('다른 프로그램이 만든 모양', () => {
  const r = readExcel(sheet('<x:row r="1"/><x:row r="2"><x:c r="A2" s="1"/><x:c r="B2" t="s"><x:v>1</x:v></x:c><x:c r="C2" t="inlineStr"><x:is><x:t>바로 &lt;쓴&gt; 글</x:t></x:is></x:c><x:c r="D2" t="e"><x:v>#REF!</x:v></x:c><x:c r="E2"><x:v>7</x:v></x:c></x:row>'))
  assert.equal(r.pages, 1)
  assert.equal(r.items[0].text, '가&나\n두 조각\n바로 <쓴> 글\n7')
})
test('빈 시트, 엑셀이 아닌 것', () => {
  assert.equal(readExcel(sheet('')).items[0].title, '')
  assert.throws(() => readExcel(strToU8('<html>')), /지원하지 않는/)
  assert.throws(() => readExcel(zipSync({ 'a.txt': strToU8('a') })), /지원하지 않는/)
})

const D = process.env.EXCEL
test('가짜 엑셀', { skip: !D && 'EXCEL 폴더 없음' }, () => {
  const read = (n) => readExcel(new Uint8Array(fs.readFileSync(path.join(D, n))))
  const a = read('견적 가나상사.xlsx').items[0]
  assert.deepEqual([a.title, a.date, a.biz, a.won], ['견적서', [2025, 12, 1], '가나상사', 120000])
  const b = read('물품 대장.xlsx')
  assert.deepEqual([b.pages, b.items[0].title, b.items[0].date, b.items[0].biz], [2, '2026년 물품 대장', null, ''])
  assert.ok(b.items[0].text.includes('둘째시트글') && !b.items[0].text.includes('숨긴글자'))
  const t = new Set(read('옛 대장.xls').items[0].text.split('\n'))
  for (let i = 1; i <= 900; i++) assert.ok(t.has(`${i}번째 줄 ` + '가나다 ABC '.repeat(i % 9 + 1) + `끝${i}`), i + '')
  assert.ok(t.has('글로 나온 수식') && t.has('1350') && t.has('2026.2.3.'))
  assert.throws(() => read('암호.xlsx'), /암호/)
  assert.throws(() => read('깨진 엑셀.xlsx'))
})
