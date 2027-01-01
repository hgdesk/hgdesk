// 워드 파일(.docx, .doc)에서 글을 뽑아 목록에 쓸 모양으로 줄인다 → { pages, items }. 파일 하나가 문서 한 건이다
import { strFromU8, unzipSync } from 'fflate'
import { describe } from './recog.js'
import { findBiz, findDate, findWon } from './facts.js'
import { stream } from './xls.js'

const BIG = 300e6 // 압축을 풀었을 때 이보다 크면 읽지 않는다
const TEXT = 1e6 // 찾기에 쓰는 글은 여기까지

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m))
const attr = (s, n) => plain(s.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${n}="([^"]*)"`))?.[1] ?? '')
const on = (s) => !/val="(0|false|off|none)"/.test(s)
const tidy = (s) => s.replace(/\s+/g, ' ').trim()

// 안에 든 글을 세지 않는 것: 지운 글, 옮기기 전 글, 같은 글을 옛 형식으로 한 번 더 적은 것, 한자 위의 작은 글, 바꾸기 전 모양
const SKIP = new Set(['Fallback', 'del', 'moveFrom', 'rt', 'rPrChange', 'pPrChange'])
const TAG = /<(\/?)(?:\w+:)?(p|tbl|tc|t|tab|br|cr|noBreakHyphen|r|pPr|sz|b|pStyle|Fallback|del|moveFrom|rt|rPrChange|pPrChange)(?=[\s/>])([^>]*?)(\/?)>([^<]*)/g

// 문단 모양마다의 글자 크기(반 포인트)와 굵기. 적혀 있지 않으면 바탕이 된 모양을 따른다
function styles(xml) {
  const own = new Map()
  let normal = ''
  for (const m of xml.matchAll(/<w:style\b([^>]*?)(?:\/>|>([\s\S]*?)<\/w:style>)/g)) {
    const body = m[2] || ''
    if (attr(m[1], 'type') !== 'paragraph') continue
    const id = attr(m[1], 'styleId')
    if (/default="(1|true)"/.test(m[1])) normal = id
    const b = body.match(/<w:b(?:\s[^>]*)?\/>/)?.[0]
    own.set(id, { up: body.match(/<w:basedOn\b[^>]*val="([^"]*)"/)?.[1], size: +body.match(/<w:sz\b[^>]*val="(\d+)"/)?.[1] || 0, bold: b ? on(b) : null })
  }
  const base = +xml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0].match(/<w:sz\b[^>]*val="(\d+)"/)?.[1] || 20
  const done = new Map()
  return (id) => {
    const at = own.has(id) ? id : normal
    if (!done.has(at)) {
      let [size, bold] = [0, null]
      for (let s = own.get(at), n = 0; s && n < 20; s = own.get(s.up), n++) { size ||= s.size; bold ??= s.bold }
      done.set(at, { size: size || base, bold: !!bold })
    }
    return done.get(at)
  }
}

// 문단과 표를 차례대로 [{ x: [글], tb: 표인가, h: [[글, 크기, 굵기]] }]. 표는 칸마다 글 하나
function blocks(xml, style) {
  const out = []
  const stack = [] // 글상자가 있으면 문단 안에 문단이 또 있다
  let [skip, pPr, tbl, cell, room] = [0, 0, null, null, TEXT]
  let deep = 0 // 표 안의 표
  let run = {}
  for (const [, shut, name, a, self, said] of xml.matchAll(TAG)) {
    if (SKIP.has(name)) { if (!self) skip += shut ? -1 : 1; continue }
    if (skip) continue
    const p = stack.at(-1)
    if (name === 'pPr') pPr += self ? 0 : shut ? -1 : 1
    else if (name === 'p') {
      if (!shut && !self) { stack.push({ t: '', size: 0, bold: false, st: style('') }); pPr = 0 } else if (shut && p) {
        stack.pop()
        const t = p.t.split('\n').map(tidy).filter(Boolean).join('\n')
        room -= t.length
        if (!t) continue
        if (cell) { cell.push(t); tbl.h.push([t, p.size, p.bold]) } else out.push({ x: [t], tb: 0, h: [[t, p.size, p.bold]] })
        if (room < 0) break
      }
    } else if (name === 'tbl') {
      if (!shut && !deep++) tbl = { x: [], tb: 1, h: [] }
      else if (shut && !--deep) { if (tbl.x.some(Boolean)) out.push(tbl); [tbl, cell] = [null, null] }
    } else if (name === 'tc') {
      if (deep !== 1 || self) continue
      if (!shut) cell = []
      else if (cell) { tbl.x.push(cell.join('\n')); cell = null }
    } else if (shut || !p) continue
    else if (name === 'pStyle') p.st = style(attr(a, 'val'))
    else if (name === 'r') run = {}
    else if (pPr) continue // 문단 끝 표시의 모양
    else if (name === 'sz') run.size = +attr(a, 'val')
    else if (name === 'b') run.bold = on(a)
    else if (name === 't') {
      if (self) continue
      p.t += plain(said)
      if (!said.trim()) continue
      p.size = Math.max(p.size, run.size || p.st.size)
      p.bold ||= run.bold ?? p.st.bold
    } else p.t += name === 'tab' ? ' ' : name === 'noBreakHyphen' ? '-' : '\n'
  }
  return out
}

