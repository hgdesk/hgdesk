// 고친 워드 문서를 어떻게 저장할지 정한다
// o = 연 파일, a = 그것을 편집기가 그대로 다시 저장한 것, b = 고친 뒤 편집기가 저장한 것
// 편집기는 저장할 때 모르는 것(한글 줄바꿈 설정, 줄 격자, 글자 너비, 윗주, 표 대각선…)을 버린다
// 그래서 a 와 b 가 다른 문단·칸·속성만 원본에 바꿔 넣는다. 나머지는 원본의 글자 그대로다
// 결과 { kind: 'none' } 안 고침 | { kind: 'part', bytes } 원본에 넣음 | { kind: 'whole', bytes, why } 넣지 못해 편집기가 만든 것 그대로
import { strFromU8, strToU8, zipSync } from 'fflate'
import { canon, DRAWN, EMPTY, extra, MARKED, meaning, nameOfStyle, side, STYLED, tail, whole as meansOf } from './canon.js'
import { ORDER, sorted } from './order.js'
import { fill, pair } from './pair.js'
import { attrs, full, get, kid, kids, make, out, parse, relsOf, walk, way, words } from './xml.js'

class Whole extends Error {}
const stop = (why) => { throw new Whole(why) }
const MAIN = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const UNITS = new Set(['w:p', 'w:tbl', 'w:tr', 'w:tc', 'w:sdt'])
const HEADS = { 'w:tbl': ['w:tblPr', 'w:tblGrid'], 'w:tr': ['w:tblPrEx', 'w:trPr'], 'w:tc': ['w:tcPr'], 'w:sdt': ['w:sdtPr', 'w:sdtEndPr', 'w:sdtContent'] }
const WRAPS = new Set(['w:hyperlink', 'w:ins', 'w:del', 'w:moveFrom', 'w:moveTo', 'w:sdt', 'w:fldSimple', 'w:smartTag', 'w:customXml', 'w:dir', 'w:bdo'])
const NOTES = { footnote: 'footnotes', endnote: 'endnotes' }
const same = (x, y) => x?.length === y?.length && x.every((v, i) => v === y[i])
const alias = (k) => k.replace(/^w:start(Chars)?$/, 'w:left$1').replace(/^w:end(Chars)?$/, 'w:right$1')
const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1) }

