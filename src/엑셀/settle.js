// 고친 엑셀을 어떻게 저장할지 정한다
// o = 고치기 전 원본, a = 그것을 그대로 다시 저장한 것, b = 고친 뒤 저장한 것 (a, b 는 GridCraft 가 만든다)
// a 와 b 의 차이가 곧 사용자가 고친 것이다. 칸의 글·수식·서식, 줄 높이, 열 너비, 합친 칸만 고쳤으면 그것만 원본에 넣는다
// 결과 { kind: 'none' } 안 고침 | { kind: 'part', bytes } 원본에 넣음 | { kind: 'whole', bytes, why, cut: 매크로와 끊긴 시트 수 } 통째로 저장
import { strFromU8, strToU8, zipSync } from 'fflate'
import { facts, lost, same } from './loss.js'
import { looks } from './look.js'
import { attr, colOf, cut, esc, inner, nameOf, open, plain, rowsOf, tree } from './parts.js'

class Whole extends Error {}
const whole = (why) => { throw new Whole(why) }
const equal = (x, y) => x?.length === y?.length && x.every((v, i) => v === y[i])
const set = (a, n, v) => { const x = a.replace(new RegExp(`(^|\\s)${n}="[^"]*"`), ''); return v === undefined || v === null ? x : `${x} ${n}="${v}"` }

