// PDF 한 쪽의 그리기 명령을 읽어 글자마다 자리를 알아내고, 고른 글자를 다른 글자로 바꿔 넣는다
// 덮어 가리지 않는다. 원래 글자를 명령에서 빼고 그 자리에 새 글자를 쓴다
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, StandardFontEmbedder, StandardFonts } from '@cantoo/pdf-lib'

const N = PDFName.of
const WS = new Set([0, 9, 10, 12, 13, 32])
const END = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)))
const latin = (b) => { let s = ''; for (const c of b) s += String.fromCharCode(c); return s }

// 명령들 → [{ op, args, from, to }]. 수 = number, 글 = Uint8Array, 이름 = { n }, 묶음 = 배열
export function parse(b) {
  const out = []
  let i = 0
  const skip = () => {
    for (; i < b.length; i++) {
      if (b[i] === 37) while (i < b.length && b[i] !== 10 && b[i] !== 13) i++
      else if (!WS.has(b[i])) break
    }
  }
  const word = () => { const s = i; while (i < b.length && !WS.has(b[i]) && !END.has(b[i])) i++; return latin(b.subarray(s, i)) }
  const text = () => {
    const o = []
    let deep = 1
    for (i++; i < b.length; i++) {
      let c = b[i]
      if (c === 92) {
        c = b[++i]
        const k = 'nrtbf'.indexOf(String.fromCharCode(c))
        if (k >= 0) o.push([10, 13, 9, 8, 12][k])
        else if (c >= 48 && c <= 55) {
          let v = 0
          let n = 0
          for (; n < 3 && b[i] >= 48 && b[i] <= 55; n++, i++) v = v * 8 + b[i] - 48
          i--
          o.push(v & 255)
        } else if (c === 13) { if (b[i + 1] === 10) i++ } else if (c !== 10) o.push(c)
        continue
      }
      if (c === 40) deep++
      if (c === 41 && !--deep) { i++; break }
      o.push(c)
    }
    return Uint8Array.from(o)
  }
  const hex = () => {
    let s = ''
    for (i++; i < b.length && b[i] !== 62; i++) if (!WS.has(b[i])) s += String.fromCharCode(b[i])
    i++
    if (s.length % 2) s += '0'
    return Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16))
  }
  const value = () => {
    skip()
    const c = b[i]
    if (c === 40) return text()
    if (c === 60 && b[i + 1] === 60) {
      i += 2
      for (skip(); i < b.length && b[i] !== 62; skip()) value()
      i += 2
      return { dict: true }
    }
    if (c === 60) return hex()
    if (c === 91) {
      const l = []
      i++
      for (skip(); i < b.length && b[i] !== 93; skip()) l.push(value())
      i++
      return l
    }
    if (c === 47) { i++; return { n: word().replace(/#([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) } }
    if (END.has(c)) { i++; return null } // 짝이 없는 괄호
    const w = word()
    return /^[-+.\d]/.test(w) ? parseFloat(w.replace(/^([-+])[-+]+/, '$1')) || 0 : { op: w }
  }
  let args = []
  let from = -1
  for (skip(); i < b.length; skip()) {
    if (from < 0) from = i
    const v = value()
    if (!v?.op) { args.push(v); continue }
    if (v.op === 'BI') { // 명령 속에 든 그림
      while (i < b.length && !(b[i] === 73 && b[i + 1] === 68 && WS.has(b[i + 2]) && WS.has(b[i - 1]))) i++
      for (i += 3; i < b.length && !(b[i] === 69 && b[i + 1] === 73 && WS.has(b[i - 1]) && (i + 2 >= b.length || WS.has(b[i + 2]))); i++);
      i += 2
    } else if (!['true', 'false', 'null'].includes(v.op)) out.push({ op: v.op, args, from, to: i })
    else { args.push(null); continue }
    args = []
    from = -1
  }
  return out
}

// ToUnicode 표 → Map(글자 번호 → 글)
function toUnicode(bytes) {
  const m = new Map()
  const s = latin(bytes)
  const num = (h) => parseInt(h, 16)
  const str = (h) => (h.replace(/\s/g, '').match(/.{4}/g) || []).map((x) => String.fromCharCode(num(x))).join('')
  for (const [, part] of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, t] of part.matchAll(/<([\da-f\s]+)>\s*<([\da-f\s]*)>/gi)) m.set(num(a), str(t))
  for (const [, part] of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, a, z, t, l] of part.matchAll(/<([\da-f\s]+)>\s*<([\da-f\s]+)>\s*(?:<([\da-f\s]*)>|\[([^\]]*)\])/gi)) {
      const [lo, hi] = [num(a), num(z)]
      if (hi - lo > 65535) continue
      const each = l && [...l.matchAll(/<([\da-f\s]*)>/gi)].map((x) => str(x[1]))
      const base = t && str(t)
      for (let c = lo; c <= hi; c++) {
        const v = each ? each[c - lo] : base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + c - lo)
        if (v) m.set(c, v)
      }
    }
  }
  return m
}

