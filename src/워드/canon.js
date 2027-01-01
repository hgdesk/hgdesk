// 편집기가 만든 docx 둘(고치기 전 a, 고친 뒤 b)을 견주려고 태그마다 「뜻」을 글로 적는다
// 편집기가 새로 매기는 번호(스타일·주석·메모·그림·연결)는 번호가 가리키는 내용으로 바꿔 적어, 번호만 밀린 것은 같은 것으로 본다
import { strToU8, unzipSync } from 'fflate'
import { attrs, get, kid, kids, open, parse } from './xml.js'

const SKIP = /^(w:rsid\w*|w14:textId|w14:paraId|oouserid|w16du:dateUtc|xmlns(:.*)?)$/
// 아무것도 적지 않은 것과 뜻이 같은 빈 태그
export const EMPTY = new Set(['w:pPr', 'w:rPr', 'w:pBdr', 'w:spacing', 'w:ind', 'w:tcBorders', 'w:tblBorders', 'w:tcMar', 'w:tblCellMar', 'w:footnotePr', 'w:endnotePr', 'w:trPr', 'w:tblPrEx', 'w:numPr', 'w:documentProtection', 'w:sdtEndPr'])
const TEXT = new Set(['w:t', 'w:delText', 'w:instrText', 'w:delInstrText', 'm:t'])
// 번호일 뿐이라 견주지 않는 것
export const MARKED = /^w:(ins|del|moveFrom|moveTo|cellIns|cellDel|cellMerge|numberingChange|(moveFrom|moveTo|customXml\w+)Range(Start|End)|\w+Change)$/
export const STYLED = new Set(['w:pStyle', 'w:rStyle', 'w:tblStyle', 'w:basedOn', 'w:next', 'w:link'])

export const DRAWN = /(<dsp:dataModelExt\b[^>]*?)\srelId="([^"]*)"([^>]*>)/ // 스마트아트 자료에 적힌, 그려 둔 그림의 연결 번호
const hash = (b) => {
  let [x, y] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < b.length; i++) { x = Math.imul(x ^ b[i], 2654435761); y = Math.imul(y ^ b[i], 1597334677) }
  return b.length + ':' + (x >>> 0).toString(36) + (y >>> 0).toString(36)
}
export const nameOfStyle = (e) => get(e, 'w:type') + ':' + (get(kid(e, 'w:name'), 'w:val') || '').toLowerCase()

// 파일 하나를 펼쳐 둔 것
export function side(bytes) {
  const p = open(bytes)
  const stories = new Map()
  const S = { ...p,
    story(path) {
      if (!stories.has(path)) stories.set(path, { path, root: parse(p.text(path)), rels: p.rels(path), side: S })
      return stories.get(path)
    },
  }
  const part = (type) => { const at = p.one(type); return at ? S.story(at) : null }
  S.body = S.story(p.main)
  S.styles = new Map(kids(part('styles')?.root, 'w:style').map((e) => [get(e, 'w:styleId'), e]))
  S.byName = new Map([...S.styles].map(([id, e]) => [nameOfStyle(e), id]))
  S.nums = new Map(kids(part('numbering')?.root, 'w:num').map((e) => [get(e, 'w:numId'), e]))
  S.shapes = new Map(kids(part('numbering')?.root, 'w:abstractNum').map((e) => [get(e, 'w:abstractNumId'), e]))
  S.notes = {}
  for (const k of ['footnote', 'endnote']) S.notes[k] = new Map(kids(part(k + 's')?.root, 'w:' + k).map((e) => [get(e, 'w:id'), e]))
  S.comments = new Map(kids(part('comments')?.root, 'w:comment').map((e) => [get(e, 'w:id'), e]))
  S.part = part
  const marks = new Map() // 책갈피 번호 → 이름
  const ends = new Set()
  for (const s of ['', ...[...S.body.rels.values()].filter((r) => /\/(header|footer|footnotes|endnotes)$/.test(r.type)).map((r) => r.to)]) {
    const t = p.text(s || p.main)
    for (const m of t.matchAll(/<w:bookmarkStart\b[^>]*>/g)) { const id = m[0].match(/w:id="([^"]*)"/)?.[1]; if (!marks.has(id)) marks.set(id, m[0].match(/w:name="([^"]*)"/)?.[1]) }
    for (const m of t.matchAll(/<w:bookmarkEnd\b[^>]*?w:id="([^"]*)"/g)) ends.add(m[1])
  }
  for (const id of [...marks.keys()]) if (!ends.has(id)) marks.delete(id) // 시작만 있는 책갈피는 없는 것으로 본다
  S.marks = marks
  return S
}

