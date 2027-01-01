// 워드 파일(.docx)을 부품으로 풀고, 글자 하나 잃지 않게 읽고 쓰는 밑바탕. 일꾼 안에서도 돈다(DOMParser 없음)
import { strFromU8, unzipSync } from 'fflate'

const BIG = 400e6 // 압축을 풀었을 때 이보다 크면 하지 않는다
const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w.:-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+/g
const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// 태그 하나 = { n: 이름, a: 속성 글, c: 안에 든 것(태그나 글), src·s·e: 원래 글에서의 자리 }. 새로 만든 것은 src 가 없다
export function parse(src) {
  const top = { n: '', a: '', c: [] }
  const up = []
  let at = top
  for (const m of src.matchAll(TAG)) {
    if (!m[3]) {
      if (m[1] !== undefined) at.c.push(safe(m[1]))
      else if (m[0][0] !== '<') at.c.push(m[0])
    } else if (m[2]) {
      if (at.n !== m[3]) throw new Error('XML')
      at.e = m.index + m[0].length
      at = up.pop()
    } else {
      const e = { n: m[3], a: m[4], c: [], src, s: m.index, e: m.index + m[0].length }
      at.c.push(e)
      if (!m[5]) { up.push(at); at = e }
    }
  }
  if (up.length) throw new Error('XML')
  const root = top.c.find((e) => e.n)
  if (!root) throw new Error('XML')
  return root
}
export const out = (e) => (typeof e === 'string' ? e : e.src !== undefined ? e.src.slice(e.s, e.e) : e.c.length ? `<${e.n}${e.a}>${e.c.map(out).join('')}</${e.n}>` : `<${e.n}${e.a}/>`)
export const make = (n, a = '', c = []) => ({ n, a: typeof a === 'string' ? a : write(a), c })

export const attrs = (e) => {
  if (!e.m) {
    e.m = new Map()
    for (const m of e.a.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.m.set(m[1], m[2] ?? m[3].replace(/"/g, '&quot;'))
  }
  return e.m
}
const write = (m) => [...m].map(([k, v]) => ` ${k}="${v}"`).join('')
export const get = (e, k) => (e ? attrs(e).get(k) : undefined)
export const kid = (e, n) => e?.c.find((x) => x.n === n) || null
export const kids = (e, n) => (e ? e.c.filter((x) => x.n === n) : [])
export function walk(e, f) { for (const x of e.c) if (x.n) { f(x); walk(x, f) } }
export const words = (e) => { let s = ''; if (e.n === 'w:t') s = e.c.join(''); else for (const x of e.c) if (x.n) s += words(x); return s }

const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1)
export const relsOf = (p) => `${dir(p)}_rels/${p.slice(dir(p).length)}.rels`
export const full = (from, to) => {
  if (to[0] === '/') return to.slice(1)
  const at = dir(from).split('/').slice(0, -1)
  for (const p of to.split('/')) { if (p === '..') at.pop(); else if (p !== '.') at.push(p) }
  return at.join('/')
}
// 한 부품에서 다른 부품을 가리키는 길
export const way = (from, to) => {
  const [a, b] = [dir(from).split('/').slice(0, -1), to.split('/')]
  while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift() }
  return '../'.repeat(a.length) + b.join('/')
}

// 풀어 놓은 파일 { z: 부품들, text(자리), rels(자리) = Map(번호 → { type, target, out: 밖으로 나가는 것, to }), main: 본문 자리, one(종류) }
export function open(bytes) {
  let sum = 0
  const z = unzipSync(bytes, { filter: (f) => { sum += f.originalSize; if (sum > BIG) throw new Error('BIG'); return !f.name.endsWith('/') } })
  const text = (p) => (z[p] ? strFromU8(z[p]).replace(/^\uFEFF/, '') : '')
  const rels = (p) => {
    const m = new Map()
    const t = text(relsOf(p))
    if (t) for (const e of kids(parse(t), 'Relationship')) {
      const away = get(e, 'TargetMode') === 'External'
      const target = get(e, 'Target')
      m.set(get(e, 'Id'), { type: get(e, 'Type'), target, out: away, to: away ? '' : full(p, decodeURI(target)) })
    }
    return m
  }
  const main = [...rels('').values()].find((r) => r.type.endsWith('/officeDocument'))?.to
  if (!main || !z[main]) throw new Error('BODY')
  const links = rels(main)
  const one = (type) => [...links.values()].find((r) => r.type.endsWith('/' + type) && z[r.to])?.to || ''
  return { z, text, rels, main, one }
}
