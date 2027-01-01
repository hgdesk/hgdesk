// md 글 다루기: 고치지 않은 것은 한 바이트도 달라지지 않아야 한다
import assert from 'node:assert/strict'
import test from 'node:test'
import { decode, encode, linesOf, readMd, titleOf } from '../src/마크다운/text.js'

const b = (t) => new TextEncoder().encode(t)
const s = (x) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(x)
const edit = (from, f) => s(encode(b(from), f(decode(b(from)).text)))

test('고치지 않으면 그대로', () => {
  for (const t of ['', '\n', '가', '가\n나', '가\r\n나\r\n', '가\r\n나\n다\r라\r\n', '\uFEFF# 가\r\n나', '끝 빈칸  \r\n\r\n\r\n', '😀\n한글']) assert.equal(edit(t, (x) => x), t)
})
test('고친 줄 말고는 줄바꿈이 그대로', () => {
  assert.equal(edit('가\r\n나\r\n다\r\n', (x) => x.replace('나', '나나\n새 줄')), '가\r\n나나\r\n새 줄\r\n다\r\n')
  assert.equal(edit('가\n나\r\n다\n라\n', (x) => x.replace('다', '다다')), '가\n나\r\n다다\n라\n')
  assert.equal(edit('가\r\n나\n다', (x) => x.replace('나\n', '')), '가\r\n다')
  assert.equal(edit('가\r\n나', (x) => x + '\n다\n'), '가\r\n나\r\n다\r\n')
  assert.equal(edit('\uFEFF가\r\n나', (x) => '새' + x), '\uFEFF새가\r\n나')
  assert.equal(edit('가\r\n나', () => ''), '')
})
test('글자 형식', () => {
  assert.deepEqual(decode(new Uint8Array([0xB0, 0xA1])), { text: '가', utf8: false })
  assert.deepEqual(decode(new Uint8Array([0xFF, 0xFE, 0x00, 0xAC])), { text: '가', utf8: false })
  assert.throws(() => decode(new Uint8Array([1, 0, 2, 0])), /UNSUPPORTED/)
})
test('제목', () => {
  assert.equal(titleOf('---\n# 설정\n---\n```\n# 코드\n```\n글\n## **회의** [준비](a.md) ##\n# 나중'), '회의 준비')
  assert.equal(titleOf('#태그\n글'), '')
})
test('목록에 쓸 것', () => {
  const [x] = readMd(b('# 회의 준비\n\n작성일: 2026. 3. 4.\n\n| 품목 | 수 |\n|---|---|\n| **토너** | 3 |\n- [ ] 할 일')).items
  assert.deepEqual([x.title, x.date, x.of], ['회의 준비', [2026, 3, 4], 1])
  assert.deepEqual(linesOf(b('# 가\n\n|---|---|\n- 나')), ['가', '나'])
  assert.ok(x.text.includes('| 토너 | 3 |'))
  assert.equal(readMd(b('')).items[0].title, '')
})