const bytesOf = (s) => (s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getUnencodedContents ? s.getUnencodedContents() : s.getContents())
const numOf = (x, no) => (x instanceof PDFNumber ? x.asNumber() : no)

// 글꼴 하나. 폭과 글자를 알 수 없는 것은 null(그 글자는 바꿀 수 없다)
function font(f) {
  if (!(f instanceof PDFDict)) return null
  const kind = f.lookup(N('Subtype'))?.decodeText?.()
  const name = f.lookup(N('BaseFont'))?.decodeText?.() || ''
  const tu = f.lookup(N('ToUnicode'))
  const uni = tu instanceof PDFStream ? toUnicode(bytesOf(tu)) : null
  const w = new Map()
  if (kind === 'Type0') {
    if (f.lookup(N('Encoding'))?.decodeText?.() !== 'Identity-H' || !uni) return null
    const d = f.lookup(N('DescendantFonts'), PDFArray).lookup(0, PDFDict)
    const l = d.lookupMaybe(N('W'), PDFArray)
    for (let i = 0; l && i < l.size();) {
      const a = l.lookup(i).asNumber()
      const x = l.lookup(i + 1)
      if (x instanceof PDFArray) { x.asArray().forEach((_, k) => w.set(a + k, x.lookup(k).asNumber())); i += 2 } else {
        for (let c = a; c <= x.asNumber(); c++) w.set(c, l.lookup(i + 2).asNumber())
        i += 3
      }
    }
    const dw = numOf(d.lookup(N('DW')), 1000)
    return { name, two: true, uni, width: (c) => w.get(c) ?? dw }
  }
  const l = f.lookupMaybe(N('Widths'), PDFArray)
  // 어디에나 있는 영문 글꼴(Helvetica 등)은 폭을 적지 않기도 한다
  const std = !l && !/Symbol|Dingbats/.test(name) && Object.values(StandardFonts).includes(name) ? StandardFontEmbedder.for(name) : null
  if (!l && !std) return null
  const first = numOf(f.lookup(N('FirstChar')), 0)
  const miss = numOf(f.lookupMaybe(N('FontDescriptor'), PDFDict)?.lookup(N('MissingWidth')), 0)
  const enc = f.lookup(N('Encoding'))
  const plain = enc?.decodeText?.() === 'WinAnsiEncoding' || enc?.decodeText?.() === 'MacRomanEncoding' || (std && !(enc instanceof PDFDict))
  if (!uni && !plain) return null
  const ascii = { get: (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : undefined), entries: () => Array.from({ length: 95 }, (_, k) => [k + 32, String.fromCharCode(k + 32)]) }
  if (std) return { name, two: false, uni: uni || ascii, width: (c) => (c >= 32 && c < 127 ? std.widthOfTextAtSize(String.fromCharCode(c), 1000) : 0) }
  // 그림으로 된 글꼴(Type3)은 폭의 단위를 따로 적는다
  const unit = kind === 'Type3' ? numOf(f.lookup(N('FontMatrix'), PDFArray).lookup(0), 0.001) * 1000 : 1
  return { name, two: false, uni: uni || ascii, width: (c) => numOf(c >= first && c - first < l.size() ? l.lookup(c - first) : null, miss) * unit }
}

const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
const ONE = [1, 0, 0, 1, 0, 0]

