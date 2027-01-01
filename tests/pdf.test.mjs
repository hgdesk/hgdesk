import assert from 'node:assert/strict'
import test from 'node:test'
import { linesOf, pagesOf, titleOf } from '../src/PDF/page.js'
import { corners, lines } from '../src/PDF/pick.js'

const it = (str, height, hasEOL = true) => ({ str, height, hasEOL })
test('쪽 고르기', () => {
  assert.deepEqual(pagesOf('', 3), [1, 2, 3])
  assert.deepEqual(pagesOf('5, 1-3', 5), [1, 2, 3, 5])
  assert.deepEqual(pagesOf('1 ~ 2 4', 5), [1, 2, 4])
  assert.deepEqual(pagesOf('１', 4), [1]) // 전각
  assert.deepEqual(pagesOf('１－３，　５', 5), [1, 2, 3, 5])
  for (const t of ['0', '6', '3-1', '가', '1-', '-2', '1--2']) assert.equal(pagesOf(t, 5), null, t)
})
test('줄과 제목', () => {
  const l = linesOf([it('견 적 ', 24, false), it('서', 24), it('작성일: 2026. 3. 5.', 11), it('', 0), it('본문입니다', 11)])
  assert.deepEqual(l.map((x) => x.t), ['견 적 서', '작성일: 2026. 3. 5.', '본문입니다'])
  assert.equal(titleOf(l), '견적서')
  assert.equal(titleOf(linesOf([it('본문 첫 줄', 11), it('본문 둘째 줄', 11)])), '')
  assert.equal(titleOf(linesOf([it('2027년 사업', 20), it('추진 계획(안)', 20), it('본문이 길게 이어집니다', 11)])), '2027년 사업 추진 계획(안)')
  assert.equal(titleOf([]), '')
})
test('고른 글의 줄', () => {
  const q = (l, t, r, b, a = 0) => ({ l, t, r, b, a })
  const box = (l) => l.map((x) => [x.l, x.t, x.r, x.b])
  assert.deepEqual(box(lines([q(50, 10, 90, 22), q(10, 11, 48, 21), q(10, 30, 40, 42)])), [[10, 10, 90, 22], [10, 30, 40, 42]]) // 한 줄은 하나로
  assert.deepEqual(box(lines([q(10, 10, 40, 22), q(200, 10, 240, 22)])), [[10, 10, 40, 22], [200, 10, 240, 22]]) // 표의 옆 칸
  assert.deepEqual(box(lines([q(10, 10, 10.2, 22), q(10, 10, 40, 22)])), [[10, 10, 40, 22]]) // 빈 조각
  assert.deepEqual(corners([q(10, 10, 40, 22)]), [[[10, 10], [40, 10], [10, 22], [40, 22]]])
  assert.deepEqual(corners([q(100, 10, 112, 80, 90)]), [[[112, 10], [112, 80], [100, 10], [100, 80]]]) // 오른쪽으로 누운 글: 글의 위가 오른쪽
  assert.deepEqual(corners([q(100, 10, 112, 80, 270)]), [[[100, 80], [100, 10], [112, 80], [112, 10]]])
  assert.deepEqual(corners([q(100, 10, 112, 80, 90), q(120, 10, 132, 60, 90)]).length, 2) // 누운 두 줄은 따로
})
