// 가짜 문서로 읽기를 확인한다. FAKE = tests/fake.mjs 로 만든 폴더(없으면 건너뜀)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { extract } from '../src/읽기/extract.js'
import { summarize } from '../src/읽기/summarize.js'
import { findBiz, findDate, findWon } from '../src/읽기/facts.js'
import { forms } from '../src/목록/forms.js'
import { blank, cutPages } from '../src/새로쓰기/page.js'
import { cleanName } from '../src/새로쓰기/save.js'
import { trip } from '../src/새로쓰기/trip.js'
import { changes, near } from '../src/이력/diff.js'
import { engine } from './engine.mjs'

test('날짜', () => {
  assert.deepEqual(findDate(['1. 관련: 총무-3(2025.1.2.)', '기안일', '2025.3.4.']), [2025, 3, 4])
  assert.deepEqual(findDate(['1. 관련: 총무-3(2025.1.2.)', '행사는 2025년 12월 5일']), [2025, 12, 5])
  assert.deepEqual(findDate(["일자 : '25. 7. 9.(수)"]), [2025, 7, 9])
  assert.equal(findDate(['1. 관련: 총무-3(2025.1.2.)', '전화 010-1234-5678', '02.13.45']), null)
})
test('업체', () => {
  assert.equal(findBiz(['업 체 명', '가나상사']), '가나상사')
  assert.equal(findBiz(['가. 업체명: 다라전산']), '다라전산')
  assert.equal(findBiz(['업체명', '품목', '수량']), '')
  assert.equal(findBiz(['업체명', '성 명 (인)']), '')
})
test('금액', () => {
  assert.equal(findWon(['합 계', '68,000원']), 68000)
  assert.equal(findWon(['품목', '수량', '금액', '토너', '3', '68,000']), 0)
  assert.equal(findWon(['  가. 예산: 228,000원']), 228000)
  assert.equal(findWon(['(단위: 백만원)', '합계', '4,319']), 0)
  assert.equal(findWon(['합계', '2026']), 0)
})

const FAKE = process.env.FAKE
test('가짜 문서', { skip: !FAKE && 'FAKE 폴더 없음' }, async () => {
  const m = await engine()
  const T = JSON.parse(fs.readFileSync(path.join(FAKE, 'truth.json'), 'utf8'))
  const docs = []
  for (const name of Object.keys(T)) {
    const d = new m.HwpDocument(new Uint8Array(fs.readFileSync(path.join(FAKE, name))))
    const r = summarize(extract(d))
    d.free()
    assert.equal(r.items.length, T[name].length, name + ' 건수')
    r.items.forEach((x, i) => docs.push({ ...x, name, want: T[name][i] }))
  }
  const fm = forms(docs)
  for (const x of docs) {
    const got = x.form < 0 ? '모름' : fm[x.form].name
    assert.ok(got.startsWith(x.want) || x.want === '모름', `${x.name} ${x.n}: ${x.want} → ${got}`)
    assert.ok(x.text.length > 5, x.name + ' 글')
  }
  const many = docs.filter((x) => x.name === '구입품의서 2025.hwp')
  assert.ok(many.every((x) => x.biz && x.won && x.date && x.sub), '업체·금액·날짜')
  assert.ok(many.every((x) => x.title === '구입품의서'), '제목')
  // 글을 건마다 제대로 잘랐는지: 글 속 제목이 그 건의 제목과 같아야 한다
  for (const x of docs.filter((d) => d.of > 1 && d.sub)) assert.ok(x.text.includes(x.sub), `${x.name} ${x.n} 글 자리`)
})

test('파일 이름', () => {
  assert.equal(cleanName('3/4분기: 토너 구입?  2026-12-24. '), '3 4분기 토너 구입 2026-12-24')
  assert.equal(cleanName(' ... '), '새 문서')
})

