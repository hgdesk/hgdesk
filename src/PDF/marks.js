// PDF 의 표시(형광펜·밑줄·메모·도장). 쪽 그림에 덧그리지 않고 PDF 의 주석으로 넣어, 다른 프로그램에서도 보이고 지울 수 있다(일꾼 안에서 돈다)
// 자리는 모두 PDF 쪽의 좌표다. 네모 한 칸 = [왼위 x, y, 오른위 x, y, 왼아래 x, y, 오른아래 x, y](보는 방향으로)
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } from '@cantoo/pdf-lib'

const N = PDFName.of
const KINDS = { Highlight: 'hi', Underline: 'line', Squiggly: 'line', StrikeOut: 'line', Text: 'memo', Stamp: 'stamp', FreeText: 'etc', Ink: 'etc', Square: 'etc', Circle: 'etc', Line: 'etc', Polygon: 'etc', PolyLine: 'etc', Caret: 'etc' }

const notesOf = (page) => page.node.lookupMaybe(N('Annots'), PDFArray)?.asArray() || []
const nums = (a) => (a instanceof PDFArray ? a.asArray().map((_, i) => a.lookupMaybe(i, PDFNumber)?.asNumber() ?? 0) : [])
const textOf = (v) => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '')
const bounds = (v) => {
  const x = v.filter((_, i) => i % 2 === 0)
  const y = v.filter((_, i) => i % 2)
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
}

const dayOf = (v) => { try { return v.decodeDate().toISOString() } catch { return '' } }

// 이 쪽에 이미 있는 표시들 [{ n: 몇 번째 주석, kind, rect, quads, text, day }]
export function marksOf(page) {
  const c = page.doc.context
  return notesOf(page).flatMap((r, n) => {
    const d = c.lookup(r)
    const kind = d instanceof PDFDict && KINDS[d.lookupMaybe(N('Subtype'), PDFName)?.decodeText()]
    if (!kind || d.has(N('IRT')) || (d.lookupMaybe(N('F'), PDFNumber)?.asNumber() & 2)) return [] // 답글과 숨긴 것은 뺀다
    const rect = nums(d.lookup(N('Rect')))
    const q = nums(d.lookup(N('QuadPoints')))
    if (rect.length !== 4) return []
    return [{ n, kind, rect: bounds(rect), quads: Array.from({ length: q.length >> 3 }, (_, i) => q.slice(i * 8, i * 8 + 8)), text: textOf(d.lookup(N('Contents'))), day: dayOf(d.lookup(N('M'))) }]
  })
}

// 몇 번째 주석들을 없앤다. 딸린 메모 창과 답글도 함께
function cutMarks(page, ns) {
  const c = page.doc.context
  const all = notesOf(page)
  const gone = new Set(ns.map((n) => all[n]))
  for (let more = true; more;) {
    more = false
    for (const r of all) {
      const d = c.lookup(r)
      if (gone.has(r) || !(d instanceof PDFDict)) continue
      const popup = d.lookupMaybe(N('Subtype'), PDFName)?.decodeText() === 'Popup'
      if (gone.has(d.get(N('IRT'))) || (popup && gone.has(d.get(N('Parent'))))) { gone.add(r); more = true }
    }
  }
  page.node.set(N('Annots'), c.obj(all.filter((r) => !gone.has(r))))
  gone.forEach((r) => { if (r instanceof PDFRef) c.delete(r) })
}

const rgb = (hex) => [1, 3, 5].map((i) => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3))
const f = (v) => +v.toFixed(2)
// 보는 방향(쪽을 돌린 각도 r)의 오른쪽과 아래쪽
export const AXES = { 0: [[1, 0], [0, -1]], 90: [[0, 1], [1, 0]], 180: [[-1, 0], [0, 1]], 270: [[0, -1], [-1, 0]] }
// 왼위 자리 at, 보이는 폭과 높이 → 네모
export const quadOf = ([x, y], w, h, r) => {
  const [u, d] = AXES[r]
  return [x, y, x + u[0] * w, y + u[1] * w, x + d[0] * h, y + d[1] * h, x + u[0] * w + d[0] * h, y + u[1] * w + d[1] * h]
}
// 폭 w, 높이 h 의 그림을 그 자리에 바로 세우는 표
const stand = ([x, y], h, r) => { const [u, d] = AXES[r]; return [u[0], u[1], -d[0], -d[1], x + d[0] * h, y + d[1] * h] }