// 쪽의 내용(여러 토막이면 이은 것)
export function contents(page) {
  const c = page.node.lookup(N('Contents'))
  const l = c instanceof PDFArray ? c.asArray().map((_, i) => c.lookup(i)) : c ? [c] : []
  const parts = l.filter((x) => x instanceof PDFStream).map(bytesOf)
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length + 1, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length; out[at++] = 10 }
  return out
}

// 쪽의 글자들. glyph = { o: 명령 차례, k: 그 안의 조각 차례, b: 조각 속 자리, c: 글자 번호, t: 글, a: 나아간 폭(글자 자리 기준), m: 놓인 모양, st: 그때의 설정 }
export function glyphs(page, fonts = new Map()) {
  const res = page.node.Resources()?.lookupMaybe(N('Font'), PDFDict)
  const fontOf = (n) => {
    const raw = res?.get(N(n))
    const key = raw instanceof PDFRef ? raw.toString() : raw
    if (!fonts.has(key)) { let f = null; try { f = font(res?.lookup(N(n))) } catch { /* 모르는 글꼴 */ } if (f) f.key = key; fonts.set(key, f) }
    return fonts.get(key)
  }
  const data = contents(page)
  const ops = parse(data)
  const list = []
  let s = { ctm: ONE, tc: 0, tw: 0, th: 1, tl: 0, f: null, fn: '', fs: 1, ts: 0, tr: 0, ink: '' }
  const stack = []
  let tm = ONE
  let line = ONE
  let lost = false // 폭을 모르는 글자 뒤라 자리를 알 수 없음
  const next = (x, y) => { line = mul([1, 0, 0, 1, x, y], line); tm = line; lost = false }
  const move = (x) => { tm = mul([1, 0, 0, 1, x, 0], tm) }
  const showText = (b, o, k) => {
    const { f } = s
    if (!f) { lost = true; return }
    for (let i = 0; i + (f.two ? 1 : 0) < b.length; i += f.two ? 2 : 1) {
      const c = f.two ? b[i] * 256 + b[i + 1] : b[i]
      const a = (f.width(c) / 1000 * s.fs + s.tc + (!f.two && c === 32 ? s.tw : 0)) * s.th
      if (!lost) list.push({ o, k, b: i, c, t: f.uni.get(c) ?? '', a, m: mul(mul([1, 0, 0, 1, 0, s.ts], tm), s.ctm), st: s })
      move(a)
    }
  }
  ops.forEach(({ op, args: g, from, to }, o) => {
    const set = (x) => { s = { ...s, ...x } }
    if (op === 'q') stack.push(s)
    else if (op === 'Q') s = stack.pop() || s
    else if (op === 'cm') set({ ctm: mul(g, s.ctm) })
    else if (['g', 'rg', 'k', 'cs'].includes(op)) set({ ink: latin(data.subarray(from, to)) })
    else if (op === 'sc' || op === 'scn') set({ ink: s.ink.split('\n')[0] + '\n' + latin(data.subarray(from, to)) })
    else if (op === 'BT') { tm = line = ONE; lost = false }
    else if (op === 'Tc') set({ tc: g[0] })
    else if (op === 'Tw') set({ tw: g[0] })
    else if (op === 'Tz') set({ th: g[0] / 100 })
    else if (op === 'TL') set({ tl: g[0] })
    else if (op === 'Ts') set({ ts: g[0] })
    else if (op === 'Tr') set({ tr: g[0] })
    else if (op === 'Tf') set({ f: fontOf(g[0].n), fn: g[0].n, fs: g[1] })
    else if (op === 'Td') next(g[0], g[1])
    else if (op === 'TD') { set({ tl: -g[1] }); next(g[0], g[1]) }
    else if (op === 'Tm') { line = tm = g; lost = false }
    else if (op === 'T*') next(0, -s.tl)
    else if (op === 'Tj') showText(g[0], o, 0)
    else if (op === "'") { next(0, -s.tl); showText(g[0], o, 0) }
    else if (op === '"') { set({ tw: g[0], tc: g[1] }); next(0, -s.tl); showText(g[2], o, 0) }
    else if (op === 'TJ') g[0].forEach((x, k) => (typeof x === 'number' ? move(-x / 1000 * s.fs * s.th) : showText(x, o, k)))
  })
  return { data, ops, list, res }
}

