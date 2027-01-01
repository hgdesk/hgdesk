// 화면에서 고른 글의 자리를 줄마다 네모 하나로 모은다

// 누운 글: 화면의 자리를 글이 똑바로 선 자리로 바꾸고(stand), 되돌린다(lay). a = 화면에서 글이 시계 방향으로 돈 각도
const AT = { 0: (x, y) => [x, y], 90: (x, y) => [y, -x], 180: (x, y) => [-x, -y], 270: (x, y) => [-y, x] }
const turn = (q, a) => { const [[x, y], [u, v]] = [AT[a](q.l, q.t), AT[a](q.r, q.b)]; return { l: Math.min(x, u), r: Math.max(x, u), t: Math.min(y, v), b: Math.max(y, v) } }

// 고른 글의 자리들 [{ l, t, r, b, a }] → 줄마다 네 모서리 [[왼위], [오른위], [왼아래], [오른아래]](글을 읽는 방향으로)
export const corners = (rects) => [0, 90, 180, 270].flatMap((a) => lines(rects.filter((q) => q.a === a).map((q) => turn(q, a)))
  .map((q) => [[q.l, q.t], [q.r, q.t], [q.l, q.b], [q.r, q.b]].map((p) => AT[(360 - a) % 360](...p))))

// 네모들 [{ l, t, r, b }] → 줄마다 하나로. 한 줄이라도 멀리 떨어진 것(표의 옆 칸)은 따로 둔다
export function lines(rects) {
  const rows = []
  for (const x of rects.filter((q) => q.r - q.l > 0.5 && q.b - q.t > 0.5).sort((a, b) => a.t - b.t)) {
    const row = rows.find((o) => Math.min(o.b, x.b) - Math.max(o.t, x.t) > Math.min(o.b - o.t, x.b - x.t) * 0.6)
    if (row) { row.all.push(x); row.t = Math.min(row.t, x.t); row.b = Math.max(row.b, x.b) } else rows.push({ t: x.t, b: x.b, all: [x] })
  }
  return rows.flatMap(({ all }) => {
    const out = []
    for (const x of all.sort((a, b) => a.l - b.l)) {
      const y = out.at(-1)
      if (y && x.l - y.r < (y.b - y.t) * 1.5) Object.assign(y, { t: Math.min(y.t, x.t), r: Math.max(y.r, x.r), b: Math.max(y.b, x.b) })
      else out.push({ ...x })
    }
    return out
  })
}

// 고른 범위 가운데 root 안에 든 글자들의 자리. 빈칸만 든 조각은 뺀다
export function rectsIn(range, root) {
  const out = []
  if (!range.intersectsNode(root)) return out
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!range.intersectsNode(n)) continue
    const r = document.createRange()
    r.setStart(n, n === range.startContainer ? range.startOffset : 0)
    r.setEnd(n, n === range.endContainer ? range.endOffset : n.length)
    if (!r.toString().trim()) continue
    const a = (Math.round((+root.querySelector('.textLayer')?.dataset.mainRotation + (parseFloat(n.parentElement.style.getPropertyValue('--rotate')) || 0)) / 90) * 90 % 360 + 360) % 360 || 0
    out.push(...[...r.getClientRects()].map((q) => ({ l: q.left, t: q.top, r: q.right, b: q.bottom, a })))
  }
  return out
}