test('한 페이지만 떼기', { skip: !FAKE && 'FAKE 폴더 없음' }, async () => {
  const m = await engine()
  const flat = (d, p) => JSON.parse(d.getPageTextLayout(p)).runs.map((r) => r.text).join('').replace(/\s/g, '')
  for (const [name, page] of [['구입품의서 2025.hwp', 6], ['구입품의서 2025.hwp', 11], ['구입품의서 2026.hwpx', 0], ['내부결재 모음.hwp', 2], ['회의 1.hwpx', 0], ['시간외 세 건.hwpx', 4]]) {
    const b = fs.readFileSync(path.join(FAKE, name))
    const src = new m.HwpDocument(new Uint8Array(b))
    const was = flat(src, page)
    src.free()
    const r = cutPages(m.HwpDocument, { buf: b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ext: name.split('.').pop(), pages: [page] })
    const d = new m.HwpDocument(r.bytes)
    assert.equal(r.pages, 1, name + ' 한 쪽')
    assert.equal(d.pageCount(), 1)
    // 시간외 세 건의 5페이지는 앞 페이지에서 이어지는 표가 있어, 그 표의 앞부분까지 들어온다
    if (name.startsWith('시간외')) assert.ok(flat(d, 0).endsWith(was) && flat(d, 0).length > was.length, name + ' 이어지는 표까지')
    else assert.equal(flat(d, 0), was, `${name} ${page + 1}페이지 글 그대로`)
    d.free()
  }
  assert.throws(() => cutPages(m.HwpDocument, { buf: fs.readFileSync(path.join(FAKE, '구입품의서 2025.hwp')), ext: 'hwp', pages: [99] }))
})

test('떨어진 여러 페이지 떼기', { skip: !FAKE && 'FAKE 폴더 없음' }, async () => {
  const m = await engine()
  const flat = (d, p) => JSON.parse(d.getPageTextLayout(p)).runs.map((r) => r.text).join('').replace(/\s/g, '')
  for (const [name, some] of [['구입품의서 2025.hwp', [1, 4, 5, 11]], ['구입품의서 2026.hwpx', [8, 0, 3]], ['내부결재 모음.hwp', [2, 3]], ['회의록 모음.hwpx', [0, 5]]]) {
    const b = fs.readFileSync(path.join(FAKE, name))
    const src = new m.HwpDocument(new Uint8Array(b))
    const was = [...some].sort((x, y) => x - y).map((p) => flat(src, p))
    src.free()
    const r = cutPages(m.HwpDocument, { buf: b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ext: name.split('.').pop(), pages: some })
    assert.equal(String.fromCharCode(...r.bytes.slice(0, 2)), 'PK', name + ' hwpx 로 만듦')
    const d = new m.HwpDocument(r.bytes)
    assert.deepEqual(Array.from({ length: d.pageCount() }, (_, p) => flat(d, p)), was, name)
    d.free()
  }
})

test('빈 한글 문서', { skip: !FAKE && 'FAKE 폴더 없음' }, async () => {
  const m = await engine()
  const d = new m.HwpDocument(blank(m.HwpDocument).bytes)
  assert.equal(d.pageCount(), 1)
  d.free()
})

test('바뀐 곳 찾기', () => {
  assert.deepEqual(changes(['가', '1원', '나'], ['가', '2원', '나']), [['1원', '2원']])
  assert.deepEqual(changes(['가', '나'], ['가', '새 줄', '나']), [['', '새 줄']])
  assert.deepEqual(changes(['가', '나', '다', '라'], ['나', '다', '마', '라']), [['가', ''], ['', '마']])
  assert.deepEqual(changes(['가'], ['가']), [])
  assert.deepEqual(near('합계 금 607,000원 임', '합계 금 650,000원 임'), ['… 607,000원 …', '… 650,000원 …'])
  assert.deepEqual(near('', '새 줄'), ['', '새 줄'])
})

test('고쳐도 되는 문서인지', { skip: !FAKE && 'FAKE 폴더 없음' }, async () => {
  const m = await engine()
  const read = (name) => { const b = fs.readFileSync(path.join(FAKE, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  for (const f of ['구입품의서 2025.hwp', '회의 1.hwpx']) assert.equal(trip(m.HwpDocument, { buf: read(f), ext: f.split('.').pop() }).loss, false, f)
})
