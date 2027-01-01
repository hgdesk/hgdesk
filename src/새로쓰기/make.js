// 문서에서 건이 시작하는 자리와 제목을 본다(일꾼 안에서 돈다)
import { extract } from '../읽기/extract.js'
import { describe } from '../읽기/recog.js'

// 그 건의 첫 문단. 쪽 맨 위에서 시작하면 제목 앞의 빈 줄까지 넣는다
export function begin(d, out, i) {
  const [s, p] = out[i].at
  if (!i) return { at: [0, 0], top: true }
  const prev = out[i - 1]
  if (prev.pg === out[i].pg) return { at: [s, p], top: false }
  let q = p
  while (q > 0 && !(prev.at[0] === s && prev.at[1] >= q - 1)) {
    let pg = null
    try { pg = JSON.parse(d.getPageOfPosition(s, q - 1)).page } catch { /* 쪽을 모르는 문단은 넣지 않는다 */ }
    if (pg !== out[i].pg) break
    q--
  }
  return { at: [s, q], top: true }
}

// 지금 제목
export function look(d) {
  const { out } = extract(d)
  const { title, sub } = out.length ? describe(out) : { title: '', sub: '' }
  return { title, sub, size: out.length }
}

export function check(Doc, { buf }) {
  const d = new Doc(new Uint8Array(buf))
  try {
    return { pages: d.pageCount(), ...look(d) }
  } finally {
    d.free()
  }
}