function readDocx(bytes) {
  let sum = 0
  const z = unzipSync(bytes, {
    filter: (f) => {
      if (!/\.(xml|rels)$/i.test(f.name) || /\/(theme|media|charts|diagrams|embeddings|glossary)\//i.test(f.name)) return false
      sum += f.originalSize
      if (sum > BIG) throw new Error('LATE')
      return true
    },
  })
  const get = (p) => (z[p] ? strFromU8(z[p]) : '')
  const rels = (p) => [...get(p).matchAll(/<Relationship\b([^>]*)>/g)].map((m) => ({ type: attr(m[1], 'Type'), to: attr(m[1], 'Target') }))
  const book = (rels('_rels/.rels').find((r) => r.type.endsWith('/officeDocument'))?.to || 'word/document.xml').replace(/^\//, '')
  const base = book.slice(0, book.lastIndexOf('/') + 1)
  const main = get(book)
  if (!/<w:document\b/.test(main)) throw new Error('지원하지 않는 형식')
  const links = rels(base + '_rels/' + book.slice(base.length) + '.rels')
  const at = (type) => links.filter((r) => r.type.endsWith('/' + type)).map((r) => get(r.to.startsWith('/') ? r.to.slice(1) : base + r.to))
  const style = styles(at('styles')[0] || '')
  return {
    pages: +get('docProps/app.xml').match(/<Pages>(\d+)</)?.[1] || 1,
    out: blocks(main, style),
    more: ['footnotes', 'endnotes', 'comments', 'header', 'footer'].flatMap(at).flatMap((x) => blocks(x, style)),
  }
}

// 옛 워드(97~2003). 글은 조각으로 나뉘어 있고, 조각이 있는 자리는 표 스트림에 적혀 있다
function readDoc(bytes) {
  const b = stream(bytes, ['WordDocument'])
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 0x1AA || v.getUint16(0, true) !== 0xA5EC || v.getUint16(2, true) < 0xC1) throw new Error('지원하지 않는 형식') // 워드 95 까지의 것
  const flag = v.getUint16(10, true)
  if (flag & 0x100) throw new Error('암호')
  const t = stream(bytes, [flag & 0x200 ? '1Table' : '0Table'])
  const d = new DataView(t.buffer, t.byteOffset, t.byteLength)
  let p = v.getUint32(0x1A2, true)
  const end = p + v.getUint32(0x1A6, true)
  while (p < end && t[p] === 1) p += 3 + d.getUint16(p + 1, true)
  if (t[p] !== 2) throw new Error('지원하지 않는 형식')
  const n = (d.getUint32(p + 1, true) - 4) / 12
  p += 5
  const [wide, thin] = [new TextDecoder('utf-16le'), new TextDecoder('windows-1252')]
  let s = ''
  for (let i = 0; i < n && s.length < TEXT; i++) {
    const len = d.getUint32(p + i * 4 + 4, true) - d.getUint32(p + i * 4, true)
    const fc = d.getUint32(p + (n + 1) * 4 + i * 8 + 2, true)
    const from = fc & 0x40000000 ? (fc & 0x3FFFFFFF) / 2 : fc
    s += fc & 0x40000000 ? thin.decode(b.subarray(from, from + len)) : wide.decode(b.subarray(from, from + len * 2))
  }
  // 13 = 쪽 번호 같은 것을 만드는 식의 시작, 14 = 그 결과의 시작, 15 = 끝. 결과만 남긴다
  let last
  // oxlint-disable-next-line no-control-regex
  do { last = s; s = s.replace(/\x13[^\x13\x14\x15]*(?:\x14([^\x13\x14\x15]*))?\x15/g, '$1') } while (s !== last)
  const size = v.getUint32(0x4C, true) // 본문 글자 수. 뒤에는 각주·머리말이 이어진다
  // oxlint-disable-next-line no-control-regex
  const lines = (x) => x.split(/[\r\x07\x0B\x0C\n]/).map((l) => tidy(l.replace(/\x1E/g, '-').replace(/[\x00-\x08\x0E-\x1F]/g, ''))).filter(Boolean)
  return { pages: 1, out: lines(s).map((l) => ({ x: [l], tb: 0, h: [] })), more: [], size }
}

export function wordOf(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4B) return readDocx(bytes)
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) return readDoc(bytes)
  throw new Error('지원하지 않는 형식')
}

export const linesWord = (bytes) => wordOf(bytes).out.flatMap((z) => z.x.flatMap((t) => t.split('\n'))).filter(Boolean)

export function readWord(bytes) {
  const { pages, out, more } = wordOf(bytes)
  // 본문보다 큰 글이 제목 후보다. 크기가 같으면 굵은 글
  const n = new Map()
  for (const [t, size] of out.flatMap((z) => z.h)) n.set(size, (n.get(size) || 0) + t.length)
  const body = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 20
  const z = out.slice(0, 200).map(({ x, tb, h }) => {
    const c = h.filter(([t]) => t.length <= 80 && /[가-힣A-Za-z]{2}/.test(t.replace(/\s/g, '')))
    const top = c.reduce((a, q) => (q[1] > (a?.[1] || 0) ? q : a), null)
    return { x, tb, pg: 1, ...(top && top[1] >= body * 1.2 ? { big: [tidy(top[0]), top[1]] } : { wk: c.find((q) => q[2] && q[1] >= body)?.[0] }) }
  })
  const lines = out.flatMap((q) => q.x.flatMap((t) => t.split('\n'))).filter(Boolean)
  return {
    pages,
    items: [{
      n: 1, of: 1, pg: 1, at: null, ...describe(z),
      date: findDate(lines), biz: findBiz(lines), won: findWon(lines),
      text: [...lines, ...more.flatMap((q) => q.x)].join('\n').slice(0, TEXT),
    }],
  }
}
