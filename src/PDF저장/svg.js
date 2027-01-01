// 엔진이 만든 쪽 그림(SVG) 글을 나무로 읽는다. 엔진이 쓰는 만큼만 안다
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (t) => (t.includes('&') ? t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : NAMED[n] ?? all)) : t)

// 마디 = { tag, a: { 이름: 값 }, kids, text, from, to, head }. from·to·head = 원래 글에서의 자리(그 부분만 떼어 그릴 때 쓴다)
export function parse(src) {
  const root = { tag: '', a: {}, kids: [], text: '' }
  const up = [root]
  for (const m of src.matchAll(TOKEN)) {
    const at = up.at(-1)
    if (m[5] !== undefined) at.text += plain(m[5])
    else if (m[1]) {
      if (up.length < 2 || at.tag !== m[2]) throw new Error('SVG')
      at.to = m.index + m[0].length
      up.pop()
    } else if (m[2]) {
      const a = {}
      for (const x of m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1]] = plain(x[2] ?? x[3])
      const node = { tag: m[2], a, kids: [], text: '', from: m.index, head: m.index + m[0].length, to: m.index + m[0].length }
      at.kids.push(node)
      if (!m[4]) up.push(node)
    }
  }
  if (up.length !== 1) throw new Error('SVG')
  return root.kids.find((k) => k.tag === 'svg')
}

// 자리 바꿈 [a b c d e f]
export const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
export function matrix(t) {
  let m = [1, 0, 0, 1, 0, 0]
  for (const [, name, list] of (t || '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = list.trim().split(/[\s,]+/).map(Number)
    if (name === 'translate') m = times(m, [1, 0, 0, 1, v[0], v[1] || 0])
    else if (name === 'scale') m = times(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0])
    else if (name === 'matrix') m = times(m, v)
    else if (name === 'rotate') {
      const r = v[0] * Math.PI / 180
      const [c, s, x, y] = [Math.cos(r), Math.sin(r), v[1] || 0, v[2] || 0]
      m = times(m, [c, s, -s, c, x - c * x + s * y, y - s * x - c * y])
    } else throw new Error('SVG')
  }
  return m
}

// 길(path)의 d → PDF 명령. 모두 절대 자리의 m l c h 로 바꾼다
export function road(d, num) {
  const out = []
  const list = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []
  let i = 0
  let cmd = ''
  let [x, y, sx, sy, px, py] = [0, 0, 0, 0, 0, 0]
  let was = ''
  const n = () => +list[i++]
  const put = (op, ...v) => out.push(v.map(num).join(' ') + (v.length ? ' ' : '') + op)
  const curve = (a, b, c, e, f, g) => { put('c', a, b, c, e, f, g); [px, py, x, y] = [c, e, f, g] }
  while (i < list.length) {
    if (/[a-z]/i.test(list[i])) cmd = list[i++]
    const rel = cmd === cmd.toLowerCase()
    const [ox, oy] = rel ? [x, y] : [0, 0]
    const c = cmd.toUpperCase()
    if (c === 'M') { x = ox + n(); y = oy + n(); [sx, sy] = [x, y]; put('m', x, y); cmd = rel ? 'l' : 'L' } else if (c === 'L') { x = ox + n(); y = oy + n(); put('l', x, y) } else if (c === 'H') { x = ox + n(); put('l', x, y) } else if (c === 'V') { y = oy + n(); put('l', x, y) } else if (c === 'C') curve(ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n())
    else if (c === 'S') { const [a, b] = 'CS'.includes(was) ? [2 * x - px, 2 * y - py] : [x, y]; curve(a, b, ox + n(), oy + n(), ox + n(), oy + n()) } else if (c === 'Q' || c === 'T') {
      const [a, b] = c === 'Q' ? [ox + n(), oy + n()] : 'QT'.includes(was) ? [2 * x - px, 2 * y - py] : [x, y]
      const [ex, ey] = [ox + n(), oy + n()]
      put('c', x + 2 / 3 * (a - x), y + 2 / 3 * (b - y), ex + 2 / 3 * (a - ex), ey + 2 / 3 * (b - ey), ex, ey)
      ;[px, py, x, y] = [a, b, ex, ey]
    } else if (c === 'A') {
      const [rx, ry, turn, large, sweep, ex, ey] = [n(), n(), n(), n(), n(), ox + n(), oy + n()]
      for (const s of arc(x, y, rx, ry, turn, large, sweep, ex, ey)) curve(...s)
    } else if (c === 'Z') { put('h'); [x, y] = [sx, sy] } else throw new Error('SVG')
    was = c
  }
  return out
}
// 타원의 한 조각을 곡선 여럿으로
function arc(x1, y1, rx, ry, turn, large, sweep, x2, y2) {
  if (x1 === x2 && y1 === y2) return []
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]]
  const f = turn * Math.PI / 180
  const [c, s] = [Math.cos(f), Math.sin(f)]
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2]
  const [ax, ay] = [c * dx + s * dy, c * dy - s * dx]
  rx = Math.abs(rx); ry = Math.abs(ry)
  const big = ax * ax / (rx * rx) + ay * ay / (ry * ry)
  if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big) }
  const q = rx * rx * ay * ay + ry * ry * ax * ax
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - q) / q))
  const [bx, by] = [k * rx * ay / ry, -k * ry * ax / rx]
  const [cx, cy] = [c * bx - s * by + (x1 + x2) / 2, s * bx + c * by + (y1 + y2) / 2]
  const from = Math.atan2((ay - by) / ry, (ax - bx) / rx)
  let go = Math.atan2((-ay - by) / ry, (-ax - bx) / rx) - from
  if (sweep && go < 0) go += 2 * Math.PI
  if (!sweep && go > 0) go -= 2 * Math.PI
  const n = Math.ceil(Math.abs(go) / (Math.PI / 2) - 1e-9)
  const step = go / n
  const t = 4 / 3 * Math.tan(step / 4)
  const at = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v]
  return Array.from({ length: n }, (_, i) => {
    const [a, b] = [from + i * step, from + (i + 1) * step]
    return [...at(Math.cos(a) - t * Math.sin(a), Math.sin(a) + t * Math.cos(a)), ...at(Math.cos(b) + t * Math.sin(b), Math.sin(b) - t * Math.cos(b)), ...at(Math.cos(b), Math.sin(b))]
  })
}