export const MEMO = 20 // 메모 그림의 크기
const ICON = `1 0.788 0.235 rg 0.84 0.62 0 RG 1 w 1 6 18 13 re B
1 0.788 0.235 rg 4 6.5 m 4 1.5 l 9.5 6.5 l f 4 6 m 4 1.5 l 9.5 6 l S
0.29 0.21 0 RG 1.4 w 4.5 15 m 15.5 15 l S 4.5 12 m 15.5 12 l S 4.5 9 m 11 9 l S`

// 표시 하나를 쪽에 넣는다. picture(번호) = 넣은 도장 그림
function putMark(page, m, picture) {
  const c = page.doc.context
  const look = { Type: 'XObject', Subtype: 'Form' }
  const soft = { G: { Type: 'ExtGState', BM: 'Multiply' } } // 아래 글자가 비친다
  let draw = ''
  let more = {}
  let rect
  if (m.kind === 'hi' || m.kind === 'line') {
    const color = rgb(m.color)
    const q = m.quads.map((v) => v.map(f))
    rect = bounds(q.flat())
    if (m.kind === 'hi') {
      draw = `/G gs ${color.join(' ')} rg\n` + q.map((v) => `${v[0]} ${v[1]} m ${v[2]} ${v[3]} l ${v[6]} ${v[7]} l ${v[4]} ${v[5]} l h f`).join('\n')
      look.Resources = { ExtGState: soft }
    } else {
      rect = [rect[0] - 1, rect[1] - 1, rect[2] + 1, rect[3] + 1]
      draw = `${color.join(' ')} RG 1.2 w\n` + q.map((v) => `${v[4]} ${v[5]} m ${v[6]} ${v[7]} l S`).join('\n')
    }
    look.BBox = rect
    more = { Subtype: m.kind === 'hi' ? 'Highlight' : 'Underline', C: color, QuadPoints: q.flat() }
  } else if (m.kind === 'memo') { // 규격대로 쪽을 돌려도 그림은 똑바로 선다. 네모의 왼위가 기준이다
    draw = ICON
    rect = [m.at[0], m.at[1] - MEMO, m.at[0] + MEMO, m.at[1]].map(f)
    look.BBox = [0, 0, MEMO, MEMO]
    more = { Subtype: 'Text', Name: 'Comment', C: rgb('#FFC93C'), Contents: PDFHexString.fromText(m.text), F: 28 }
  } else {
    draw = `/G gs ${f(m.w)} 0 0 ${f(m.h)} 0 0 cm /P Do`
    rect = bounds(quadOf(m.at, m.w, m.h, m.r)).map(f)
    look.BBox = [0, 0, f(m.w), f(m.h)]
    look.Matrix = stand(m.at, m.h, m.r).map(f)
    look.Resources = { ExtGState: soft, XObject: { P: picture(m.pic) } }
    more = { Subtype: 'Stamp', Name: 'Stamp' }
  }
  page.node.addAnnot(c.register(c.obj({
    Type: 'Annot', F: 4, ...more, Rect: rect, // 4 = 인쇄할 때도 보인다
    P: page.ref, NM: PDFString.of('hgdesk-' + m.id), M: PDFString.fromDate(new Date(m.day)),
    AP: { N: c.register(c.flateStream(draw, look)) },
  })))
}

// 한 쪽의 표시를 고친다. cut = 없앨 주석의 번호들, marks = 넣을 것들, pics = 도장 그림 [{ id, bytes(PNG) }]
export async function setMarks(page, { cut = [], marks = [] }, pics = [], embedded = new Map()) {
  if (cut.length) cutMarks(page, cut)
  for (const { pic } of marks) {
    if (pic && !embedded.has(pic)) embedded.set(pic, (await page.doc.embedPng(pics.find((x) => x.id === pic).bytes)).ref)
  }
  marks.forEach((m) => putMark(page, m, (id) => embedded.get(id)))
}
