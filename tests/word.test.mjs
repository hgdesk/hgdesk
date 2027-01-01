// 워드 글 읽기를 확인한다. WORD = 가짜 워드 폴더(tests/word/make.py). 없으면 만든 xml 만 본다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { linesWord, readWord } from '../src/읽기/word.js'

const p = (t, size, more = '') => `<w:p><w:pPr>${more}<w:rPr><w:sz w:val="80"/></w:rPr></w:pPr><w:r><w:rPr>${size ? `<w:sz w:val="${size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
const docx = (body, more = {}) => zipSync(Object.fromEntries(Object.entries({
  '_rels/.rels': '<Relationships><Relationship Id="a" Type="http://x/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml': `<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`,
  'docProps/app.xml': '<Properties><Pages>7</Pages></Properties>',
  ...more,
}).map(([k, v]) => [k, strToU8(v)])))

test('제목은 본문보다 큰 글', () => {
  const r = readWord(docx(p('가나다 사무소', 40) + p('작성일: 2027. 1. 4.') + p('본문 글이 이어집니다. 본문 글이 이어집니다.')))
  assert.equal(r.pages, 7)
  assert.equal(r.items[0].title, '가나다 사무소')
  assert.deepEqual(r.items[0].date, [2027, 1, 4])
  assert.equal(r.items.length, 1)
})

test('모양(스타일)에 적힌 크기와 물려받은 크기', () => {
  const styles = '<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="a"/><w:style w:type="paragraph" w:styleId="T"><w:basedOn w:val="a"/><w:rPr><w:sz w:val="52"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="U"><w:basedOn w:val="T"/></w:style></w:styles>'
  const rels = '<Relationships><Relationship Id="s" Type="http://x/styles" Target="styles.xml"/></Relationships>'
  const r = readWord(docx(p('앞 글') + p('물려받은 제목', 0, '<w:pStyle w:val="U"/>') + p('본문 글이 이어집니다'), { 'word/styles.xml': styles, 'word/_rels/document.xml.rels': rels }))
  assert.equal(r.items[0].title, '물려받은 제목')
})

test('지운 글과 겹쳐 적힌 글은 빼고, 표와 글상자는 읽는다', () => {
  const box = '<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent><w:p><w:r><w:t>글상자</w:t></w:r></w:p></w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent><w:p><w:r><w:t>글상자</w:t></w:r></w:p></w:txbxContent></mc:Fallback></mc:AlternateContent><w:t>상자 밖</w:t></w:r></w:p>'
  const cell = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`
  const table = `<w:tbl><w:tr>${cell('합계')}${cell('1,234,000')}</w:tr><w:tr>${cell('<![CDATA[]]>')}<w:tc><w:tbl><w:tr>${cell('안쪽 표')}</w:tr></w:tbl><w:p/></w:tc></w:tr></w:tbl>`
  const gone = '<w:p><w:del><w:r><w:delText>지운 글</w:delText></w:r></w:del><w:moveFrom><w:r><w:t>옮긴 글</w:t></w:r></w:moveFrom><w:r><w:t>두 </w:t></w:r><w:r><w:t>조각 &amp; 글</w:t><w:tab/><w:t>탭 뒤</w:t><w:br/><w:t>다음 줄</w:t></w:r></w:p>'
  const b = docx(box + table + gone)
  assert.deepEqual(linesWord(b), ['글상자', '상자 밖', '합계', '1,234,000', '안쪽 표', '두 조각 & 글 탭 뒤', '다음 줄'])
  assert.equal(readWord(b).items[0].won, 1234000)
})

test('머리말과 각주는 찾기에만 쓴다', () => {
  const rels = '<Relationships><Relationship Id="h" Type="http://x/header" Target="header1.xml"/><Relationship Id="f" Type="http://x/footnotes" Target="footnotes.xml"/></Relationships>'
  const b = docx(p('본문'), { 'word/_rels/document.xml.rels': rels, 'word/header1.xml': '<w:hdr>' + p('머리말') + '</w:hdr>', 'word/footnotes.xml': '<w:footnotes>' + p('각주') + '</w:footnotes>' })
  assert.equal(readWord(b).items[0].text, '본문\n각주\n머리말')
  assert.deepEqual(linesWord(b), ['본문'])
})

test('워드가 아닌 파일', () => {
  assert.throws(() => readWord(strToU8('{\\rtf1')), /지원하지 않는/)
  assert.throws(() => readWord(zipSync({ 'a.txt': strToU8('a') })), /지원하지 않는/)
})

const D = process.env.WORD
test('진짜 워드가 만든 파일', { skip: !D }, () => {
  const read = (n) => readWord(new Uint8Array(fs.readFileSync(path.join(D, n))))
  const now = read('공문.docx').items[0]
  const old = read('옛 공문.doc').items[0]
  for (const x of [now, old]) {
    assert.match(x.text, /복사용지 A4\n20\n23,000/)
    assert.equal(x.won, 1607000)
  }
  assert.equal(now.title, '가나다 사무소')
  assert.equal(read('보고서.docx').items[0].title, '2027년 사업 보고서')
  assert.match(read('보고서.docx').items[0].text, /출처는 가짜 자료집[\s\S]*숫자를 확인해 주세요[\s\S]*보고서\(가짜\)/)
  assert.match(read('옛 보고서.doc').items[0].text, /출처는 가짜 자료집[\s\S]*보고서\(가짜\)[\s\S]*숫자를 확인해 주세요/)
  assert.throws(() => read('암호 공문.docx'), /암호/)
})

test('옛 표에서 따로 정하지 않은 선만 지운다', { skip: !process.env.WORD }, async () => {
  const { mend, rowsOf } = await import('../word/old.js')
  const doc = new Uint8Array(fs.readFileSync(path.join(process.env.WORD, '옛 양식.doc')))
  const rows = rowsOf(doc)
  assert.deepEqual(rows.map((r) => r.length), [5, 5, 2, 2, 6, 6, 6, 3, 2])
  assert.ok(rows.flat().every((n) => n === 15))
  const line = (n) => `<w:${n} w:val="single" w:sz="12"/>`
  const cell = `<w:tc><w:tcPr><w:vAlign w:val="center"/><w:vAlign w:val="center"/><w:tcW w:w="1"/><w:tcBorders>${['top', 'left', 'bottom', 'right'].map(line).join('')}</w:tcBorders></w:tcPr><w:p/></w:tc>`
  const xml = (rows) => docx(`<w:tbl>${rows.map((n) => `<w:tr>${cell.repeat(n)}</w:tr>`).join('')}</w:tbl>`)
  const now = (rows) => strFromU8(unzipSync(mend(doc, xml(rows)))['word/document.xml'])
  const t = now([5, 5, 2, 2, 6, 6, 6, 3, 2])
  assert.ok(!t.includes('w:tcBorders') && t.includes('<w:tcPr><w:tcW w:w="1"/><w:vAlign w:val="center"/></w:tcPr>'))
  assert.ok(now([5, 5]).includes('w:tcBorders')) // 줄 수가 다르면 어느 줄인지 몰라 그대로 둔다
})