const seen = new WeakMap()
// 차트에 딸린 엑셀처럼 압축된 것은 담은 시각이 달라도 같은 것으로 본다
function inside(path, b) {
  if (!/\.(xlsx|xlsm|docx|pptx)$/i.test(path)) return b
  try { const z = unzipSync(b); return strToU8(Object.keys(z).sort().map((n) => n + hash(z[n])).join()) } catch { return b }
}
// 연결된 것이 무엇인지: 밖이면 주소, 안이면 내용
function link(S, id) {
  const r = S.rels.get(id)
  if (!r) return '?'
  const type = r.type.split('/').pop()
  return type + '>' + (r.out ? r.target : partKey(S.side, r.to, type))
}
function partKey(P, path, type) {
  if (!P.z[path]) return 'none'
  if (!seen.has(P)) seen.set(P, new Map())
  const m = seen.get(P)
  if (!m.has(path)) {
    m.set(path, '') // 서로 가리키면 멈춘다
    m.set(path, type === 'header' || type === 'footer' ? canon(P.story(path).root, P.story(path)) : hash(inside(path, type === 'diagramData' ? strToU8(P.text(path).replace(DRAWN, '$1$3')) : P.z[path])) + [...P.rels(path).values()].map((r) => (r.out ? r.target : partKey(P, r.to))).sort().join())
  }
  return m.get(path)
}
function numKey(P, id) {
  const n = P.nums.get(id)
  const s = P.part('numbering')
  if (!n) return id
  return id + canon(n, s).replace(/<w:abstractNumId[^>]*>/, '') + canon(P.shapes.get(get(kid(n, 'w:abstractNumId'), 'w:val')), s)
}

// 속성 하나의 뜻. 견주지 않을 것은 null
export function meaning(e, k, v, S) {
  if (SKIP.test(k)) return null
  const P = S.side
  if (k.startsWith('r:')) return link(S, v)
  if (k === 'w:val') {
    if (STYLED.has(e.n)) return P.styles.has(v) ? nameOfStyle(P.styles.get(v)) : v
    if (e.n === 'w:numId') return numKey(P, v)
  }
  if (k === 'w:styleId' || k === 'w:abstractNumId') return null
  if (k === 'w:id') {
    if (MARKED.test(e.n)) return null
    if (e.n.startsWith('w:bookmark')) return P.marks.get(v) || ''
    if (e.n === 'w:footnoteReference' || e.n === 'w:endnoteReference') { const n = P.notes[e.n.slice(2, -9)]; return n.has(v) ? canon(n.get(v), P.part(e.n.slice(2, -9) + 's')) : v }
    if (e.n === 'w:comment' || e.n === 'w:footnote' || e.n === 'w:endnote') return null
    if (e.n.startsWith('w:comment')) return P.comments.has(v) ? canon(P.comments.get(v), P.part('comments')) + done(P, v) : v
  }
  if (e.n === 'w:shd' && (k === 'w:color' || k === 'w:fill') && v === 'auto') return null
  if (e.blank && k === 'w:fullDate') return null
  if (k === 'id' && /^(wp:docPr|\w+:cNvPr|v:\w+)$/.test(e.n)) return null
  if (k === 'o:spid' || k === 'ShapeID' || (k === 'type' && e.n === 'v:shape')) return null
  return v
}