const sis = (b) => [...b.get(b.sst).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => (m[1] || '').replace(/<rPh\b[\s\S]*?<\/rPh>|<phoneticPr\b[^>]*?(?:\/>|>\s*<\/phoneticPr>)/g, ''))
const noViews = (s) => s.replace(/<dimension\b[^>]*\/>/, '').replace(/<selection\b[^>]*?(?:\/>|>\s*<\/selection>)/g, '').replace(/ (?:tabSelected|topLeftCell|activePane|workbookViewId|view|zoom\w+)="[^"]*"/g, '').replace(/(<sheetView\b[^>]*)>\s*<\/sheetView>/, '$1/>')
const VIEW = /<sheetView\b([^>]*?)(\/?)>/
const COLS = /<cols>[\s\S]*?<\/cols>/
const MERGES = /<mergeCells\b[^>]*>[\s\S]*?<\/mergeCells>/
const noCache = (s) => s.replace(/<c:(num|str|multiLvlStr)Cache>[\s\S]*?<\/c:\1Cache>/g, '')
const noLook = (s) => s.replace(/<numFmts\b[\s\S]*?<\/numFmts>/, '').replace(/<fonts\b[\s\S]*<\/cellXfs>/, '')
const noTab = (s) => s.replace(/ (?:activeTab|firstSheet)="[^"]*"/g, '')
// <mergeCells> 가 올 자리: 이것들 가운데 맨 먼저 나오는 것 앞
const AFTER = /<(?:phoneticPr|conditionalFormatting|dataValidations|hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<mc:AlternateContent\b|<\/worksheet>/

// 칸 하나의 내용. 글은 번호가 아니라 글 자체로
function hold(c, words) {
  if (!c) return { t: '', v: '', f: null }
  const t = attr(c.a, 't') || ''
  const f = inner(c.in, 'f')
  const v = inner(c.in, 'v')?.[2] ?? ''
  return { t: t === 'n' ? '' : t, v: t === 's' ? words[+v] ?? '' : t === 'inlineStr' ? c.in.match(/<is\b[^>]*>([\s\S]*)<\/is>/)?.[1] || '' : v, f: f ? f[2] || '' : null, fa: f?.[1] || '' }
}

// 원본의 서식 표에 없는 서식을 b 의 것으로 더한다
function dresser(O, B) {
  let xml = O.get(O.styles)
  const src = B.get(B.styles)
  const [ol, bl] = [looks(tree(xml)), looks(tree(src))]
  const have = new Map()
  ol.xfs.forEach((x, i) => { const k = ol.key(i); if (!have.has(k) && !x.a.quotePrefix) have.set(k, i) })
  const list = (tag, one) => [...(src.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '').matchAll(new RegExp(`<${one}\\b(?:[^>]*?/>|[^>]*>[\\s\\S]*?</${one}>)`, 'g'))].map((m) => m[0])
  const from = { fonts: list('fonts', 'font'), fills: list('fills', 'fill'), borders: list('borders', 'border') }
  const add = (tag, item) => {
    const m = xml.match(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`))
    if (!m || !item) whole('서식 표')
    const n = tree(m[0]).c.length
    xml = xml.replace(m[0], () => `<${tag}${set(m[1], 'count', n + 1)}>${m[2]}${item}</${tag}>`)
    return n
  }
  const format = (id) => {
    const code = bl.parts && B.codes.get(id)
    if (code === undefined) return id
    const mine = [...O.codes].find(([, c]) => c === code)?.[0]
    if (mine) return mine
    const next = String(Math.max(175, ...[...O.codes.keys()].map(Number)) + 1)
    O.codes.set(next, code)
    if (!/<numFmts\b/.test(xml)) xml = xml.replace(/<fonts\b/, '<numFmts count="0"></numFmts><fonts')
    add('numFmts', `<numFmt numFmtId="${next}" formatCode="${esc(code)}"/>`)
    return next
  }
  return {
    ol, bl,
    // b 의 서식 번호 → 원본의 서식 번호. was = 그 칸이 원래 쓰던 번호
    pick(s, was) {
      const k = bl.key(s)
      if (have.has(k)) return have.get(k)
      const x = bl.xfs[+s || 0]
      const base = ol.xfs[+was || 0]
      const al = src.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)[1].match(/<xf\b(?:[^>]*?\/>|[^>]*>[\s\S]*?<\/xf>)/g)[+s || 0].match(/<alignment\b[^>]*\/>/)?.[0] || ''
      const pr = x.c.find((e) => e.n === 'protection')
      const num = format(x.a.numFmtId || '0')
      const id = add('cellXfs', `<xf numFmtId="${num}" fontId="${add('fonts', from.fonts[+x.a.fontId || 0])}" fillId="${add('fills', from.fills[+x.a.fillId || 0])}" borderId="${add('borders', from.borders[+x.a.borderId || 0])}" xfId="${base?.a.xfId || 0}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${pr ? ' applyProtection="1"' : ''}>${al}${pr ? `<protection locked="${pr.a.locked ?? 1}" hidden="${pr.a.hidden ?? 0}"/>` : ''}</xf>`)
      have.set(k, id)
      return id
    },
    out: () => xml,
  }
}

// 줄이나 열이 밀렸나: 있던 줄(열)이 제자리에는 없고 다른 자리에 있다. 수식 칸은 답이 바뀌므로 자리만 본다
function moved(ar, br, aw, bw) {
  const marks = (rows, words, side) => {
    const m = new Map()
    for (const [r, x] of rows) for (const c of x.cells) {
      const h = hold(c, words)
      const [at, on] = side ? [c.col, r] : [r, c.col]
      if (h.f === null && h.v !== '') m.set(at, `${m.get(at) || ''}|${side ? '' : on}:${h.t === 'inlineStr' ? 's' : h.t}${h.v}`)
    }
    return m
  }
  return [false, true].some((side) => {
    const [x, y] = [marks(ar, aw, side), marks(br, bw, side)]
    const now = new Set([...y].filter(([k, v]) => x.get(k) !== v).map(([, v]) => v))
    return [...x].some(([k, v]) => y.get(k) !== v && now.has(v))
  })
}

function put(O, A, B, risk) {
  const names = [...new Set([...Object.keys(A.z), ...Object.keys(B.z)])]
  const pages = new Set(A.sheets.map((s) => s.path))
  for (const n of names) {
    if (n.startsWith('docProps/') || n === A.sst || n === B.sst || pages.has(n)) continue
    if (n === B.sst || (/_rels\/workbook|\[Content_Types\]/.test(n) && !A.sst !== !B.sst)) continue // 글이 처음 생김
    if (!A.z[n] || !B.z[n]) whole(n)
    if (equal(A.z[n], B.z[n])) continue
    const wash = n === A.styles ? noLook : n === A.book ? noTab : /\/charts\/chart[^/]*\.xml$/.test(n) ? noCache : null
    if (!wash || wash(A.get(n)) !== wash(B.get(n))) whole(n)
  }
  const order = (b) => b.sheets.map((s) => s.name).join('/')
  if (order(O) !== order(A) || order(A) !== order(B)) whole('시트')
  for (const b of [O, B]) b.codes = new Map([...b.get(b.styles).matchAll(/<numFmt\b[^>]*>/g)].map((m) => [attr(m[0], 'numFmtId'), plain(attr(m[0], 'formatCode') || '')]))
  const aw = sis(A)
  const bw = sis(B)
  const reworded = !equal(aw, bw) // 글은 번호로 적히므로 번호가 같아도 글이 바뀌었을 수 있다
  const dress = dresser(O, B)
  const al = looks(tree(A.get(A.styles)))
  const { bl } = dress

  const ow = sis(O)
  const fresh = []
  const word = (body) => {
    let i = ow.indexOf(body)
    if (i < 0) { i = ow.push(body) - 1; fresh.push(body) }
    return i
  }
  let math = false // 수식이 생기거나 없어짐
  let did = 0
  const done = {}
  for (const [i, s] of O.sheets.entries()) {
    const [ax, bx] = [A.get(A.sheets[i].path), B.get(B.sheets[i].path)]
    if (ax === bx && !reworded) continue
    const ox = O.get(s.path)
    const [q, a, b] = [cut(ox), cut(ax), cut(bx)]
    if (!q || !a || !b || !/<worksheet\b/.test(ox)) whole('시트 모양')
    if (noViews(a.head.replace(COLS, '')) !== noViews(b.head.replace(COLS, '')) || a.tail.replace(MERGES, '') !== b.tail.replace(MERGES, '')) whole('시트 설정')
    // 배율과 보기 방식은 고친 것으로 치지 않고, 저장할 때 함께 적기만 한다
    for (const n of ['view', 'zoomScale', 'zoomScaleNormal']) {
      const [v, w] = [a, b].map((x) => attr(x.head.match(VIEW)?.[1] || '', n))
      if (v === w) continue
      if (!VIEW.test(q.head)) q.head = q.head.replace(/(?=<sheetFormatPr\b|<cols>)|$/, '<sheetViews><sheetView workbookViewId="0"/></sheetViews>')
      q.head = q.head.replace(VIEW, (m, x, e) => `<sheetView${set(x, n, w)}${e}>`)
    }
    const cols = [a, b].map((x) => x.head.match(COLS)?.[0] || '')
    const looked = (x, l) => x.replace(/ style="(\d+)"/g, (m, k) => ` style="${l.key(k)}"`)
    if (looked(cols[0], al) !== looked(cols[1], bl)) {
      const now = cols[1].replace(/ style="(\d+)"/g, (m, k) => ` style="${dress.pick(k)}"`)
      q.head = COLS.test(q.head) ? q.head.replace(COLS, () => now) : q.head + now
      did++
    }
    const joins = [a, b].map((x) => x.tail.match(MERGES)?.[0] || '')
    if (joins[0] !== joins[1]) {
      q.tail = q.tail.replace(MERGES, '')
      const at = q.tail.search(AFTER)
      q.tail = q.tail.slice(0, at) + joins[1] + q.tail.slice(at)
      did++
    }
    if (a.data !== b.data || reworded) {
      const [ar, br] = [a, b].map((x) => new Map([...rowsOf(x.data)].map((r) => [r.r, r])))
      if (moved(ar, br, aw, bw) && risk()) whole('밀린 줄') // 프로그램이 모르는 것은 옛 자리에 남는다
      const change = new Map() // 줄 → { a(줄 속성 바꿀 것), c: Map(열 → 새 칸) }
      const at = (r) => change.get(r) || change.set(r, { a: {}, c: new Map() }).get(r)
      const edits = []
      for (const r of new Set([...ar.keys(), ...br.keys()])) {
        const [x, y] = [ar.get(r), br.get(r)]
        if (x?.raw === y?.raw && !reworded) continue
        for (const n of ['ht', 'customHeight', 'hidden', 'outlineLevel', 'collapsed', 'thickBot', 'thickTop']) {
          const v = y && attr(y.a, n)
          if ((x && attr(x.a, n)) !== v) at(r).a[n] = v ?? null
        }
        const [xs, ys] = [x && attr(x.a, 's'), y && attr(y.a, 's')]
        if ((xs === undefined ? '' : al.key(xs)) !== (ys === undefined ? '' : bl.key(ys))) Object.assign(at(r).a, ys === undefined ? { s: null, customFormat: null } : { s: dress.pick(ys), customFormat: 1 })
        const [xc, yc] = [x, y].map((w) => new Map((w?.cells || []).map((c) => [c.col, c])))
        for (const c of new Set([...xc.keys(), ...yc.keys()])) {
          const [p, n] = [xc.get(c), yc.get(c)]
          const [h, k] = [hold(p, aw), hold(n, bw)]
          const text = h.t !== k.t || h.v !== k.v || h.f !== k.f || h.fa !== k.fa
          const style = al.key(p && attr(p.a, 's')) !== bl.key(n && attr(n.a, 's')) || !p !== !n
          if (text || style) edits.push({ r, c, n, k, text, style, f: h.f !== k.f || h.fa !== k.fa })
        }
      }
      if (edits.length || change.size) {
        const rows = [...rowsOf(q.data)]
        const mine = new Map(rows.map((r) => [r.r, r]))
        const cellAt = (r, c) => mine.get(r)?.cells.find((x) => x.col === c)
        const split = new Set() // 한꺼번에 적힌 수식 가운데 풀어 적을 묶음
        for (const e of edits) {
          e.o = cellAt(e.r, e.c)
          const f = e.o && inner(e.o.in, 'f')
          const kind = f && attr(f[1], 't')
          if (e.f && (kind === 'array' || kind === 'dataTable')) whole('배열 수식')
          if (e.f && kind === 'shared' && attr(f[1], 'ref')) split.add(attr(f[1], 'si'))
          if (e.text && (/\bt="|\bref="/.test(e.k.fa) && e.f || (e.n && attr(e.n.a, 'cm')) || (e.o && (attr(e.o.a, 'cm') || attr(e.o.a, 'vm'))))) whole('배열 수식')
          math ||= e.f
        }
        const known = new Set(edits.map((e) => e.r + '/' + e.c))
        if (split.size) for (const r of rows) for (const c of r.cells) {
          const f = inner(c.in, 'f')
          if (f && attr(f[1], 't') === 'shared' && split.has(attr(f[1], 'si')) && !known.has(r.r + '/' + c.col)) {
            const y = br.get(r.r)?.cells.find((w) => w.col === c.col)
            const g = y && inner(y.in, 'f')
            if (!g?.[2] || attr(g[1], 't')) whole('이어진 수식')
            at(r.r).c.set(c.col, c.raw.replace(/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/, () => `<f>${g[2]}</f>`))
          }
        }
        // 묶음의 첫 칸이 바뀌면, 그 묶음에서 수식은 그대로인 칸도 수식을 풀어 적는다
        const FX = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/
        const formula = (e) => {
          const f = inner(e.o.in, 'f')
          if (!f || !split.has(attr(f[1], 'si')) || attr(f[1], 't') !== 'shared') return e.o.in.match(FX)?.[0] || `<f>${e.k.f}</f>`
          if (!e.k.f || attr(e.k.fa, 't')) whole('이어진 수식')
          return `<f>${e.k.f}</f>`
        }
        for (const e of edits) {
          let sa = e.o ? e.o.a : ` r="${nameOf(e.c)}${e.r}"`
          if (!e.n) { at(e.r).c.set(e.c, ''); continue }
          if (e.style) sa = set(sa, 's', dress.pick(attr(e.n.a, 's'), e.o && attr(e.o.a, 's')) || null)
          let body = e.o && e.k.f !== null && !e.f ? e.o.in.replace(FX, () => formula(e)) : e.o?.in || ''
          if (e.text) {
            const { t, v } = e.k
            const f = e.k.f === null ? '' : !e.f && e.o ? formula(e) : `<f>${e.k.f}</f>`
            if (t === 's' || t === 'inlineStr') {
              sa = set(sa, 't', O.sst ? 's' : 'inlineStr')
              body = O.sst ? `<v>${word(v)}</v>` : `<is>${v}</is>`
            } else {
              sa = set(sa, 't', t || null)
              body = f + (v === '' ? '' : `<v>${v}</v>`)
            }
          }
          at(e.r).c.set(e.c, body ? `<c${sa}>${body}</c>` : `<c${sa}/>`)
        }
        let out = ''
        const redo = (r, to) => {
          const cs = r ? r.cells : []
          if (r && (cs.some((c) => !c.own) || !r.own || r.raw.replace(/^<row\b[^>]*>/, '').replace(/<\/row>$/, '').replace(/<c\b(?:[^>]*?\/>|[^>]*>[\s\S]*?<\/c>)/g, '').trim())) whole('줄 모양')
          let ra = r ? set(r.a, 'spans', null) : ` r="${to.r}"`
          for (const [n, v] of Object.entries(to.a)) ra = set(ra, n, v)
          const all = new Map(cs.map((c) => [c.col, c.raw]))
          for (const [c, x] of to.c) all.set(c, x)
          return `<row${ra}>${[...all].sort((x, y) => x[0] - y[0]).map((x) => x[1]).join('')}</row>`
        }
        const left = [...change].map(([r, v]) => ({ r, ...v })).sort((x, y) => x.r - y.r)
        let k = 0
        for (const r of rows) {
          while (k < left.length && left[k].r < r.r) out += redo(null, left[k++])
          out += k < left.length && left[k].r === r.r ? redo(r, left[k++]) : r.raw
        }
        while (k < left.length) out += redo(null, left[k++])
        q.data = out
        did += change.size
        // 쓰는 범위
        const box = q.head.match(/<dimension\b[^>]*ref="([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?"[^>]*\/>/)
        if (box) {
          const [c1, r1] = [colOf(box[1]), +box[2]]
          const [c2, r2] = box[3] ? [colOf(box[3]), +box[4]] : [c1, r1]
          const cs = edits.map((e) => e.c)
          const rs = edits.map((e) => e.r)
          const low = (x, l) => l.reduce((m, v) => Math.min(m, v), x)
          const high = (x, l) => l.reduce((m, v) => Math.max(m, v), x)
          q.head = q.head.replace(box[0], () => `<dimension ref="${nameOf(low(c1, cs))}${low(r1, rs)}:${nameOf(high(c2, cs))}${high(r2, rs)}"/>`)
        }
      }
    }
    done[s.path] = strToU8(`${q.head}<sheetData>${q.data}</sheetData>${q.tail}`)
  }
  if (!did) return null
  const z = { ...O.z, ...done }
  z[O.styles] = strToU8(dress.out())
  if (fresh.length) {
    const s = O.get(O.sst)
    const add = fresh.map((x) => `<si>${x}</si>`).join('')
    const m = s.match(/<sst\b([^>]*?)(\/?)>/)
    if (!m) whole('글 표')
    const head = `<sst${set(set(m[1], 'uniqueCount', null), 'count', null)}>`
    z[O.sst] = strToU8(m[2] ? s.replace(m[0], () => `${head}${add}</sst>`) : s.replace(m[0], () => head).replace(/<\/sst>\s*$/, () => `${add}</sst>`))
  }
  if (mathy(B)) z[O.book] = strToU8(recalc(O.get(O.book)))
  if (math) {
    const c = Object.entries(O.links).find(([, r]) => r.type === 'calcChain')
    if (c) {
      delete z[c[1].to]
      const i = O.book.lastIndexOf('/') + 1
      const rel = `${O.book.slice(0, i)}_rels/${O.book.slice(i)}.rels`
      z[rel] = strToU8(O.get(rel).replace(/<Relationship\b[^>]*calcChain[^>]*?(?:\/>|>\s*<\/Relationship>)/, ''))
      z['[Content_Types].xml'] = strToU8(O.get('[Content_Types].xml').replace(/<Override\b[^>]*calcChain[^>]*?(?:\/>|>\s*<\/Override>)/, ''))
    }
  }
  return zipSync(z, { mtime: new Date(1980, 0, 1) }) // 내용이 같으면 파일도 같게
}

// 수식이 있으면 엑셀이 열 때 다시 계산하게 한다. GridCraft 가 모르는 함수도 엑셀에서는 제 답이 나온다
const mathy = (B) => B.sheets.some((s) => /<f\b/.test(B.get(s.path)))
const recalc = (w) => (/<calcPr\b/.test(w) ? w.replace(/<calcPr\b([^>]*?)(\/?)>/, (m, x, e) => `<calcPr${set(x, 'fullCalcOnLoad', 1)}${e}>`)
  : w.replace(/(<\/definedNames>|<definedNames\/>)|(<\/externalReferences>)(?![\s\S]*<\/definedNames>)|(<\/sheets>)(?![\s\S]*<\/(?:definedNames|externalReferences|functionGroups)>)/, (m) => m + '<calcPr calcId="191029" fullCalcOnLoad="1"/>'))

// 통째로 저장할 것(GridCraft 가 만든 파일)을 마무리한다: 열 때 다시 계산, 매크로 이름표
// 매크로는 시트마다 단 이름표(codeName)로 시트와 이어진다. GridCraft 는 통째로 저장할 때 이름표를 빼므로 원본의 것을 다시 단다
// cut = 이어 주지 못한 시트 수(지웠거나, 이름과 자리를 함께 바꿔 어느 시트인지 모르는 것)
const CODE = /(<(?:\w+:)?sheetPr\b[^>]*?) codeName="([^"]*)"/
const hasMacro = (O) => Object.keys(O.z).some((n) => n.endsWith('vbaProject.bin'))
function rejoin(o, b) {
  const [O, B] = [o, b].map(open)
  const z = { ...B.z }
  if (mathy(B)) z[B.book] = strToU8(recalc(B.get(B.book)))
  if (!hasMacro(O)) return { bytes: z[B.book] === B.z[B.book] ? b : zipSync(z, { mtime: new Date(1980, 0, 1) }), cut: 0 }
  const at = (s, i) => B.sheets.find((x) => x.name === s.name)
    || (O.sheets.length === B.sheets.length && O.sheets.every((x, k) => k === i || x.name === B.sheets[k].name) ? B.sheets[i] : null) // 이름만 바꾼 시트
  let left = 0
  O.sheets.forEach((s, i) => {
    const code = O.get(s.path).match(CODE)?.[2]
    if (!code) return
    const to = at(s, i)
    if (!to) return left++
    const x = B.get(to.path)
    z[to.path] = strToU8(/<sheetPr\b/.test(x) ? x.replace(/<sheetPr\b([^>]*?)(\/?)>/, (m, a, e) => `<sheetPr${set(a, 'codeName', code)}${e}>`) : x.replace(/<worksheet\b[^>]*>/, (m) => `${m}<sheetPr codeName="${code}"/>`))
  })
  const book = O.get(O.book).match(/<workbookPr\b[^>]*? codeName="([^"]*)"/)?.[1]
  if (book) {
    const x = strFromU8(z[B.book])
    if (/<workbookPr\b/.test(x)) z[B.book] = strToU8(x.replace(/<workbookPr\b([^>]*?)(\/?)>/, (m, a, e) => `<workbookPr${set(a, 'codeName', book)}${e}>`))
    else left++
  }
  return { bytes: zipSync(z, { mtime: new Date(1980, 0, 1) }), cut: left }
}