// 줄 방향으로 a ~ b 를 차지하는 네 귀퉁이
function boxOf({ ux, uy, off, size }, a, b) {
  const at = (u, v) => [u * ux - v * uy, u * uy + v * ux]
  const [lo, hi] = [off - 0.22 * size, off + 0.9 * size]
  return [at(a, lo), at(b, lo), at(b, hi), at(a, hi)]
}

// 한 줄로 이어진 글자들 = 눌러서 고르는 조각. 칸이 벌어진 표의 옆 칸은 따로 된다
// → [{ t: 글, at: [[글자 차례 또는 -1(벌어진 자리를 빈칸으로 본 것), 글]], box: [네 귀퉁이 x·y], size, twins: 굵어 보이게 겹쳐 쓴 것, hold: 0 왼쪽·0.5 가운데·1 오른쪽에 맞춘 글 }]
// view = 쪽의 크기 [x0, y0, x1, y1]
export function pieces(list, view) {
  const out = []
  let p = null
  list.forEach((g, i) => {
    const { m, st } = g
    const wide = Math.hypot(m[0], m[1])
    const size = Math.abs(st.fs) * Math.hypot(m[2], m[3])
    if (!wide || !size) return
    const [ux, uy] = [m[0] / wide, m[1] / wide]
    const along = m[4] * ux + m[5] * uy
    const off = m[5] * ux - m[4] * uy
    const last = p && { gap: along - p.end, same: Math.abs(p.ux - ux) + Math.abs(p.uy - uy) < 0.01 && Math.abs(off - p.off) < size * 0.05 && Math.abs(size - p.size) < size * 0.02 && Math.abs(p.wide * p.fs - wide * st.fs * st.th) < 0.02 * size && p.ink === st.ink && p.tr === st.tr }
    if (!last?.same || last.gap < -0.4 * size || last.gap > size) {
      p = { ux, uy, off, size, wide, fs: st.fs * st.th, ink: st.ink, tr: st.tr, start: along, end: along, at: [], m }
      out.push(p)
    } else if (last.gap > size * 0.2 && g.t.trim() && p.at.at(-1)[1].trim()) p.at.push([-1, ' '])
    p.at.push([i, g.t])
    p.end = along + g.a * wide
  })
  const say = (x) => x.at.map((a) => a[1]).join('')
  const good = out.filter((x) => say(x).trim())
  const main = []
  for (const x of good) {
    const t = say(x)
    const twin = main.find((y) => y.t === t && Math.abs(y.off - x.off) < x.size * 0.12 && Math.abs(y.start - x.start) < x.size * 0.12)
    if (twin) { twin.twins.push(x); continue }
    main.push(Object.assign(x, { t, twins: [], box: boxOf(x, x.start, x.end) }))
  }
  main.forEach((x) => { x.hold = holdOf(x, main, view) })
  return main
}

// 글이 길어지거나 짧아질 때 그대로 둘 쪽. 위아래의 다른 글과 줄이 맞는 데를 본다
function holdOf(x, all, view) {
  const near = (a, b) => Math.abs(a - b) < Math.max(0.8, x.size * 0.08)
  const mid = (y) => (y.start + y.end) / 2
  const rest = all.filter((y) => y !== x && Math.abs(y.off - x.off) > x.size * 0.5 && Math.abs(y.ux - x.ux) < 0.01 && !near(y.end - y.start, x.end - x.start))
  const n = (f) => rest.filter((y) => near(f(y), f(x))).length
  const [l, r, c] = [n((y) => y.start), n((y) => y.end), n(mid)]
  if (l >= r && l >= c && l) return 0
  if (r > c) return 1
  const page = view && Math.abs(x.uy) < 0.01 && Math.abs(mid(x) - (view[0] + view[2]) / 2) < x.size * 0.3
  return c || page ? 0.5 : 0
}

const same = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n }
const fix = (x) => +x.toFixed(4)
const hexOf = (b) => '<' + [...b].map((x) => x.toString(16).padStart(2, '0')).join('') + '>'

