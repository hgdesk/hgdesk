// 옛 워드(.doc)를 x2t 가 docx 로 바꾼 것을 손본다
// x2t 는 칸에 따로 정하지 않은 선을 모두 표의 바깥 선으로 적는다. 바깥은 굵고 안은 가는 표가 온통 굵게 나온다. 정하지 않은 선은 .doc 에서 찾아 지운다
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { stream } from '../src/읽기/xls.js'
import { sorted } from '../src/워드/order.js'
import { kid, make, out, parse, walk } from '../src/워드/xml.js'

const SIDES = [['w:top', 1], ['w:left', 2], ['w:bottom', 4], ['w:right', 8]] // 이름과, 선을 정하는 명령에서의 표시

// 명령 묶음을 하나씩
function* orders(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  for (let p = 0; p + 3 <= b.length;) {
    const op = v.getUint16(p, true)
    p += 2
    const k = op >> 13
    let n = [1, 1, 2, 4, 2, 2, 0, 3][k]
    if (op === 0xD608) { n = v.getUint16(p, true) - 1; p += 2 } else if (k === 6) { n = b[p]; p++; if (op === 0xC615 && n === 255) return }
    yield [op, b.subarray(p, p + n), new DataView(b.buffer, b.byteOffset + p, Math.max(0, Math.min(n, b.length - p)))]
    p += n
  }
}

// 본문의 표 줄마다 [칸마다 정하지 않은 선의 표시]. 표 안의 표는 안쪽 줄이 먼저다
export function rowsOf(bytes) {
  const b = stream(bytes, ['WordDocument'])
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const t = stream(bytes, [v.getUint16(10, true) & 0x200 ? '1Table' : '0Table'])
  const d = new DataView(t.buffer, t.byteOffset, t.byteLength)
  let data = null
  // 글 조각: 파일에서의 자리 → 글에서의 자리
  let p = v.getUint32(0x1A2, true)
  while (t[p] === 1) p += 3 + d.getUint16(p + 1, true)
  const n = (d.getUint32(p + 1, true) - 4) / 12
  p += 5
  const pieces = Array.from({ length: n }, (_, i) => {
    const [cp, end, fc] = [d.getUint32(p + i * 4, true), d.getUint32(p + i * 4 + 4, true), d.getUint32(p + (n + 1) * 4 + i * 8 + 2, true)]
    const size = fc & 0x40000000 ? 1 : 2
    const from = size === 1 ? (fc & 0x3FFFFFFF) / 2 : fc
    return { cp, size, from, to: from + (end - cp) * size }
  })
  const main = v.getUint32(0x4C, true)
  const rows = []
  const [at, len] = [v.getUint32(0x102, true), v.getUint32(0x106, true)]
  const pages = (len - 4) / 8
  for (let i = 0; i < pages; i++) {
    const page = (d.getUint32(at + (pages + 1) * 4 + i * 4, true) & 0x3FFFFF) * 512
    const runs = b[page + 511]
    for (let j = 0; j < runs; j++) {
      const last = v.getUint32(page + j * 4 + 4, true) - 1
      const where = pieces.find((x) => last >= x.from && last < x.to)
      const o = b[page + (runs + 1) * 4 + j * 13] * 2
      if (!where || !o) continue
      const cp = where.cp + Math.floor((last - where.from) / where.size)
      if (cp >= main) continue
      const [from, size] = b[page + o] ? [page + o + 3, b[page + o] * 2 - 3] : [page + o + 4, b[page + o + 1] * 2 - 2]
      let [row, open] = [false, null]
      const see = (g) => {
        for (const [op, x, w] of orders(g)) {
          if (op === 0x6646 || op === 0x646B) {
            data ||= stream(bytes, ['Data'])
            const q = w.getUint32(0, true)
            see(data.subarray(q + 2, q + 2 + (data[q] | data[q + 1] << 8)))
          } else if (op === 0x2417 || op === 0x244C) row = x[0] === 1
          else if (op === 0xD608) {
            const first = 1 + (x[0] + 1) * 2
            open = Array.from({ length: x[0] }, (_, c) => SIDES.reduce((s, [, bit], k) => { const a = first + c * 20 + 4 + k * 4; return a + 4 > x.length || w.getUint32(a, true) === 0 ? s | bit : s }, 0))
          } else if ((op === 0xD620 || op === 0xD62F) && open) for (let c = x[0]; c < Math.min(x[1], open.length); c++) open[c] &= ~x[2]
        }
      }
      see(b.subarray(from, from + size))
      if (row && open) rows.push([cp, open])
    }
  }
  return rows.sort((x, y) => x[0] - y[0]).map((x) => x[1])
}

const TIDY = new Set(['w:tblPr', 'w:tcPr', 'w:trPr', 'w:pPr', 'w:rPr', 'w:sectPr'])
export function mend(doc, docx) {
  const z = unzipSync(docx)
  const P = 'word/document.xml'
  const text = strFromU8(z[P])
  const root = parse(text)
  let rows = []
  try { rows = rowsOf(doc) } catch { /* 선은 두고 아래 것만 한다 */ }
  let n = 0
  walk(root, (e) => { if (e.n === 'w:tr') n++ })
  if (n !== rows.length) rows = [] // 어느 줄인지 확실하지 않으면 그대로 둔다
  let i = 0
  const go = (e) => {
    if (!e.n) return e
    let c = e.c.map(go)
    if (e.n === 'w:tr') {
      const open = rows[i++]
      const cells = c.filter((x) => x.n === 'w:tc')
      if (open?.length === cells.length) {
        c = c.map((x) => {
          const pr = x.n === 'w:tc' && kid(x, 'w:tcPr')
          const line = pr && kid(pr, 'w:tcBorders')
          if (!line) return x
          const nil = open[cells.indexOf(x)]
          const left = line.c.filter((y) => !SIDES.some(([name, bit]) => y.n === name && nil & bit))
          return make(x.n, x.a, x.c.map((y) => (y === pr ? make(pr.n, pr.a, pr.c.flatMap((q) => (q !== line ? [q] : left.length ? [make(line.n, line.a, left)] : []))) : y)))
        })
      }
    }
    // 같은 속성을 두 번 적거나 차례를 어긴 것을 바로잡는다
    if (TIDY.has(e.n)) {
      const last = new Map(c.filter((x) => x.n).map((x) => [x.n, x]))
      c = sorted(e.n, c.filter((x) => !x.n || /Reference$/.test(x.n) || last.get(x.n) === x))
    }
    return c.length === e.c.length && c.every((x, k) => x === e.c[k]) ? e : make(e.n, e.a, c)
  }
  const now = go(root)
  if (now === root) return docx
  z[P] = strToU8((text.match(/^<\?xml[^>]*\?>\s*/)?.[0] || '') + out(now))
  return zipSync(z)
}
