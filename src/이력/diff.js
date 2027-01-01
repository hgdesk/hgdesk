// 긴 줄에서 바뀐 낱말 언저리만 남긴다
export function near(a, b) {
  if (!a || !b) return [a, b]
  const x = a.split(' ')
  const y = b.split(' ')
  let s = 0
  while (s < x.length - 1 && s < y.length - 1 && x[s] === y[s]) s++
  let e = 0
  while (e < x.length - s - 1 && e < y.length - s - 1 && x.at(-1 - e) === y.at(-1 - e)) e++
  const cut = (w) => (s ? '… ' : '') + w.slice(s, w.length - e).join(' ') + (e ? ' …' : '')
  return [cut(x), cut(y)]
}

// 두 판의 글을 줄마다 견주어 바뀐 짝 [앞, 뒤]들을 돌려준다. 새로 생긴 줄은 앞이 '', 없어진 줄은 뒤가 ''
export function changes(a, b) {
  let s = 0
  while (s < a.length && s < b.length && a[s] === b[s]) s++
  let ea = a.length
  let eb = b.length
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb-- }
  const A = a.slice(s, ea)
  const B = b.slice(s, eb)
  const out = []
  const flush = (x, y) => { for (let i = 0; i < Math.max(x.length, y.length); i++) out.push([x[i] || '', y[i] || '']) }
  if (A.length * B.length > 2e6) {
    flush(A, B)
    return out
  }
  // 가장 긴 공통 줄
  const w = B.length + 1
  const t = new Uint32Array((A.length + 1) * w)
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) t[i * w + j] = A[i] === B[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1])
  }
  let x = []
  let y = []
  let i = 0
  let j = 0
  while (i < A.length || j < B.length) {
    if (i < A.length && j < B.length && A[i] === B[j]) {
      flush(x, y)
      x = []
      y = []
      i++
      j++
    } else if (j >= B.length || (i < A.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) x.push(A[i++])
    else y.push(B[j++])
  }
  flush(x, y)
  return out
}