function put(O, A, B) {
  for (const P of [O, A, B]) if (get(P.body.root, 'xmlns:w') !== MAIN) stop('이름')
  const z = { ...O.z }
  const touched = new Map() // 바뀐 부품: 자리 → { path, root, rels, had: 원래 쓰던 연결 번호 }
  const types = parse(O.text('[Content_Types].xml'))
  const fresh = new Map() // 들여온 부품: b 의 자리 → 원본의 자리
  let dirty = false

  // ── 원본 쪽 부품 ──
  const story = (path) => {
    if (!touched.has(path)) {
      const { root, rels } = O.story(path)
      touched.set(path, { path, root, side: O, rels: new Map(rels), had: linked(root) })
    }
    return touched.get(path)
  }
  const linked = (root) => { const s = new Set(); walk(make('', '', [root]), (e) => { for (const [k, v] of attrs(e)) if (k.startsWith('r:')) s.add(v) }); return s }
  const room = (path) => { // 아직 안 쓰는 이름
    const [, head, end] = path.match(/^(.*?)\d*(\.\w+)$/)
    let n = 1
    while (z[`${head}${n}${end}`] || touched.has(`${head}${n}${end}`)) n++
    return `${head}${n}${end}`
  }
  const typed = (P, root, path) => get(kids(root, 'Override').find((e) => get(e, 'PartName') === '/' + path), 'ContentType') || get(kids(root, 'Default').find((e) => get(e, 'Extension').toLowerCase() === path.split('.').pop().toLowerCase()), 'ContentType')
  const bTypes = parse(B.text('[Content_Types].xml'))
  const setType = (path, type) => {
    if (!type || typed(O, types, path) === type) return
    delete types.src
    const ext = path.split('.').pop()
    if (!/\.xml$/.test(path) && !kids(types, 'Default').some((e) => get(e, 'Extension').toLowerCase() === ext.toLowerCase())) types.c.unshift(make('Default', ` Extension="${ext}" ContentType="${type}"`))
    else types.c.push(make('Override', ` PartName="/${path}" ContentType="${type}"`))
  }
  const addRel = (rels, r) => {
    for (const [id, x] of rels) if (x.type === r.type && x.out === r.out && (r.out ? x.target === r.target : x.to === r.to)) return id
    let n = rels.size + 1
    while (rels.has('rId' + n)) n++
    rels.set('rId' + n, r)
    return 'rId' + n
  }
  // 처음 생기는 부품(머리글·주석·메모·번호)을 만든다
  const birth = (path, from, root, type) => {
    setType(path, type || typed(B, bTypes, from))
    z[path] = new Uint8Array(0)
    touched.set(path, { path, root, side: O, rels: new Map(), had: new Set() })
    dirty = true
    return touched.get(path)
  }
  const ensure = (kind, top, type) => { // 본문에 하나만 딸린 부품
    const has = O.one(kind)
    if (has) return story(has)
    const made = [...touched.values()].find((s) => s.kind === kind)
    if (made) return made
    const path = O.main.replace(/[^/]*$/, kind + '.xml')
    const from = B.one(kind)
    const r = from ? B.story(from).root : null
    const s = birth(path, from, make(top || r.n, r ? r.a : ` xmlns:w="${MAIN}"`), type)
    s.kind = kind
    addRel(story(O.main).rels, { type: REL + '/' + kind, out: false, to: path })
    return s
  }

  // ── b 의 번호를 원본의 번호로 ──
  const ids = { ann: 0, draw: 0, para: new Set() }
  const O_TEXT = [O.main, ...[...O.body.rels.values()].filter((r) => /\/(header|footer|footnotes|endnotes|comments)$/.test(r.type) && O.z[r.to]).map((r) => r.to)].map((p) => O.text(p))
  const names = new Map() // 책갈피 이름 → 원본의 번호
  for (const t of O_TEXT) {
    for (const m of t.matchAll(/<w:(?:bookmarkStart|bookmarkEnd|ins|del|moveFrom|moveTo|\w+Change|\w+Range(?:Start|End))\b[^>]*?\sw:id="(\d+)"/g)) ids.ann = Math.max(ids.ann, +m[1])
    for (const m of t.matchAll(/<wp:docPr\b[^>]*?\sid="(\d+)"/g)) ids.draw = Math.max(ids.draw, +m[1])
    for (const m of t.matchAll(/w14:paraId="([^"]*)"/g)) ids.para.add(m[1])
    for (const m of t.matchAll(/<w:bookmarkStart\b[^>]*>/g)) names.set(m[0].match(/w:name="([^"]*)"/)?.[1], m[0].match(/w:id="([^"]*)"/)?.[1])
  }
  if (ids.draw > 2147483000) ids.draw = 0
  const markTo = (v) => {
    const n = B.marks.get(v)
    if (!names.has(n)) names.set(n, String(++ids.ann))
    return names.get(n)
  }

  const styleIds = new Map()
  const styleTo = (v) => {
    const e = B.styles.get(v)
    if (!e) return v
    const n = nameOfStyle(e)
    const has = O.byName.get(n)
    if (has !== undefined) return has
    if (!styleIds.has(n)) {
      let id = 'hg' + v
      while (O.styles.has(id)) id += 'a'
      styleIds.set(n, id)
      const st = ensure('styles')
      const r = bring(e, { o: st, b: B.part('styles') })
      const m = new Map(attrs(r))
      m.set('w:styleId', id)
      m.delete('w:default')
      st.root = make(st.root.n, st.root.a, [...st.root.c, make(r.n, m, r.c)])
      dirty = true
    }
    return styleIds.get(n)
  }

  const numIds = new Map()
  const shapeIds = new Map()
  const numTo = (v) => {
    const e = B.nums.get(v)
    if (!e || v === '0') return v
    const ref = (P) => meaning(make('w:numId'), 'w:val', v, P.body)
    if (O.nums.has(v) && A.nums.has(v) && ref(A) === ref(B)) return v
    if (!numIds.has(v)) {
      const s = ensure('numbering')
      const T = { o: s, b: B.part('numbering') }
      const shape = get(kid(e, 'w:abstractNumId'), 'w:val')
      const next = (n, k) => String(Math.max(-1, ...kids(s.root, n).map((x) => +get(x, k))) + 1)
      let list = [...s.root.c]
      if (!shapeIds.has(shape)) {
        const id = next('w:abstractNum', 'w:abstractNumId')
        shapeIds.set(shape, id)
        const at = list.findIndex((x) => x.n === 'w:num' || x.n === 'w:numIdMacAtCleanup')
        list.splice(at < 0 ? list.length : at, 0, make('w:abstractNum', ` w:abstractNumId="${id}"`, bring(B.shapes.get(shape), T).c))
      }
      const id = String(Math.max(1, +next('w:num', 'w:numId')))
      numIds.set(v, id)
      const num = make('w:num', ` w:numId="${id}"`, bring(e, T).c.map((x) => (x.n === 'w:abstractNumId' ? make(x.n, ` w:val="${shapeIds.get(shape)}"`) : x)))
      const at = list.findIndex((x) => x.n === 'w:numIdMacAtCleanup')
      list.splice(at < 0 ? list.length : at, 0, num)
      s.root = make(s.root.n, s.root.a, list)
      dirty = true
    }
    return numIds.get(v)
  }

  // 연결된 그림·차트·주소를 원본에 들이고 그 번호를 돌려준다
  const relTo = (T, v) => {
    const r = T.b.rels.get(v)
    if (!r) stop('연결')
    if (r.out) return addRel(T.o.rels, { type: r.type, target: r.target, out: true, to: '' })
    const to = copy(r.to, r.type)
    if (/\/diagramData$/.test(r.type)) z[to] = strToU8(B.text(r.to).replace(DRAWN, (_, x, id, y) => x + (T.b.rels.has(id) ? ` relId="${relTo(T, id)}"` : '') + y))
    return addRel(T.o.rels, { type: r.type, out: false, to })
  }
  function copy(from, type) {
    if (!B.z[from]) stop('부품')
    if (fresh.has(from)) return fresh.get(from)
    if (/\/image$/.test(type)) {
      const has = Object.keys(z).find((p) => p.includes('/media/') && same(z[p], B.z[from]))
      if (has) { fresh.set(from, has); return has }
    }
    const to = room(from)
    fresh.set(from, to)
    dirty = true
    if (/\/(header|footer)$/.test(type)) {
      const b = B.story(from)
      const s = birth(to, from, make(b.root.n, b.root.a))
      s.root = make(b.root.n, b.root.a, b.root.c.map((e) => bring(e, { o: s, b })))
      return to
    }
    z[to] = B.z[from]
    setType(to, typed(B, bTypes, from))
    const rels = B.rels(from)
    if (rels.size) z[relsOf(to)] = strToU8(relText(to, new Map([...rels].map(([id, r]) => [id, r.out ? r : { ...r, to: copy(r.to, r.type) }]))))
    return to
  }

  // 속성 값 하나를 원본에 맞게
  const turn = (e, k, v, T) => {
    if (k.startsWith('r:')) return relTo(T, v)
    if (k === 'w:val') {
      if (STYLED.has(e.n)) return styleTo(v)
      if (e.n === 'w:numId') return numTo(v)
    }
    if (k === 'w:id') {
      if (e.n.startsWith('w:bookmark')) return markTo(v)
      if (MARKED.test(e.n)) return String(++ids.ann)
      if (e.n === 'w:footnoteReference') return noteTo('footnote', v)
      if (e.n === 'w:endnoteReference') return noteTo('endnote', v)
      if (/^w:comment(Range|Ref)/.test(e.n)) return memoTo(v)
    }
    if (k === 'id' && e.n === 'wp:docPr') return String(++ids.draw)
    return v
  }

  // b 의 태그를 원본에 넣을 수 있게 베낀다
  function bring(e, T) {
    if (!e.n) return e
    if (e.n === 'mc:AlternateContent') { const g = core(e); if (g !== e && /\/(picture|chart|diagram)"/.test(out(g).match(/<a:graphicData\b[^>]*>/)?.[0] || '')) return bring(g, T) }
    const m = new Map()
    for (const [k, v] of attrs(e)) {
      if (k === 'oouserid') continue
      if (k === 'w14:paraId') { if (ids.para.has(v)) continue; ids.para.add(v) }
      m.set(k, turn(e, k, v, T))
    }
    const text = /:(t|delText|instrText|delInstrText)$/.test(e.n)
    const c = e.c.filter((x) => x.n || text || x.trim()).map((x) => bring(x, T)).filter((x) => !x.n || !EMPTY.has(x.n) || x.a || x.c.length)
    return make(e.n, m, sorted(e.n, c.filter((x) => !(x.n === 'w:r' && !x.c.some((y) => y.n && y.n !== 'w:rPr')) && !(/^w:(ins|del)$/.test(x.n) && !x.c.length && !/Pr$/.test(e.n)))))
  }

  // ── 셋 견주기 ──
  const eq = (a, b, T) => canon(a, T.a) === canon(b, T.b)
  const bare = (x) => (x && !(EMPTY.has(x.n) && !x.a && !x.c.length) ? x : null)
  const keyed = (e) => {
    const m = new Map()
    for (const x of e?.c || []) {
      if (!x.n) continue
      let k = alias(x.n)
      if (/Reference$/.test(k) && e.n === 'w:sectPr') k += get(x, 'w:type') || 'default'
      if (k === 'w:tblStylePr') k += get(x, 'w:type')
      if (k === 'w:lvl' || k === 'w:lvlOverride') k += get(x, 'w:ilvl')
      while (m.has(k)) k += '+'
      m.set(k, x)
    }
    return m
  }
  // 속성 묶음: a 와 b 가 다른 것만 b 의 것으로
  function props(o, a, b, T) {
    if (eq(a, b, T)) return o
    const n = (b || a).n
    if (!ORDER[n]) return leaf(o, a, b, T)
    const [ox, ax, bx] = [o, a, b].map(keyed)
    const now = new Map(ox)
    for (const k of new Set([...ax.keys(), ...bx.keys()])) {
      const [x, y, w] = [ox, ax, bx].map((m) => m.get(k) || null)
      if (eq(y, w, T)) continue
      let r
      if (x && y && w && n === 'w:sectPr' && /^w:(header|footer)Reference/.test(k)) { page(x, y, w, T); r = x } else r = bare(w || (ORDER[y.n] && x) ? props(x, y, w, T) : null)
      if (r) now.set(k, r)
      else now.delete(k)
    }
    return bare(make(n, o ? o.a : '', sorted(n, [...now.values()])))
  }
  function leaf(o, a, b, T) {
    if (!b) return null
    if (!o || !a || o.n !== b.n || b.c.some((x) => x.n) || o.c.some((x) => x.n)) return bring(b, T)
    const m = new Map([...attrs(o)].map(([k, v]) => [alias(k), v]))
    for (const k of new Set([...attrs(a).keys(), ...attrs(b).keys()])) {
      const [x, y] = [[a, T.a], [b, T.b]].map(([e, S]) => (attrs(e).has(k) ? meaning(e, k, get(e, k), S) : undefined))
      if (x === y) continue
      if (y === undefined) m.delete(k)
      else if (y !== null) m.set(k, turn(b, k, get(b, k), T))
    }
    return make(o.n, m, out(a.c.map(out).join('')) === out(b.c.map(out).join('')) ? o.c : b.c)
  }
  // 머리글·바닥글은 부품이 따로다
  const paged = new Set()
  function page(x, y, w, T) {
    const at = (e, S) => S.rels.get(get(e, 'r:id'))?.to
    const [po, pa, pb] = [at(x, O.body), at(y, T.a), at(w, T.b)]
    if (paged.has(po)) return
    paged.add(po)
    const s = story(po)
    const t = { o: s, a: A.story(pa), b: B.story(pb) }
    s.root = make(s.root.n, s.root.a, list(s.root.c, t.a.root.c, t.b.root.c, t))
    dirty = true
  }

  // 그림·도형: 같은 자리의 태그끼리 견주며 내려간다
  const core = (e) => (e.n === 'mc:AlternateContent' ? kid(e, 'mc:Choice')?.c.find((x) => x.n) || e : e)
  // 옛 방식(VML)으로 적힌 글 상자를 편집기는 새 방식으로 바꿔 적는다. 상자 안의 글만 고쳤으면 옛 상자에 글만 바꿔 넣는다
  function boxes(o, a, b, T) {
    const [x, y, w] = [o, a, b].map((e) => { const l = []; walk(make('', '', [e]), (v) => { if (/:txbxContent$/.test(v.n)) l.push(v) }); return l })
    const shell = (e, l, S) => l.reduce((t, v) => t.replace(canon(v, S), () => '□'), canon(e, S))
    if (!x.length || x.length !== y.length || y.length !== w.length || shell(a, y, T.a) !== shell(b, w, T.b)) return null
    const now = new Map(x.map((v, i) => [v, eq(y[i], w[i], T) ? v : make(v.n, v.a, list(v.c, y[i].c, w[i].c, T))]))
    const swap = (e) => (!e.n ? e : now.get(e) || make(e.n, e.a, e.c.map(swap)))
    return swap(o)
  }
  function deep(o, a, b, T) {
    if (eq(a, b, T)) return o
    if (o.n === 'mc:AlternateContent' && b.n === o.n && a.n === o.n) {
      const [x, y, w] = [o, a, b].map(core)
      if (x === o || x.n !== w.n || y.n !== w.n) return bring(b, T)
      const back = kid(b, 'mc:Fallback')
      return make(o.n, o.a, o.c.flatMap((e) => (e.n === 'mc:Choice' ? [make(e.n, e.a, [deep(x, y, w, T)])] : e.n === 'mc:Fallback' ? (back ? [bring(back, T)] : []) : [e])))
    }
    if (o.n !== b.n && b.n === 'mc:AlternateContent' && a.n === b.n) {
      const [y, w] = [a, b].map(core)
      return o.n === w.n && y.n === o.n ? deep(o, y, w, T) : boxes(o, y, w, T) || bring(b, T)
    }
    if (o.n !== a.n || a.n !== b.n) return bring(b, T)
    if (/:txbxContent$/.test(o.n)) return make(o.n, o.a, list(o.c, a.c, b.c, T))
    const m = new Map(attrs(o))
    for (const k of new Set([...attrs(a).keys(), ...attrs(b).keys()])) {
      const [x, y] = [[a, T.a], [b, T.b]].map(([e, S]) => (attrs(e).has(k) ? meaning(e, k, get(e, k), S) : undefined))
      if (x === y || y === null) continue
      if (y === undefined) m.delete(k)
      else m.set(k, turn(b, k, get(b, k), T))
    }
    const [ox, ax, bx] = [o, a, b].map((e) => e.c.filter((x) => x.n))
    const text = (e) => e.c.filter((x) => !x.n).join('').trim()
    if (!bx.length && !ax.length) return make(o.n, m, text(a) === text(b) ? o.c : b.c)
    const count = (l) => { const c = {}; return l.map((e) => `${e.n}/${(c[e.n] = (c[e.n] || 0) + 1)}`) }
    const [ok, ak, bk] = [ox, ax, bx].map(count)
    if (new Set([...ak, ...bk]).size !== new Set(ak).size && /^(wpg:|wpc:|v:group)/.test(o.n)) return make(o.n, m, bx.map((x) => bring(x, T))) // 묶음에 도형이 늘거나 줆
    const now = new Map(ok.map((k, i) => [k, ox[i]]))
    const list2 = []
    bk.forEach((k, i) => {
      const [x, y] = [now.get(k), ax[ak.indexOf(k)]]
      if (y && !x) { if (!eq(y, bx[i], T)) list2.push(bring(bx[i], T)); return } // 편집기가 덧붙이는 것
      list2.push(x && y ? deep(x, y, bx[i], T) : bring(bx[i], T))
    })
    // 편집기가 버리는 것은 원래 자리에 남긴다
    ok.forEach((k, i) => { if (!ak.includes(k) && !bk.includes(k)) list2.splice(i ? Math.max(0, list2.findIndex((e, j) => ok.slice(0, i).reverse().some((q) => bk[j] === q)) + 1) || list2.length : 0, 0, ox[i]) })
    return make(o.n, m, list2)
  }

  // ── 문단·표의 줄 ──
  const idsOf = (e) => {
    if (e.ids) return e.ids
    e.ids = []
    if (e.n === 'w:p') e.ids.push(get(e, 'w14:paraId'))
    else walk(e, (x) => { if (x.n === 'w:p') e.ids.push(get(x, 'w14:paraId')) })
    return e.ids
  }
  // 원본과 a 는 편집기가 차례를 바꾸지 않으므로 차례로 짝짓는다
  function mates(ou, au) {
    if (ou.length === au.length && ou.every((e, i) => e.n === au[i].n)) return ou
    const key = (e) => e.n + words(e)
    const to = fill(pair(ou.map(key), au.map(key)), ou.length, (i) => ou[i].n, (i) => au[i].n)
    const left = new Set(ou)
    to.forEach((i) => left.delete(ou[i]))
    for (const e of left) if (words(e)) stop('문단 짝')
    return [...to].map((i) => ou[i])
  }
  function follow(au, bu, T) {
    const at = new Map()
    au.forEach((e, i) => idsOf(e).forEach((id) => { if (id && !at.has(id)) at.set(id, i) }))
    const to = new Int32Array(bu.length).fill(-1)
    bu.forEach((e, j) => {
      const vote = new Map()
      for (const id of idsOf(e)) { const i = at.get(id); if (i !== undefined && au[i].n === e.n) vote.set(i, (vote.get(i) || 0) + 1) }
      let best = 0
      for (const [i, n] of vote) if (n > best) { best = n; to[j] = i }
    })
    if (au.length === bu.length && to.every((v) => v < 0) && au.every((e, i) => e.n === bu[i].n)) return to.map((v, i) => i)
    const free = au.map((e, i) => i).filter((i) => !to.includes(i))
    const lone = bu.map((e, i) => i).filter((i) => to[i] < 0)
    if (free.length && lone.length) pair(free.map((i) => canon(au[i], T.a)), lone.map((i) => canon(bu[i], T.b))).forEach((v, k) => { if (v >= 0) to[lone[k]] = free[v] })
    return to
  }
  const markKey = (e, S) => e.n + (meaning(e, 'w:id', get(e, 'w:id'), S) ?? '') + (/bookmark/.test(e.n) ? '' : canon(e, S))

  function list(ok, ak, bk, T) {
    const [oc, ac, bc] = [ok, ak, bk].map((l) => l.filter((e) => e.n && e.n !== 'w:proofErr'))
    const [ou, au, bu] = [oc, ac, bc].map((l) => l.filter((e) => UNITS.has(e.n)))
    const ao = mates(ou, au)
    const ba = follow(au, bu, T)
    const kept = new Set([...ba].filter((i) => i >= 0).map((i) => ao[i]))
    const mine = new Set(ao)
    const [am, bm] = [[ac, T.a], [bc, T.b]].map(([l, S]) => new Set(l.filter((e) => !UNITS.has(e.n)).map((e) => markKey(e, S))))
    const oSide = { rels: T.o.rels, side: O }
    // 원본에만 있는 것(문단 사이의 책갈피 등)은 바로 앞 것에 붙여 둔다
    const lead = []
    const after = new Map()
    let last = null
    for (const e of oc) {
      if (mine.has(e)) { if (kept.has(e)) last = e; continue }
      if (!UNITS.has(e.n)) { const k = markKey(e, oSide); if (am.has(k) && !bm.has(k)) continue }
      if (last) after.set(last, [...(after.get(last) || []), e])
      else lead.push(e)
    }
    const res = [...lead]
    const talk = groups(ao, au, bu, ba, T)
    let i = -1
    for (const e of bc) {
      if (!UNITS.has(e.n)) { if (!am.has(markKey(e, T.b))) res.push(bring(e, T)); continue }
      i++
      const a = ba[i] >= 0 ? au[ba[i]] : null
      const o = a && ao[ba[i]]
      if (o && eq(a, e, T)) res.push(o)
      else if (e.n === 'w:p') res.push(para(o, a, e, talk(i), T))
      else res.push(o ? box(o, a, e, T) : bring(e, T))
      if (o && after.has(o)) { res.push(...after.get(o)); after.delete(o) }
    }
    return res
  }
  function box(o, a, b, T) {
    const top = HEADS[o.n]
    const c = []
    for (const h of top) {
      const [x, y, w] = [o, a, b].map((e) => kid(e, h))
      if (h === 'w:sdtContent') { if (w) c.push(make(h, x?.a || '', list(x?.c || [], y?.c || [], w.c, T))) } else if (h === 'w:tblGrid') c.push(eq(y, w, T) ? x : bring(w, T))
      else c.push(h === 'w:sdtPr' ? untie(props(x, y, w, T), a, b, T) : props(x, y, w, T))
    }
    const rest = (e) => e.c.filter((x) => !top.includes(x.n))
    return make(o.n, o.a, [...c.filter(Boolean), ...(o.n === 'w:sdt' ? [] : list(rest(o), rest(a), rest(b), T))])
  }
  // 다른 자료와 이어진 내용 칸은 글을 고치면 끊는다. 그대로 두면 워드가 열 때 옛 글로 되돌린다
  const untie = (p, a, b, T) => (p && !eq(kid(a, 'w:sdtContent'), kid(b, 'w:sdtContent'), T) && p.c.some((e) => /:dataBinding$/.test(e.n)) ? make(p.n, p.a, p.c.filter((e) => !/:dataBinding$/.test(e.n))) : p)

  // ── 문단 안 ──
  // 글자 하나, 그림 하나를 한 알로 늘어놓는다. k = 이름, l = 느슨한 이름
  function beads(ps, S) {
    const l = []
    const go = (e, p, path) => {
      for (const x of e.c) {
        if (!x.n || x.n === 'w:pPr' || x.n === 'w:proofErr' || x.n === 'w:sdtPr' || x.n === 'w:sdtEndPr') continue
        if (x.n === 'w:r') {
          const r = kid(x, 'w:rPr')
          x.from = l.length
          for (const y of x.c) {
            if (!y.n || y.n === 'w:rPr' || y.n === 'w:lastRenderedPageBreak') continue
            if (y.n === 'w:t' || y.n === 'w:delText') for (const ch of y.c.join('').match(/&[^;]+;|[\s\S]/gu) || []) l.push({ k: ch, ch, p, r, run: x, path })
            else l.push({ ...name(y, S), e: y, p, r, run: x, path })
          }
          x.to = l.length
        } else if (WRAPS.has(x.n)) { x.from = l.length; go(x.n === 'w:sdt' ? kid(x, 'w:sdtContent') || make('') : x, p, [...path, x]); x.to = l.length } else l.push({ ...name(x, S), e: x, p, path })
      }
    }
    for (const p of ps) { p.from = l.length; go(p, p, []); p.to = l.length; l.push({ k: '¶', l: '', p, path: [] }) }
    return l
  }
  function name(e, S) {
    const l = /^(w:drawing|w:pict|w:object|mc:AlternateContent)$/.test(e.n) ? 'G' : e.n === 'w:fldChar' ? e.n + get(e, 'w:fldCharType') : /bookmark/.test(e.n) ? e.n + S.side.marks.get(get(e, 'w:id')) : e.n
    return { k: l + canon(e, S), l }
  }
  // 고친 문단과 그 곁의 새 문단·없어진 문단을 한 묶음으로 본다(문단을 나누거나 합쳐도 글자의 짝을 찾게)
  function groups(ao, au, bu, ba, T) {
    const gone = new Set(au.map((e, i) => i))
    ba.forEach((i) => gone.delete(i))
    const p = (l, i) => l[i]?.n === 'w:p'
    const made = new Map()
    return (j) => {
      let [s, e] = [j, j]
      while (ba[s] < 0 && p(bu, s - 1)) s--
      while (p(bu, e + 1) && ba[e + 1] < 0) e++
      if (ba[s] < 0 && p(bu, e + 1)) e++
      if (made.has(s)) return made.get(s)
      const hit = [s, e].filter((i) => ba[i] >= 0).map((i) => ba[i])
      let [x, y] = hit.length ? [Math.min(...hit), Math.max(...hit)] : [0, -1]
      if (!hit.length) {
        let prev = s - 1
        while (prev >= 0 && ba[prev] < 0) prev--
        x = prev >= 0 ? ba[prev] + 1 : 0
        y = x - 1
        while (gone.has(y + 1) && p(au, y + 1)) y++
      } else {
        while (gone.has(x - 1) && p(au, x - 1)) x--
        while (gone.has(y + 1) && p(au, y + 1)) y++
      }
      const as = au.slice(x, y + 1).filter((v) => v.n === 'w:p')
      const os = as.map((v) => ao[au.indexOf(v)]).filter(Boolean)
      const g = { b: beads(bu.slice(s, e + 1), T.b), a: beads(as, T.a), o: beads(os, { rels: T.o.rels, side: O }), mate: new Map(as.map((v) => [v, ao[au.indexOf(v)]])), done: new Set() }
      g.at = new Map(g.b.map((v, i) => [v.e, i]))
      const key = (l) => l.map((v) => v.k)
      g.ba = fill(pair(key(g.a), key(g.b)), g.a.length, (i) => g.a[i].l, (i) => g.b[i].l)
      const loose = (l) => l.map((v) => v.ch ?? (v.l || '¶'))
      g.ao = fill(pair(loose(g.o), loose(g.a)), g.o.length, (i) => (g.o[i].ch === undefined && g.o[i].l ? 'x' : ''), (i) => (g.a[i].ch === undefined && g.a[i].l ? 'x' : ''))
      g.alone = new Set(g.o.map((v, i) => i))
      g.ao.forEach((i) => g.alone.delete(i))
      made.set(s, g)
      return g
    }
  }

  function para(o, a, b, g, T) {
    const near = (from, to) => { for (let j = from; j < to; j++) if (g.ba[j] >= 0) return g.ba[j]; return -1 }
    if (!a) { // 새 문단은 글이 나온 문단이나 바로 앞 문단을 본뜬다
      let i = near(b.from, b.to)
      if (i < 0) for (let j = b.from - 1; j >= 0 && i < 0; j--) i = g.ba[j]
      a = i >= 0 ? g.a[i].p : null
      o = a && g.mate.get(a)
      const pp = o ? props(kid(o, 'w:pPr'), kid(a, 'w:pPr'), kid(b, 'w:pPr'), T) : kid(b, 'w:pPr') && bare(bring(kid(b, 'w:pPr'), T))
      const id = get(b, 'w14:paraId')
      const tag = id && !ids.para.has(id) ? ` w14:paraId="${id}"` : ''
      ids.para.add(id)
      return make('w:p', tag, [...(pp ? [pp] : []), ...inline(b, g, T, a)])
    }
    const pp = o ? props(kid(o, 'w:pPr'), kid(a, 'w:pPr'), kid(b, 'w:pPr'), T) : bare(kid(b, 'w:pPr') && bring(kid(b, 'w:pPr'), T))
    return make('w:p', o ? o.a : '', [...(pp ? [pp] : []), ...inline(b, g, T, a)])
  }

  function inline(p, g, T, home) {
    const res = []
    // 원본에만 있는 것(편집기가 모르는 윗주 등)은 곁의 글자를 따라간다
    const lone = (j, to) => {
      if (!g.alone.has(j) || g.done.has(j)) return
      g.done.add(j)
      const v = g.o[j]
      if (v.k === '¶') return
      if (v.run) add(to, v.run.a, v.r ? out(v.r) : '', v.ch ?? v.e)
      else to.push(v.e)
    }
    const before = (j, to) => { let i = j; while (i > 0 && g.alone.has(i - 1) && g.o[i - 1].k !== '¶') i--; for (; i < j; i++) lone(i, to) }
    const behind = (j, to) => { for (let i = j + 1; g.alone.has(i) && g.o[i]?.k !== '¶'; i++) lone(i, to) }
    // 모양이 같은 글은 한 조각으로 잇는다
    const add = (to, a, look, x, dead) => {
      let r = to.at(-1)
      if (!r || !r.look || r.look[0] !== a || r.look[1] !== look) { r = make('w:r', a, look ? [look] : []); r.look = [a, look]; to.push(r) }
      if (typeof x !== 'string') return r.c.push(x)
      const n = dead ? 'w:delText' : 'w:t'
      const t = r.c.at(-1)
      if (t?.n === n && t.src === undefined) t.c[0] += x
      else r.c.push(make(n, ' xml:space="preserve"', [x]))
    }
    const looks = new Map()
    const lookOf = (i, run) => { // 글자 모양: 원본 것에, a 와 b 가 다른 것만 바꾼다
      const [x, br] = [g.a[i], kid(run, 'w:rPr')]
      const y = g.o[g.ao[i]]
      const k = [x.r ? canon(x.r, T.a) : '', br ? canon(br, T.b) : '', y?.r ? y.r.s : ''].join('\u0001')
      if (!looks.has(k)) { const r = y ? props(y.r, x.r, br, T) : br && bare(bring(br, T)); looks.set(k, r ? out(r) : '') }
      return looks.get(k)
    }
    let recent = -1 // 바로 앞에 나온, 원본에 짝이 있는 글자
    const run = (r, to) => {
      const own = kid(r, 'w:rPr')
      const mark = canon(own, T.b)
      const mates = []
      for (let j = r.from; j < r.to; j++) if (g.ba[j] >= 0) mates.push(j)
      // 새로 쓴 글자는 같은 조각의 글자를, 없으면 모양이 같은 앞 글자를 본뜬다
      const model = (j) => {
        if (mates.length) { let m = mates[0]; for (const v of mates) if (v < j) m = v; return g.ba[m] }
        const like = (i) => i >= 0 && g.ao[i] >= 0 && canon(g.a[i].r, T.a) === mark
        if (like(recent)) return recent
        if (home) for (let i = home.from; i < home.to; i++) if (like(i) && g.a[i].run) return i
        return -1
      }
      for (let j = r.from; j < r.to; j++) {
        const v = g.b[j]
        const i = g.ba[j]
        const at = i >= 0 ? g.ao[i] : -1
        const from = i >= 0 ? i : model(j)
        const look = from >= 0 && g.a[from].run ? lookOf(from, r) : own ? out(bare(bring(own, T)) || '') : ''
        const a = at >= 0 && g.o[at].run ? g.o[at].run.a : ''
        if (at >= 0) before(at, to)
        if (v.ch !== undefined) add(to, a, look, v.ch, v.path.some((e) => e.n === 'w:del' || e.n === 'w:moveFrom'))
        else if (at >= 0) add(to, a, look, thing(g.o[at].e, g.a[i].e, v.e, T))
        else if (i < 0) add(to, a, look, bring(v.e, T))
        if (i >= 0) recent = i
        if (at >= 0) behind(at, to)
      }
    }
    const wrap = (w, to) => {
      let [x, y] = [null, null]
      for (let j = w.from; j < w.to && !x; j++) if (g.ba[j] >= 0) {
        x = g.a[g.ba[j]].path.filter((e) => e.n === w.n).at(-1) || null
        const at = g.ao[g.ba[j]]
        y = (x && at >= 0 && g.o[at].path.filter((e) => e.n === w.n).at(-1)) || null
      }
      const c = []
      if (w.n === 'w:sdt') {
        const box = kid(w, 'w:sdtContent')
        go(box || make(''), c)
        const pr = (n) => { const q = kid(w, n); return y && x ? props(kid(y, n), kid(x, n), q, T) : q && bare(bring(q, T)) }
        const p1 = pr('w:sdtPr')
        to.push(make(w.n, y ? y.a : '', [p1 && y && x ? untie(p1, x, w, T) : p1, pr('w:sdtEndPr'), make('w:sdtContent', '', c)].filter(Boolean)))
        return
      }
      go(w, c)
      const top = y && x ? leaf(make(y.n, y.a), make(x.n, x.a), make(w.n, w.a), T) : bring(make(w.n, w.a), T)
      to.push(make(w.n, top.a, c))
    }
    const go = (e, to) => {
      for (const x of e.c) {
        if (!x.n || x.n === 'w:pPr' || x.n === 'w:proofErr') continue
        if (x.n === 'w:r') { run(x, to); continue }
        if (WRAPS.has(x.n)) { wrap(x, to); continue }
        const j = g.at.get(x)
        const i = g.ba[j]
        const at = i >= 0 ? g.ao[i] : -1
        if (at >= 0) { before(at, to); to.push(thing(g.o[at].e, g.a[i].e, x, T)); behind(at, to) } else if (i < 0) to.push(bring(x, T))
      }
    }
    // 문단 맨 앞, 원본에만 있는 것
    go(p, res)
    return res
  }
  const thing = (o, a, b, T) => {
    if (eq(a, b, T)) return o
    if (/^(w:drawing|w:pict|w:object|mc:AlternateContent)$/.test(b.n)) return deep(o, a, b, T)
    return o.n === b.n ? leaf(o, a, b, T) : bring(b, T)
  }

  // ── 주석 ──
  const noteIds = { footnote: new Map(), endnote: new Map() }
  const noteTo = (kind, v) => noteIds[kind].get(v) ?? stop('주석')
  const plain = (m) => [...m.values()].filter((e) => !get(e, 'w:type') || get(e, 'w:type') === 'normal')
  function notes(kind) {
    const [on, an, bn] = [O, A, B].map((P) => plain(P.notes[kind]))
    if (on.length !== an.length) stop('주석 짝')
    const part = (P) => P.part(NOTES[kind])
    const T = { a: part(A), b: part(B) }
    if (!T.b) return
    const to = follow(an, bn, T)
    let next = Math.max(0, ...[...O.notes[kind].keys()].map(Number))
    bn.forEach((e, j) => noteIds[kind].set(get(e, 'w:id'), to[j] >= 0 && !([...to].indexOf(to[j]) < j) ? get(on[to[j]], 'w:id') : String(++next)))
    const change = bn.some((e, j) => to[j] < 0 || !eq(an[to[j]], e, T)) || an.some((e, i) => !to.includes(i))
    if (!change) return
    const fresh2 = !O.one(NOTES[kind])
    T.o = ensure(NOTES[kind])
    const now = new Map()
    bn.forEach((e, j) => {
      const id = noteIds[kind].get(get(e, 'w:id'))
      const o = to[j] >= 0 && on[to[j]]
      if (o && get(o, 'w:id') === id) now.set(id, eq(an[to[j]], e, T) ? o : make(o.n, o.a, list(o.c, an[to[j]].c, e.c, T)))
      else now.set(id, make(e.n, ` w:id="${id}"`, e.c.map((x) => bring(x, T))))
    })
    const c = fresh2 ? [...B.notes[kind].values()].filter((e) => !plain(B.notes[kind]).includes(e)).map((e) => bring(e, T)) : []
    for (const e of T.o.root.c) {
      if (!on.includes(e)) c.push(e)
      else if (now.has(get(e, 'w:id'))) { c.push(now.get(get(e, 'w:id'))); now.delete(get(e, 'w:id')) }
    }
    T.o.root = make(T.o.root.n, T.o.root.a, [...c, ...now.values()])
    dirty = true
  }

  // ── 메모 ──
  const memoIds = new Map()
  const memoTo = (v) => memoIds.get(v) ?? stop('메모')
  function memos() {
    const [oc, ac, bc] = [O, A, B].map((P) => [...P.comments.values()])
    if (!bc.length && !ac.length) return
    const T = { a: A.part('comments'), b: B.part('comments') }
    const who = (e) => `${get(e, 'w:author')}|${get(e, 'w:date')}`
    const key = (e) => who(e) + words(e)
    const ao = fill(pair(oc.map(key), ac.map(key)), oc.length, (i) => who(oc[i]), (i) => who(ac[i]))
    if (ao.some((v) => v < 0)) stop('메모 짝')
    const to = fill(pair(ac.map(key), bc.map(key)), ac.length, (i) => who(ac[i]), (i) => who(bc[i]))
    let next = Math.max(-1, ...[...O.comments.keys()].map(Number))
    bc.forEach((e, j) => memoIds.set(get(e, 'w:id'), to[j] >= 0 ? get(oc[ao[to[j]]], 'w:id') : String(++next)))
    const state = (P, e) => { const x = extra(P).get(tail(e)); return x ? [/^(1|true|on)$/.test(get(x, 'w15:done')), get(x, 'w15:paraIdParent')?.toUpperCase() || ''] : [false, ''] }
    const change = bc.some((e, j) => to[j] < 0 || !eq(ac[to[j]], e, T) || state(A, ac[to[j]])[0] !== state(B, e)[0]) || ac.some((e, i) => !to.includes(i))
    if (!change) return
    T.o = ensure('comments')
    const now = new Map() // 원본의 번호 → { e, old: 원본 것, j }
    const byTail = new Map(bc.map((e, j) => [tail(e), j]))
    const spare = () => { let v; do v = Math.floor(Math.random() * 0x7FFFFFFE + 1).toString(16).toUpperCase().padStart(8, '0'); while (ids.para.has(v)); ids.para.add(v); return v }
    bc.forEach((e, j) => {
      const id = memoIds.get(get(e, 'w:id'))
      const old = to[j] >= 0 ? oc[ao[to[j]]] : null
      let c
      if (old) c = eq(ac[to[j]], e, T) ? old : make(old.n, old.a, list(old.c, ac[to[j]].c, e.c, T))
      else {
        const m = new Map(attrs(e))
        m.set('w:id', id)
        m.delete('oouserid')
        c = make(e.n, m, e.c.map((x) => { const p = bring(x, T); return p.n === 'w:p' ? make(p.n, ` w14:paraId="${spare()}"`, p.c) : p }))
      }
      now.set(id, { e: c, old, j })
    })
    const c = []
    const left = []
    for (const e of T.o.root.c) {
      const x = oc.includes(e) ? now.get(get(e, 'w:id')) : { e }
      if (x) c.push(x.e)
      else left.push(tail(e))
    }
    for (const x of now.values()) if (!x.old) c.push(x.e)
    T.o.root = make(T.o.root.n, T.o.root.a, c)
    dirty = true
    // 답글·해결 표시와 메모에 딸린 다른 부품
    const was = extra(O)
    const need = [...now.values()].some((x) => { const [d, p] = state(B, bc[x.j]); return !x.old && (d || p) })
    if (O.one('commentsExtended') || need || [...now.values()].some((x) => state(B, bc[x.j])[0])) {
      const s = ensure2('commentsExtended', 'w15:commentsEx')
      const rows = []
      for (const x of now.values()) {
        const [d, p] = state(B, bc[x.j])
        const mine = tail(x.e)
        const old = x.old && was.get(tail(x.old))
        if (old && state(O, x.old)[0] === d) { rows.push(old); continue }
        if (!mine) continue
        const up = p && byTail.has(p) ? tail(now.get(memoIds.get(get(bc[byTail.get(p)], 'w:id'))).e) : old ? get(old, 'w15:paraIdParent') : ''
        rows.push(make('w15:commentEx', ` w15:paraId="${mine}"${up ? ` w15:paraIdParent="${up}"` : ''} w15:done="${d ? 1 : 0}"`))
      }
      s.root = make(s.root.n, s.root.a, rows)
    }
    const dead = new Set()
    for (const [kind, k] of [['commentsIds', 'w16cid:paraId'], ['commentsExtensible', 'w16cex:durableId']]) {
      const path = O.one(kind)
      if (!path || !left.length) continue
      const s = story(path)
      s.root = make(s.root.n, s.root.a, s.root.c.filter((e) => {
        const gone = e.n && (k.endsWith('paraId') ? left.includes(get(e, k)?.toUpperCase()) : dead.has(get(e, k)))
        if (gone && k.endsWith('paraId')) dead.add(get(e, 'w16cid:durableId'))
        return !gone
      }))
    }
  }
  const ensure2 = (kind, top) => {
    const has = O.one(kind)
    if (has) return story(has)
    const path = O.main.replace(/[^/]*$/, kind + '.xml')
    const s = birth(path, B.one(kind), make(top, B.one(kind) ? B.story(B.one(kind)).root.a : ' xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml')
    addRel(story(O.main).rels, { type: 'http://schemas.microsoft.com/office/2011/relationships/commentsExtended', out: false, to: path })
    return s
  }

  // ── 스타일·설정·테마 ──
  function sheets() {
    const [a, b] = [A.part('styles'), B.part('styles')]
    if (!a || !b || !O.one('styles')) return
    const T = { a, b }
    const swap = new Map()
    for (const [n, id] of B.byName) {
      if (!A.byName.has(n)) { styleTo(id); continue }
      const [x, y] = [A.styles.get(A.byName.get(n)), B.styles.get(id)]
      if (eq(x, y, T) || !O.byName.has(n)) continue
      const o = O.styles.get(O.byName.get(n))
      T.o = story(O.one('styles'))
      swap.set(o, props(o, x, y, T) || make(o.n, o.a))
    }
    for (const [n, id] of A.byName) if (!B.byName.has(n) && O.byName.has(n)) swap.set(O.styles.get(O.byName.get(n)), null, id)
    const [dx, dy] = [a, b].map((s) => kid(s.root, 'w:docDefaults'))
    const s = story(O.one('styles'))
    T.o = s
    if (!eq(dx, dy, T)) { const o = kid(s.root, 'w:docDefaults'); if (!o) stop('기본 모양'); swap.set(o, props(o, dx, dy, T)) }
    if (!swap.size) return
    s.root = make(s.root.n, s.root.a, s.root.c.flatMap((e) => (swap.has(e) ? (swap.get(e) ? [swap.get(e)] : []) : [e])))
    dirty = true
  }
  function setup() {
    const [a, b] = [A.part('settings'), B.part('settings')]
    if (a && b && canon(a.root, a) !== canon(b.root, b)) {
      if (!O.one('settings')) stop('설정')
      const s = story(O.one('settings'))
      s.root = props(s.root, a.root, b.root, { o: s, a, b })
      dirty = true
    }
    const t = [O, A, B].map((P) => P.one('theme'))
    if (t[1] && t[2] && !same(A.z[t[1]], B.z[t[2]])) { if (!t[0]) stop('테마'); z[t[0]] = B.z[t[2]]; dirty = true }
    for (const n of new Set([...Object.keys(A.z), ...Object.keys(B.z)])) if (/^(customXml|word\/(vbaProject|activeX))/.test(n) && !same(A.z[n], B.z[n])) stop(n)
  }

  const T = { o: story(O.main), a: A.body, b: B.body }
  sheets()
  notes('footnote')
  notes('endnote')
  memos()
  const [ob, ab, bb] = [T.o, T.a, T.b].map((s) => kid(s.root, 'w:body'))
  if (!eq(ab, bb, T)) {
    const body = (e) => e.c.filter((x) => x.n !== 'w:sectPr')
    const end = props(...[ob, ab, bb].map((e) => kid(e, 'w:sectPr')), T)
    const now = make('w:body', ob.a, [...list(body(ob), body(ab), body(bb), T), ...(end ? [end] : [])])
    T.o.root = make(T.o.root.n, T.o.root.a, T.o.root.c.map((e) => (e === ob ? now : e)))
    dirty = true
  }
  setup()
  if (!dirty) return null

  // ── 마무리 ──
  // 글에 쓰인 이름표(앞붙임)가 모두 풀이되어 있는지 보고, 없으면 b 의 풀이를 단다
  const space = new Map()
  const loose = new Set()
  for (const t of [B.main, ...[...B.body.rels.values()].filter((r) => B.z[r.to] && r.to.endsWith('.xml')).map((r) => r.to)].map((p) => B.text(p))) {
    for (const m of t.matchAll(/\sxmlns:(\w+)="([^"]*)"/g)) if (!space.has(m[1])) space.set(m[1], m[2])
    for (const p of t.match(/mc:Ignorable="([^"]*)"/)?.[1].split(/\s+/) || []) loose.add(p)
  }
  function finish(s) {
    const root = parse(out(s.root))
    const lack = new Set()
    const look = (e, has) => {
      const own = [...attrs(e).keys()].filter((k) => k.startsWith('xmlns:')).map((k) => k.slice(6))
      const now = own.length ? new Set([...has, ...own]) : has
      for (const n of [e.n, ...attrs(e).keys()]) { const p = n.split(':'); if (p.length > 1 && p[0] !== 'xml' && p[0] !== 'xmlns' && !now.has(p[0])) lack.add(p[0]) }
      for (const x of e.c) if (x.n) look(x, now)
    }
    look(root, new Set())
    const m = new Map(attrs(root))
    for (const p of lack) {
      if (!space.has(p)) stop('이름표 ' + p)
      m.set('xmlns:' + p, space.get(p))
      if (loose.has(p)) {
        if (!m.has('xmlns:mc')) m.set('xmlns:mc', 'http://schemas.openxmlformats.org/markup-compatibility/2006')
        m.set('mc:Ignorable', `${m.get('mc:Ignorable') || ''} ${p}`.trim())
      }
    }
    return lack.size ? make(root.n, m, root.c) : root
  }
  const marksAll = { 'w:bookmarkStart': new Set(), 'w:bookmarkEnd': new Set() }
  const whole = [...touched.values()].filter((s) => s.root.src === undefined || !O.z[s.path])
  for (const s of whole) s.root = finish(s)
  for (const s of touched.values()) walk(s.root, (e) => marksAll[e.n]?.add(get(e, 'w:id')))
  for (const s of whole) {
    // 시작이나 끝만 남은 책갈피는 뺀다
    let t = out(s.root).replace(/<w:bookmark(Start|End)\b[^>]*?\/>/g, (m, k) => { const id = m.match(/w:id="([^"]*)"/)?.[1]; return marksAll[k === 'Start' ? 'w:bookmarkEnd' : 'w:bookmarkStart'].has(id) || O_TEXT.some((x) => x.includes(m) && !oPaired(id)) ? m : '' })
    const twice = new Set()
    t = t.replace(/ w14:paraId="([^"]*)"/g, (m, v) => { if (twice.has(v)) return ''; twice.add(v); return m })
    z[s.path] = strToU8((O.text(s.path).match(/^<\?xml[^>]*\?>\s*/)?.[0] || HEAD) + t)
    for (const id of s.had) if (!linked(parse(t)).has(id)) s.rels.delete(id)
  }
  for (const s of touched.values()) {
    const was = O.z[relsOf(s.path)]
    if (!s.rels.size && !was) continue
    const old = O.rels(s.path)
    if (was && old.size === s.rels.size && [...old.keys()].every((k) => s.rels.has(k))) continue
    z[relsOf(s.path)] = strToU8(relText(s.path, s.rels))
  }
  // 이제 아무도 가리키지 않는 부품(지운 그림 등)은 뺀다
  const reach = (zz) => {
    const seen = new Set()
    const go = (path) => {
      const t = zz[path ? relsOf(path) : '_rels/.rels']
      if (!t) return
      for (const e of kids(parse(strFromU8(t).replace(/^\uFEFF/, '')), 'Relationship')) {
        if (get(e, 'TargetMode') === 'External') continue
        const to = full(path, decodeURI(get(e, 'Target')))
        if (!seen.has(to)) { seen.add(to); go(to) }
      }
    }
    go('')
    return seen
  }
  const [then, now] = [reach(O.z), reach(z)]
  for (const p of then) if (!now.has(p) && z[p]) {
    delete z[p]
    delete z[relsOf(p)]
    const e = kids(types, 'Override').find((x) => get(x, 'PartName') === '/' + p)
    if (e) { delete types.src; drop(types.c, e) }
  }
  if (types.src === undefined) z['[Content_Types].xml'] = strToU8(HEAD + out(types))
  return zipSync(z, { mtime: new Date(1980, 0, 1) }) // 내용이 같으면 파일도 같게

  function oPaired(id) { return O_TEXT.some((t) => t.includes(`<w:bookmarkStart w:id="${id}"`)) && O_TEXT.some((t) => t.includes(`<w:bookmarkEnd w:id="${id}"`)) }
}

const relText = (path, rels) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[...rels].map(([id, r]) => `<Relationship Id="${id}" Type="${r.type}" Target="${r.out ? r.target : r.target && full(path, decodeURI(r.target)) === r.to ? r.target : way(path, r.to)}"${r.out ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`

export function settle(o, a, b) {
  if (same(a, b)) return { kind: 'none' }
  try {
    const bytes = put(...[o, a, b].map(side))
    return bytes ? { kind: 'part', bytes } : { kind: 'none' }
  } catch (e) {
    return { kind: 'whole', bytes: b, why: e instanceof Whole ? e.message : 'x ' + e.message }
  }
}

// 편집기가 만든 두 파일이 같은 문서인가. 다르면 다른 곳의 글을 돌려준다
export function differ(x, y) {
  const [p, q] = [x, y].map((v) => meansOf(side(v)))
  for (let i = 0; i < Math.max(p.length, q.length); i++) {
    if (p[i] === q[i]) continue
    const [s, t] = [p[i] || '', q[i] || '']
    let n = 0
    while (n < s.length && s[n] === t[n]) n++
    return `${i}: …${s.slice(Math.max(0, n - 60), n + 160)} ≠ …${t.slice(Math.max(0, n - 60), n + 160)}`
  }
  return ''
}
