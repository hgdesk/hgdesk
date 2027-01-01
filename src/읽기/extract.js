// 문서 하나에서 문단과 표를 차례대로 뽑는다. 읽기만 한다
// 돌려주는 것: { pages, out: [{ x: 글들, pg: 쪽, big, wk, at }], full: 찾기에 쓸 문서 글 전체 }
//   big = [본문보다 1.2배 이상 큰 글, 크기], wk = 본문 크기의 굵은 글, at = [구역, 문단, 글자 수]
const MAX_BLOCKS = 6000
const MAX_FULL = 400000

const parse = (s) => {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
const clip = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 90)
const lead = (raw) => Math.max(0, raw.search(/\S/))

export function extract(d) {
  const pages = d.pageCount()
  const tables = new Map()
  for (const c of parse(d.getControls()) || []) {
    if (c.ctrlId === 'tbl' && c.list === 0) tables.set(c.para, [...(tables.get(c.para) || []), c.controlIndex])
  }
  const pageAt = (s, p, c) => {
    let j = null
    try {
      j = parse(c === undefined ? d.getPageOfPosition(s, p) : d.getTableBBox(s, p, c))
    } catch { /* 쪽을 모르면 앞 것과 같은 쪽으로 본다 */ }
    return j?.pageIndex ?? j?.page ?? j?.pageNum ?? null
  }

  const out = []
  const sizes = new Map()
  // 줄마다 첫 글자의 크기와 굵기. 제목을 찾는 데 쓴다
  const mark = (t, get) => {
    if (!t) return null
    let c = null
    try {
      c = parse(get())
    } catch { /* 글자 모양을 모르는 줄 */ }
    if (!c) return null
    sizes.set(c.fontSize, (sizes.get(c.fontSize) || 0) + t.length)
    return t.length <= 45 ? [t, c.fontSize, c.bold ? 1 : 0] : null
  }

  let para = 0 // 문단 번호는 구역을 넘어 이어진다(getControls 의 para 와 같다)
  let pg = 0
  read: for (let s = 0; s < d.getSectionCount(); s++) {
    for (let p = 0, n = d.getParagraphCount(s); p < n; p++, para++) {
      if (out.length >= MAX_BLOCKS) break read
      const len = d.getParagraphLength(s, p)
      // eslint-disable-next-line no-control-regex
      const raw = len ? d.getTextRange(s, p, 0, Math.min(len, 160)).replace(/[\uFFFC\u0000-\u001f]/g, ' ') : ''
      const t = clip(raw)
      if (t) {
        pg = pageAt(s, p) ?? pg
        out.push({ x: [t], pg, at: [s, p, len], h: [mark(t, () => d.getCharPropertiesAt(s, p, lead(raw)))].filter(Boolean) })
      }
      for (const c of tables.get(para) || []) {
        let dim = null
        try {
          dim = parse(d.getTableDimensions(s, p, c))
        } catch { /* 모양이 깨진 표 */ }
        if (!dim) continue
        const x = []
        const h = []
        for (let i = 0; i < Math.min(dim.cellCount, 300); i++) {
          try {
            const k = d.getCellParagraphCount(s, p, c, i)
            const a = []
            for (let q = 0; q < Math.min(k, 30); q++) {
              const l = d.getCellParagraphLength(s, p, c, i, q)
              if (!l) continue
              const w = d.getTextInCell(s, p, c, i, q, 0, Math.min(l, 160))
              const ct = clip(w)
              a.push(ct)
              if (i < 40) {
                const m = mark(ct, () => d.getCellCharPropertiesAt(s, p, c, i, q, lead(w)))
                if (m) h.push(m)
              }
            }
            x.push(a.filter(Boolean).join('\n'))
          } catch {
            x.push('')
          }
        }
        pg = pageAt(s, p, c) ?? pg
        out.push({ x, pg, at: [s, p, len], tb: 1, h })
      }
    }
  }

  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 1000
  for (const z of out) {
    const c = z.h.filter((k) => /[가-힣A-Za-z]{2}/.test(k[0].replace(/\s/g, '')))
    const mx = Math.max(0, ...c.map((k) => k[1]))
    if (mx >= body * 1.2) {
      const i = c.findIndex((k) => k[1] === mx)
      let t = c[i][0]
      if (!z.tb && c[i + 1]?.[1] === mx && (t + c[i + 1][0]).length < 40) t += ' ' + c[i + 1][0]
      z.big = [t, mx]
    } else {
      const w = c.find((k) => k[2] && k[1] >= body)
      if (w) z.wk = w[0]
    }
    delete z.h
  }

  let full = ''
  try {
    full = parse(d.getTextFileUnicode()) || ''
  } catch { /* 아래에서 뽑은 글로 대신한다 */ }
  if (!full) full = out.map((z) => z.x.filter(Boolean).join('\n')).join('\n')
  full = full.split(/[\r\n]+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, MAX_FULL)
  return { pages, out, full }
}