// 원본에 넣은 것이 고친 것과 같고, 고치지 않은 것은 원본 그대로인지 다시 읽어 본다
function proven(o, a, b, made) {
  const [x, y, z, w] = [o, a, b, made].map(facts)
  for (const k of new Set([...x.keys(), ...y.keys(), ...z.keys(), ...w.keys()])) {
    const kept = same(y.get(k), z.get(k)) && same(z.get(k), y.get(k))
    const should = kept ? x.get(k) : z.get(k)
    if (!same(w.get(k), should) && !same(should, w.get(k)) && !(kept && same(w.get(k), z.get(k)))) return k
  }
  return ''
}

export function settle(o, a, b) {
  if (equal(a, b)) return { kind: 'none' }
  const all = (why) => {
    try { return { kind: 'whole', why, ...rejoin(o, b) } } catch {
      let cut = 0
      try { cut = hasMacro(open(o)) ? 1 : 0 } catch { /* 풀지 못하는 파일은 「확인하지 못한 내용」으로 알린다 */ }
      return { kind: 'whole', why, bytes: b, cut }
    }
  }
  try {
    const [O, A, B] = [o, a, b].map(open)
    const bytes = put(O, A, B, () => lost(o, a).length > 0)
    if (!bytes) return { kind: 'none' }
    const bad = proven(o, a, b, bytes)
    return bad ? all(bad) : { kind: 'part', bytes }
  } catch (e) {
    return all(e instanceof Whole ? e.message : 'x ' + e.message)
  }
}
