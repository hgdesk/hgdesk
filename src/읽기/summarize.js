// 파일 하나에서 뽑은 것(extract)을 목록에 쓸 모양으로 줄인다 → { pages, items }
import { split, describe } from './recog.js'
import { findDate, findBiz, findWon } from './facts.js'

const firstLine = (z) => z.x.find(Boolean)?.split('\n')[0] || ''

// 그 건으로 옮겨 갈 자리. 글이 있는 문단으로 가면 편집기가 그 글을 선택해 버리므로, 첫 몇 덩어리 가운데 빈 문단을 먼저 고른다
function spot(out, s, e) {
  const near = out.slice(s, Math.min(e, s + 4)).filter((z) => z.pg === out[s].pg)
  return (near.find((z) => z.at[2] === 0) || out[s]).at
}

// 문서 글 전체를 건마다 자른다. 덩어리의 첫 줄을 앞에서부터 차례로 찾아가며 자리를 맞춘다
function cut(full, out, st) {
  if (st.length === 1) return [full]
  const at = []
  let pos = 0
  out.forEach((z, i) => {
    const l = firstLine(z)
    const p = l ? full.indexOf(l, pos) : -1
    const n = st.indexOf(i)
    if (n >= 0) at[n] = p >= 0 ? p : null
    if (p >= 0) pos = p + l.length
  })
  at[0] = 0
  return st.map((s, n) => {
    const next = at[n + 1] === undefined ? full.length : at[n + 1]
    if (at[n] === null || next === null) return out.slice(s, st[n + 1] ?? out.length).flatMap((z) => z.x.filter(Boolean)).join('\n')
    return full.slice(at[n], next)
  })
}

export function summarize({ pages, out, full }) {
  if (!out.length) return { pages, items: [{ n: 1, of: 1, pg: 0, at: null, lab: [], k: '', ht: '', lt: '', title: '', sub: '', date: null, biz: '', won: 0, text: full }] }
  const st = split(out)
  const texts = cut(full, out, st)
  return {
    pages,
    items: st.map((s, n) => {
      const lines = texts[n].split('\n')
      return {
        n: n + 1,
        of: st.length,
        pg: out[s].pg,
        at: spot(out, s, st[n + 1] ?? out.length),
        ...describe(out.slice(s, st[n + 1] ?? out.length)),
        date: findDate(lines),
        biz: findBiz(lines),
        won: findWon(lines),
        text: texts[n],
      }
    }),
  }
}
