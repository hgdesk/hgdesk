// 두 줄의 짝을 찾는다(가장 길게 이어지는 차례). y 의 번호마다 x 의 번호, 없으면 -1
const LIMIT = 12e6 // 이보다 크면 앞뒤로 같은 데까지만 본다

export function pair(x, y) {
  const to = new Int32Array(y.length).fill(-1)
  let s = 0
  let [n, m] = [x.length, y.length]
  while (s < n && s < m && x[s] === y[s]) { to[s] = s; s++ }
  while (n > s && m > s && x[n - 1] === y[m - 1]) to[--m] = --n
  const [h, w] = [n - s, m - s]
  if (!h || !w || (h + 1) * (w + 1) > LIMIT) return to
  const t = new Uint16Array((h + 1) * (w + 1))
  for (let i = h - 1; i >= 0; i--) for (let j = w - 1; j >= 0; j--) {
    const at = i * (w + 1) + j
    t[at] = x[s + i] === y[s + j] ? t[at + w + 2] + 1 : Math.max(t[at + w + 1], t[at + 1])
  }
  for (let i = 0, j = 0; i < h && j < w;) {
    const at = i * (w + 1) + j
    if (x[s + i] === y[s + j]) to[s + j++] = s + i++
    else if (t[at + w + 1] >= t[at + 1]) i++
    else j++
  }
  return to
}

// 짝을 못 찾은 사이사이에서, 느슨한 이름(key)이 같은 것끼리 한 번 더 짝짓는다
export function fill(to, n, keyX, keyY) {
  for (let j = 0; j < to.length; j++) {
    if (to[j] >= 0) continue
    let e = j
    while (e < to.length && to[e] < 0) e++
    const from = j ? to[j - 1] + 1 : 0
    const end = e < to.length ? to[e] : n
    const xs = []
    for (let i = from; i < end; i++) if (keyX(i)) xs.push(i)
    const ys = []
    for (let i = j; i < e; i++) if (keyY(i)) ys.push(i)
    if (xs.length && ys.length) pair(xs.map(keyX), ys.map(keyY)).forEach((v, k) => { if (v >= 0) to[ys[k]] = xs[v] })
    j = e
  }
  return to
}
