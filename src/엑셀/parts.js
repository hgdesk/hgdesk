// 엑셀 파일(.xlsx)을 부품으로 풀어 읽는 밑바탕. 일꾼 안에서도 돈다(DOMParser 없음)
import { strFromU8, unzipSync } from 'fflate'

const BIG = 300e6 // 압축을 풀었을 때 이보다 크면 하지 않는다
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export const plain = (s) => (s.includes('&') ? s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m)) : s)
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const attrs = (s) => {
  const o = {}
  for (const m of (s || '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (!m[1].startsWith('xmlns')) o[m[1].replace(/^[\w.-]+:/, ':')] = plain(m[2] ?? m[3])
  return o
}

// { n: 이름(앞붙임은 뺌), a: 속성, c: 안에 든 것, t: 글 }
export function tree(xml) {
  const top = { n: '', a: {}, c: [], t: '' }
  const up = [top]
  for (const m of xml.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    const at = up[up.length - 1]
    if (m[3]) {
      if (m[2]) { if (up.length > 1) up.pop() } else {
        const e = { n: m[3], a: attrs(m[4]), c: [], t: '' }
        at.c.push(e)
        if (!m[5]) up.push(e)
      }
    } else if (m[1] !== undefined) at.t += m[1]
    else if (m[6] !== undefined && (m[6].trim() || at.n === 't')) at.t += plain(m[6])
  }
  return top.c[0] || top
}
export const kid = (e, ...names) => names.reduce((x, n) => x?.c.find((y) => y.n === n), e)
export const kids = (e, n) => (e ? e.c.filter((x) => x.n === n) : [])
// 한셀은 서식 하나를 여러 갈래로 감싸 둔다. 번호는 감싼 것 하나를 한 칸으로 센다
export const slots = (e, n) => (e ? e.c.map((x) => (x.n === 'AlternateContent' ? kid(kid(x, 'Fallback') || x.c[0], n) : x)).filter((x) => x?.n === n) : [])
export const deep = (e, n, out = []) => { for (const x of e?.c || []) { if (x.n === n) out.push(x); deep(x, n, out) } return out }

// 한셀은 이름마다 앞붙임(x:)을 단다. 떼고 읽는다
const MAIN = '="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
const plainNames = (xml) => {
  const root = xml.match(/<([\w.-]+):[\w.-]+\b[^>]*>/)
  if (!root || xml.search(/<[\w.-]/) !== root.index || !root[0].includes(`xmlns:${root[1]}${MAIN}`)) return xml
  return xml.replace(`xmlns:${root[1]}${MAIN}`, `xmlns${MAIN}`).replace(new RegExp(`<(/?)${root[1]}:`, 'g'), '<$1')
}

const full = (from, to) => {
  if (to.startsWith('/')) return to.slice(1)
  const out = from.split('/').slice(0, -1)
  for (const p of to.split('/')) { if (p === '..') out.pop(); else if (p !== '.') out.push(p) }
  return out.join('/')
}

// 풀어 놓은 파일 { z, get(자리) 글, rels(자리) {id: {type, to, out}}, book, wb, sheets: [{ name, state, path }] }
export function open(bytes) {
  let sum = 0
  const z = unzipSync(bytes, { filter: (f) => { sum += f.originalSize; if (sum > BIG) throw new Error('BIG'); return true } })
  const get = (p) => (z[p] ? plainNames(strFromU8(z[p]).replace(/^\uFEFF/, '')) : '')
  const rels = (p) => {
    const i = p.lastIndexOf('/') + 1
    const o = {}
    for (const e of tree(get(`${p.slice(0, i)}_rels/${p.slice(i)}.rels`)).c) o[e.a.Id] = { type: e.a.Type.split('/').pop(), out: e.a.TargetMode === 'External', to: e.a.TargetMode === 'External' ? e.a.Target : full(p, e.a.Target) }
    return o
  }
  const book = Object.values(rels('')).find((r) => r.type === 'officeDocument')?.to
  if (!book || !z[book]) throw new Error('BOOK')
  const wb = tree(get(book))
  const links = rels(book)
  const one = (type) => Object.values(links).find((r) => r.type === type)?.to || ''
  const sheets = kids(kid(wb, 'sheets'), 'sheet').map((s) => ({ name: s.a.name, state: (s.a.state || '').replace('visible', ''), path: links[s.a[':id']]?.to || '', type: links[s.a[':id']]?.type })).filter((s) => s.type === 'worksheet')
  return { z, get, rels, book, wb, links, sheets, sst: one('sharedStrings'), styles: one('styles'), theme: one('theme') }
}

// 시트 글을 칸 자료 앞, 줄들, 뒤로 가른다
export function cut(xml) {
  const m = xml.match(/<sheetData\s*(?:\/>|>)/)
  if (!m) return null
  const from = m.index
  const end = m[0].endsWith('/>') ? from + m[0].length : xml.indexOf('</sheetData>', from) + 12
  return { head: xml.slice(0, from), data: m[0].endsWith('/>') ? '' : xml.slice(from + m[0].length, end - 12), tail: xml.slice(end) }
}
const ROW = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g
const CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
export const attr = (s, n) => s.match(new RegExp(`(?:^|\\s)${n}="([^"]*)"`))?.[1]
const REF = /(?:^|\s)r="([^"]*)"/
export function* rowsOf(data) {
  let n = 0
  for (const m of data.matchAll(ROW)) {
    n = +(m[1].match(REF)?.[1] || n + 1)
    const cells = []
    let c = 0
    for (const q of (m[2] || '').matchAll(CELL)) {
      const ref = q[1].match(REF)?.[1]
      c = ref ? colOf(ref) : c + 1
      cells.push({ ref: ref || nameOf(c) + n, col: c, a: q[1], in: q[2] || '', raw: q[0], own: !!ref })
    }
    yield { r: n, a: m[1], cells, raw: m[0], own: REF.test(m[1]) }
  }
}
export const colOf = (ref) => { let n = 0; for (const ch of ref) { const k = ch.charCodeAt(0); if (k < 65 || k > 90) break; n = n * 26 + k - 64 } return n }
export const nameOf = (n) => { let s = ''; for (; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s }
export const inner = (xml, tag) => xml.match(new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`))
