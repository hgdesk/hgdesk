// 새 한글 문서를 만든다: 파일에서 고른 페이지만 떼거나 빈 문서로(일꾼 안에서 돈다). 원래 파일이 hwp 여도 hwpx 로 만든다
import { countParas, cutParts } from './cut.js'
import { look } from './make.js'

const parse = (s) => JSON.parse(s)

// 문단마다 구역, 번호, 페이지
function places(d) {
  const all = []
  for (let s = 0; s < d.getSectionCount(); s++) {
    for (let p = 0, n = d.getParagraphCount(s); p < n; p++) {
      let pg = null
      try { pg = parse(d.getPageOfPosition(s, p)).page } catch { /* 모르면 앞 문단과 같은 페이지로 본다 */ }
      all.push({ s, p, pg: pg ?? all.at(-1)?.pg ?? 0 })
    }
  }
  return all
}

// 그 페이지에 걸친 문단의 [처음, 끝 다음]. 앞 페이지에서 이어지는 표나 글도 넣는다. on = 이어지는 것이 있음, a·b = 문단 차례
export function range(d, page, all = places(d)) {
  let from = all.findIndex((x) => x.pg === page)
  let to = all.findLastIndex((x) => x.pg === page) + 1
  // 앞 페이지에서 시작한 문단이 이 페이지까지 이어지는지
  const prev = from < 0 ? all.findLastIndex((x) => x.pg < page) : from - 1
  let on = false
  if (prev >= 0 && all[prev].pg < page) {
    const { s, p } = all[prev]
    const here = (x) => x.secIdx === s && (x.parentParaIdx ?? x.paraIdx) === p
    on = parse(d.getPageControlLayout(page)).controls.some(here) || parse(d.getPageTextLayout(page)).runs.some((x) => here(x) && (x.charStart > 0 || x.parentParaIdx !== undefined))
    if (on || from < 0) from = prev
    if (!to) to = prev + 1
  }
  // 앞 페이지들에서 시작해 이 페이지까지 온 표. 바로 앞 문단이 아닐 수도 있다(표 뒤 문단이 첫 페이지에 놓이는 문서)
  for (const c of parse(d.getPageControlLayout(page)).controls) {
    const i = c.type === 'table' ? all.findIndex((x) => x.s === c.secIdx && x.p === (c.parentParaIdx ?? c.paraIdx)) : -1
    if (i < 0 || all[i].pg >= page || (from >= 0 && i >= from)) continue
    from = i
    to = Math.max(to, i + 1)
    on = true
  }
  if (from < 0) throw new Error('CUT')
  return { from: [all[from].s, all[from].p], to: all[to] ? [all[to].s, all[to].p] : null, on, a: from, b: to }
}

// 고른 페이지들(0부터)만 남긴 문서. 떨어져 있던 페이지는 새 페이지에서 시작한다
export function cutPages(Doc, { buf, ext, pages: some }) {
  const bytes = new Uint8Array(buf)
  let d = new Doc(bytes)
  try {
    if (d.pageCount() > 1) {
      const all = places(d)
      const parts = []
      for (const r of some.map((page) => range(d, page, all)).sort((x, y) => x.a - y.a)) {
        const last = parts.at(-1)
        if (last && r.a <= last.b) { // 이어져 있으면 하나로
          if (r.b > last.b) Object.assign(last, { b: r.b, to: r.to })
        } else parts.push({ ...r, top: !r.on })
      }
      const wrote = (doc, page) => parse(doc.getPageTextLayout(page)).runs.some((x) => x.text.trim())
      const full = some.some((page) => wrote(d, page))
      const src = ext === 'hwpx' ? bytes : d.exportHwpx()
      for (let s = 0; s < d.getSectionCount(); s++) if (countParas(src, s) !== d.getParagraphCount(s)) throw new Error('CUT')
      const one = new Doc(cutParts(src, parts))
      d.free()
      d = one
      if (full && !Array.from({ length: d.pageCount() }, (_, i) => i).some((i) => wrote(d, i))) throw new Error('CUT') // 빈 종이를 내주지 않는다
    }
    return { bytes: d.exportHwpx(), pages: d.pageCount(), ...look(d) }
  } finally {
    d.free()
  }
}

// 고르는 창에 보일 작은 그림. 먼저 buf 를 주면 문서를 들고 있다가, page 를 물으면 그 페이지를 그려 준다
let held = null
export function peek(Doc, { buf, page }) {
  if (buf) {
    held?.free()
    held = new Doc(new Uint8Array(buf))
    return { pages: held.pageCount() }
  }
  return { svg: held.renderPageSvgWithProfile(page, 'print') }
}

export function blank(Doc) {
  const d = Doc.createEmpty()
  try {
    d.createBlankDocument() // 한글에서 만든 빈 문서(A4)
    return { bytes: d.exportHwpx() }
  } finally {
    d.free()
  }
}