// 조각의 글을 바꾼 명령을 만든다. changes = [{ piece, text }]
// spare(글자, 원래 글꼴 이름) → { name: 이 쪽에서 부를 이름, code: 바이트, w: 폭/1000 }. 원래 글꼴에 없는 글자에 쓴다
// 돌려주는 것: bytes = 새 명령들, ends = 바꾼 조각마다의 새 자리
// used = Map(글꼴 → Map(글자 → 번호)), 문서에서 실제로 쓰인 글자만(글꼴에 일부 글자만 들어 있는 것이 보통이라)
export function rewrite({ data, ops, list }, changes, used, spare) {
  const gone = new Set() // 뺄 글자
  const put = new Map() // 글자 차례 → { after, draw }
  const ends = []
  for (const { piece, text } of changes) for (const x of [piece, ...piece.twins]) {
    const old = x.at.map((a) => a[1])
    // 두 글자가 한 번호인 것도 있어 조각 단위로 견준다
    const now = [...text]
    const flat = old.flatMap((t, i) => [...t].map((c) => [c, i]))
    let head = same(flat.map((f) => f[0]), now)
    while (head && head < flat.length && flat[head][1] === flat[head - 1][1]) head--
    const rest = flat.slice(head).map((f) => f[0]).reverse()
    let tail = same(rest, now.slice(head).reverse())
    while (tail && flat.length - tail > 0 && flat[flat.length - tail - 1][1] === flat[flat.length - tail][1]) tail--
    const [i0, i1] = [head < flat.length ? flat[head][1] : x.at.length, tail ? flat[flat.length - tail][1] : x.at.length]
    const g = (i) => list[x.at[i][0]]
    const real = (i, step) => { while (x.at[i] && x.at[i][0] < 0) i += step; return i }
    const along = (q) => (q.m[4] * x.ux + q.m[5] * x.uy) / x.wide
    // 글자 사이가 원래 폭보다 얼마나 넓거나 좁은가
    const extra = []
    for (let i = 1; i < x.at.length; i++) if (x.at[i][0] >= 0 && x.at[i - 1][0] >= 0 && g(i - 1).t.trim()) extra.push(along(g(i)) - along(g(i - 1)) - g(i - 1).st.f.width(g(i - 1).c) / 1000 * x.fs)
    const more = extra.sort((a, b) => a - b)[extra.length >> 1] || 0
    const first = real(i0, 1)
    const from = i0 < x.at.length ? along(x.at[i0][0] < 0 ? g(real(i0, -1)) : g(i0)) + (x.at[i0][0] < 0 ? g(real(i0, -1)).a : 0) : x.end / x.wide + more
    const to = i1 < x.at.length ? along(g(real(i1, 1))) : x.end / x.wide
    const near = g(first < i1 ? first : real(Math.max(0, i0 - 1), -1) >= 0 ? real(Math.max(0, i0 - 1), -1) : real(0, 1)) // 새 글자가 따를 글꼴
    const draw = []
    let at = from
    for (const c of now.slice(head, now.length - tail)) {
      const f = near.st.f
      const code = used.get(f.key)?.get(c)
      const d = code !== undefined ? { name: near.st.fn, bytes: f.two ? [code >> 8, code & 255] : [code], w: f.width(code) } : c === ' ' ? { w: 300 } : (() => { const s = spare(c, f.name); return { name: s.name, bytes: s.code, w: s.w } })()
      draw.push({ ...d, x: at, fs: near.st.fs })
      at += d.w / 1000 * x.fs + more
    }
    const end = i1 < x.at.length || !draw.length ? at : at - more
    const wide = to - from
    let shift = Math.abs(end - to) < 0.01 * x.fs ? 0 : end - to
    if (i1 < x.at.length && draw.length && Math.abs(shift) <= wide * 0.12) { // 조금 다르면 사이를 고르게 나눠 뒤 글자를 그대로 둔다
      draw.forEach((d, i) => { d.x -= shift * i / draw.length })
      shift = 0
    }
    const move = -shift * piece.hold
    draw.forEach((d) => { d.x += move })
    const again = (i, by) => ({ name: g(i).st.fn, bytes: g(i).st.f.two ? [g(i).c >> 8, g(i).c & 255] : [g(i).c], w: g(i).st.f.width(g(i).c), x: along(g(i)) + by, fs: g(i).st.fs })
    const [begin, last] = [move ? 0 : i0, shift ? x.at.length : i1]
    const before = []
    for (let i = begin; i < last; i++) {
      if (x.at[i][0] < 0) continue
      gone.add(x.at[i][0])
      if (i < i0) before.push(again(i, move))
      if (i >= i1) draw.push(again(i, shift + move))
    }
    draw.unshift(...before)
    if (x === piece) {
      const a = x.start + move * x.wide
      ends.push(boxOf(x, a, Math.max(a + x.size * 0.3, x.end + (shift + move) * x.wide)))
    }
    const drawn = draw.filter((d) => d.bytes)
    if (!drawn.length) continue
    const head1 = real(begin, 1)
    const after = head1 >= last
    const pin = after ? real(Math.min(i0, x.at.length) - 1, -1) : head1
    const q = g(pin)
    put.set(x.at[pin][0], { after, draw: drawn.map((d) => ({ ...d, x: d.x - along(q) - (after ? q.a : 0) })), st: q.st })
  }
  // 바꿀 명령만 다시 쓴다
  const by = new Map()
  for (const i of new Set([...gone, ...put.keys()])) by.set(list[i].o, null)
  list.forEach((g, i) => { if (by.has(g.o)) by.set(g.o, [...(by.get(g.o) || []), i]) })
  const cuts = []
  for (const [o, ids] of by) {
    const { op, args, from, to } = ops[o]
    const { fs, th, tc, tw, fn, f } = list[ids[0]].st
    const lead = op === "'" ? 'T* ' : op === '"' ? `${fix(tw)} Tw ${fix(tc)} Tc T* ` : ''
    const parts = op === 'TJ' ? args[0] : [op === '"' ? args[2] : args[0]]
    const at = new Map(ids.map((i) => [list[i].k + ':' + list[i].b, i]))
    let s = lead + '['
    const pour = ({ draw, st }) => {
      s += '] TJ 0 Tc 0 Tw '
      let cur = 0
      for (const d of draw) {
        s += `/${enc(d.name)} ${fix(d.fs)} Tf [${fix(-(d.x - cur) * 1000 / (d.fs * st.th))} ${hexOf(d.bytes)}] TJ `
        cur = d.x + d.w / 1000 * d.fs * st.th
      }
      s += `/${enc(fn)} ${fix(fs)} Tf [${fix(cur * 1000 / (fs * th))}] TJ ${fix(tc)} Tc ${fix(tw)} Tw [`
    }
    parts.forEach((x, k) => {
      if (typeof x === 'number') { s += fix(x) + ' '; return }
      let keep = []
      const flush = () => { if (keep.length) s += hexOf(keep); keep = [] }
      for (let b = 0; b < x.length; b += f.two ? 2 : 1) {
        const i = at.get(k + ':' + b)
        const p = put.get(i)
        if (p && !p.after) { flush(); pour(p) }
        if (gone.has(i)) { flush(); s += fix(-list[i].a * 1000 / (fs * th)) + ' ' } else keep.push(...x.subarray(b, b + (f.two ? 2 : 1)))
        if (p?.after) { flush(); pour(p) }
      }
      flush()
    })
    cuts.push({ from, to, s: s + '] TJ' })
  }
  // 화면 읽기용으로 따로 적어 둔 옛 글도 지운다
  for (const { op, from, to } of ops) if (op === 'BDC' && latin(data.subarray(from, to)).includes('ActualText')) cuts.push({ from, to, s: '/Span BMC' })
  cuts.sort((a, b) => a.from - b.from)
  const out = []
  let at = 0
  for (const c of cuts) { out.push(data.subarray(at, c.from), Uint8Array.from(c.s, (x) => x.charCodeAt(0))); at = c.to }
  out.push(data.subarray(at))
  const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0))
  let k = 0
  for (const x of out) { all.set(x, k); k += x.length }
  return { bytes: all, ends }
}
const enc = (n) => n.replace(/[^!-~]|[#()<>[\]{}/%]/g, (c) => '#' + c.charCodeAt(0).toString(16).padStart(2, '0'))
