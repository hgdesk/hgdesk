// 일꾼 안에서 도는 워드 일
import { side } from './canon.js'
import { settle } from './settle.js'
import { get, parse } from './xml.js'

// 편집기가 만든 것 그대로 저장할 때 빠지는 것의 이름
const NAMES = [
  ['줄 격자', /<w:docGrid\b/g], ['글자 단위 줄바꿈', /<w:wordWrap\b/g], ['글자 너비', /<w:w\b/g], ['강조점', /<w:em\b/g], ['윗주', /<w:ruby\b/g], ['표 대각선', /<w:(tl2br|tr2bl)\b/g],
  ['표 줄의 모양', /<w:tblPrEx\b/g], ['옛 도형', /<v:(shape|rect|oval|line|group)\b/g], ['이어진 내용 칸', /<w:dataBinding\b/g],
]
function lost(o, a) {
  const [x, y] = [o, a].map((b) => { const P = side(b); return [P.main, ...[...P.body.rels.values()].filter((r) => !r.out && /\.xml$/.test(r.to)).map((r) => r.to)].map(P.text).join('') })
  const list = NAMES.map(([what, re]) => ({ sheet: '', what, n: (x.match(re) || []).length - (y.match(re) || []).length })).filter((l) => l.n > 0)
  return list.length ? list : [{ sheet: '', what: '문서의 세부 모양', n: 1 }]
}
const less = (o, a) => { try { return lost(o, a) } catch { return [{ sheet: '', what: '확인하지 못한 내용', n: 1 }] } }

// 글자마다, 그리고 문단·표·칸·그림이 몇 개인지. 윗주는 편집기가 버리고 옛 도형은 새 도형으로 바뀌므로 그 안은 세지 않는다
const COUNT = new Set(['w:p', 'w:tbl', 'w:tr', 'w:tc', 'w:footnoteReference', 'w:endnoteReference'])
const PICS = new Set(['w:drawing', 'w:pict', 'w:object'])
function tally(bytes) {
  const m = new Map()
  const add = (k) => m.set(k, (m.get(k) || 0) + 1)
  const see = (e) => {
    if (e.n === 'mc:Fallback' || e.n === 'w:ruby') return
    if (/note$/.test(e.n) && get(e, 'w:type')) return // 주석의 구분선. 편집기는 주석이 없는 문서에도 만들어 둔다
    if (PICS.has(e.n)) return add('pic')
    if (COUNT.has(e.n)) add(e.n)
    if (e.n === 'w:t' || e.n === 'w:delText') for (const c of e.c.join('')) add(c)
    for (const x of e.c) if (x.n) see(x)
    return undefined
  }
  const P = side(bytes)
  see(P.body.root)
  for (const r of P.body.rels.values()) if (/\/(header|footer|footnotes|endnotes|comments)$/.test(r.type) && P.z[r.to]) see(P.story(r.to).root)
  return m
}
// 원본에 넣은 것(m)이 고친 것과 같은지: 편집기가 고치기 전(a)과 뒤(b)에 달라진 만큼만 원본(o)과 달라야 한다
function right(o, a, b, m) {
  const [O, A, B, M] = [o, a, b, m].map(tally)
  for (const k of new Set([...O.keys(), ...A.keys(), ...B.keys(), ...M.keys()])) {
    if ((M.get(k) || 0) - (O.get(k) || 0) !== (B.get(k) || 0) - (A.get(k) || 0)) return k
  }
  return ''
}

// 고친 것을 어떻게 저장할지 정한다. all = 원본에 넣지 않고 편집기가 만든 것 그대로. 그때는 함께 달라지는 것도 알려 준다
export function settleWord(_, { o, a, b, all }) {
  const r = all ? { kind: 'whole', bytes: b } : settle(o, a, b)
  if (r.kind === 'none') return { kind: r.kind }
  if (r.kind === 'part') {
    const no = right(o, a, b, r.bytes)
    if (!no) return { kind: r.kind, bytes: r.bytes, lost: [] }
    r.why = '개수 ' + no
  }
  return { kind: 'whole', bytes: b, lost: less(o, a), why: r.why }
}

// 저장하기 전에 부품마다 짝이 맞게 적혔는지 본다
export function checkWord(_, { buf }) {
  const P = side(new Uint8Array(buf))
  for (const n of Object.keys(P.z)) if (/\.(xml|rels)$/.test(n)) parse(P.text(n))
  return { pages: 1 }
}