// 메모의 답글·해결 표시
export const extra = (P) => {
  if (!P.ext) {
    P.ext = new Map()
    const s = P.part('commentsExtended')
    for (const e of kids(s?.root, 'w15:commentEx')) P.ext.set(get(e, 'w15:paraId')?.toUpperCase(), e)
  }
  return P.ext
}
export const tail = (c) => get(kids(c, 'w:p').at(-1), 'w14:paraId')?.toUpperCase()
const done = (P, id) => { const e = extra(P).get(tail(P.comments.get(id))); return e ? `|${/^(1|true|on)$/.test(get(e, 'w15:done'))}|${!!get(e, 'w15:paraIdParent')}` : '|false|false' }

const shell = (e, S) => { let s = e.n; for (const [k, v] of attrs(e)) { const x = meaning(e, k, v, S); if (x !== null) s += ` ${k}="${x}"` } return s }

// 태그 하나의 뜻. null 은 빈 글
export function canon(e, S) {
  if (!e) return ''
  if (e.k !== undefined) return e.k
  e.k = '' // 주석 안의 주석처럼 돌아오는 것을 막는다
  if (e.n === 'mc:AlternateContent' && kid(e, 'mc:Choice')) return (e.k = e.c.filter((x) => x.n === 'mc:Choice').map((x) => canon(x, S)).join(''))
  if (e.n === 'w:proofErr' || e.n === 'w:lastRenderedPageBreak' || e.n === 'w:shapeDefaults') return '' // 마지막 것은 옛 도형의 기본 모양. 편집기가 저장할 때마다 다른 색을 적는다
  if (e.n.startsWith('w:bookmark') && !S.side.marks.has(get(e, 'w:id'))) return ''
  if (e.n === 'w:sdtPr' && kid(e, 'w:showingPlcHdr') && kid(e, 'w:date')) kid(e, 'w:date').blank = true // 비어 있는 날짜 칸에 편집기가 적는 지금 시각
  const body = TEXT.has(e.n) ? e.c.join('') : inner(e, S)
  if (!body && e.c.length && /^w:(ins|del)$/.test(e.n)) return '' // 빈 글 조각만 든 고침 표시
  const head = shell(e, S)
  return (e.k = !body && head === e.n && EMPTY.has(e.n) ? '' : `<${head}>${body}</>`)
}
// 모양이 같은 글 조각은 나뉘어 있어도 이어 적는다
function inner(e, S) {
  let s = ''
  let look = null
  let last = ''
  for (const x of e.c) {
    if (!x.n) { if (x.trim()) s += x.trim(); continue }
    if (!x.c.length && /^w:(ins|del)$/.test(x.n) && !/Pr$/.test(e.n)) continue // 지운 것이 다 빠진 빈 표시
    if (x.n !== 'w:r') { const t = canon(x, S); if (t && !(t === last && e.n === 'w:trPr')) { s += t; look = null } last = t; continue } // 고침 표시를 켜고 넣은 표 줄에는 같은 표시가 두 번 적히기도 한다
    const now = canon(kid(x, 'w:rPr'), S)
    for (const y of x.c) {
      if (!y.n || y.n === 'w:rPr') continue
      const t = y.n === 'w:t' ? y.c.join('') : canon(y, S)
      if (!t) continue
      if (look !== now) s += `{${now}}`
      look = now
      s += t
    }
  }
  return s
}

// 문서 전체의 뜻. 편집기가 만든 둘이 같은 문서인지 본다
export function whole(P) {
  const used = new Set()
  const s = canon(P.body.root, P.body)
  const look = (S) => walkStyles(S.root, (id) => used.add(id))
  look(P.body)
  for (const r of P.body.rels.values()) if (/\/(header|footer|footnotes|endnotes)$/.test(r.type) && P.z[r.to]) look(P.story(r.to))
  for (const id of used) for (const k of STYLED) { const to = get(kid(P.styles.get(id), k), 'w:val'); if (to && k !== 'w:next') used.add(to) }
  const st = P.part('styles')
  const set = P.part('settings')
  return [s, ...[...used].filter((id) => P.styles.has(id)).map((id) => canon(P.styles.get(id), st)).sort(), canon(kid(st?.root, 'w:docDefaults'), st), canon(kid(set?.root, 'w:evenAndOddHeaders'), set)]
}
function walkStyles(e, f) { for (const x of e.c) if (x.n) { if (STYLED.has(x.n)) f(get(x, 'w:val')); walkStyles(x, f) } }
