// 쪽 그림(SVG)을 PDF 로 옮긴다. 글자는 글자로, 선은 선으로. 옮길 수 없는 것(번짐·무늬 채우기 따위)만 그 부분을 그림으로 넣는다
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { kit } from './fonts.js'
import { matrix, parse, road, times } from './svg.js'

const PT = 0.75 // 화면 1칸 = 0.75pt
const ONE = [1, 0, 0, 1, 0, 0]
const num = (v) => { const t = v.toFixed(3); return t.includes('.') ? t.replace(/\.?0+$/, '').replace(/^-0$/, '0') : t }
const NAME = { black: '#000000', white: '#ffffff' }
const color = (c) => {
  if (NAME[c]) return color(NAME[c])
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c || '')?.[1]
  if (!h) return null
  const f = h.length === 3 ? [...h].map((x) => x + x) : h.match(/../g)
  return f.map((x) => num(parseInt(x, 16) / 255)).join(' ')
}
const empty = (c) => !c || c === 'none' || c === 'transparent'
// 묶음에 정해 두면 안의 것이 물려받는 것
const GIVE = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline']
const url = (v) => /^url\(["']?#(.+?)["']?\)$/.exec(v || '')?.[1]
class Hard extends Error {} // 옮길 수 없는 것

// svgs = 쪽마다 하나, fonts = fonts.js 의 load(), shoot(svg 글, 폭, 높이) → { png, x, y, w, h } 그림으로 뜨는 함수, title = 문서 이름
export async function toPdf(svgs, { fonts, shoot, title }) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(kit)
  doc.setTitle(title)
  doc.setProducer('한결데스크')
  doc.setCreator('한결데스크')
  const used = new Map() // 글꼴 → { ref, font, at: 글자 → 부호 }
  const pics = new Map()
  const see = new Map() // 비침 정도
  const stats = { shot: 0 } // shot = 그림으로 넣은 수
  for (const [i, src] of svgs.entries()) {
    await page(doc, src, { fonts, shoot, used, pics, see, stats })
    if (i % 3 === 2) await new Promise((r) => { setTimeout(r) }) // 화면이 멈추지 않게
  }
  return { bytes: await doc.save(), stats }
}

async function page(doc, src, { fonts, shoot, used, pics, see, stats }) {
  const svg = parse(src)
  const [W, H] = [parseFloat(svg.a.width), parseFloat(svg.a.height)]
  const p = doc.addPage([W * PT, H * PT])
  const res = new Map() // 이 쪽에서 쓰는 이름
  const name = (kind, key, ref) => {
    const k = kind + key
    if (!res.has(k)) {
      const n = PDFName.of(kind + res.size)
      if (kind === 'F') p.node.setFontDictionary(n, ref)
      else if (kind === 'X') p.node.setXObject(n, ref)
      else p.node.setExtGState(n, ref)
      res.set(k, n.asString())
    }
    return res.get(k)
  }
  const defs = new Map()
  const shades = new Map()
  const learn = (n) => { if (n.a.id) defs.set(n.a.id, n); n.kids.forEach(learn) }
  learn(svg)
  const out = [`${PT} 0 0 -${PT} 0 ${num(H * PT)} cm`]
  let now = { fill: '', stroke: '', w: '', dash: '[] 0', cap: '0', gs: '' } // 지금 PDF 에 정해 둔 것
  let at = ONE // 지금까지의 자리 바꿈
  const stack = []
  const save = () => { out.push('q'); stack.push({ now: { ...now }, at }) }
  const back = () => { out.push('Q'); ({ now, at } = stack.pop()) }
  const set = (k, v, op) => { if (now[k] !== v) { now[k] = v; out.push(v + ' ' + op) } }
  const cm = (m) => { at = times(at, m); if (m.some((v, i) => Math.abs(v - ONE[i]) > 1e-9)) out.push(m.map((v) => +v.toFixed(6)).join(' ') + ' cm') }
  const alpha = (v) => {
    const k = num(v)
    if (!see.has(k)) see.set(k, doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: v, CA: v })))
    set('gs', name('G', k, see.get(k)), 'gs')
  }

  // 번지는 색으로 채우기: 모양으로 가리고 색 번짐을 칠한다
  const blend = (n, ops) => {
    const g = n.a
    const stops = n.kids.filter((k) => k.tag === 'stop').map((k) => ({ at: k.a.offset?.endsWith('%') ? parseFloat(k.a.offset) / 100 : +k.a.offset || 0, c: color(k.a['stop-color']), see: k.a['stop-opacity'] }))
    if (g.gradientUnits !== 'userSpaceOnUse' || g.gradientTransform || g.spreadMethod || stops.length < 2 || stops.some((s) => !s.c || (s.see !== undefined && +s.see !== 1))) throw new Hard()
    const rgb = (s) => s.c.split(' ').map(Number)
    const parts = stops.slice(1).map((s, i) => ({ FunctionType: 2, Domain: [0, 1], C0: rgb(stops[i]), C1: rgb(s), N: 1 }))
    const fn = { FunctionType: 3, Domain: [0, 1], Functions: parts, Bounds: stops.slice(1, -1).map((s) => Math.min(1, Math.max(0, s.at))), Encode: parts.flatMap(() => [0, 1]) }
    const [ends, kind] = n.tag === 'linearGradient' ? [n4(g, 'x1', 'y1', 'x2', 'y2'), 2] : [[+(g.fx ?? g.cx), +(g.fy ?? g.cy), 0, ...n4(g, 'cx', 'cy', 'r')], 3]
    const key = 'g' + g.id
    if (!shades.has(key)) shades.set(key, doc.context.register(doc.context.obj({ ShadingType: kind, ColorSpace: 'DeviceRGB', Coords: ends, Function: fn, Extend: [true, true] })))
    save()
    out.push(...ops, 'W n', `/${key} sh`)
    back()
  }
  const paint = (a, op) => { // 채우기와 테두리. → 마칠 명령
    const fill = a.fill === undefined ? '0 0 0' : empty(a.fill) ? '' : color(a.fill)
    const line = empty(a.stroke) ? '' : color(a.stroke)
    if (fill === null || line === null || a['marker-start'] || a['marker-end'] || a.filter) throw new Hard()
    const clear = op * (a.opacity === undefined ? 1 : +a.opacity) * (a['fill-opacity'] === undefined ? 1 : +a['fill-opacity'])
    if (a['stroke-opacity'] !== undefined && a['stroke-opacity'] !== a['fill-opacity']) throw new Hard()
    if (clear !== 1 || now.gs) alpha(clear)
    if (fill) set('fill', fill, 'rg')
    if (line) {
      set('stroke', line, 'RG')
      set('w', num(a['stroke-width'] === undefined ? 1 : parseFloat(a['stroke-width'])), 'w')
      set('dash', a['stroke-dasharray'] && a['stroke-dasharray'] !== 'none' ? `[${a['stroke-dasharray'].replace(/,/g, ' ')}] 0` : '[] 0', 'd')
      set('cap', { round: '1', square: '2' }[a['stroke-linecap']] || '0', 'J')
    }
    const odd = a['fill-rule'] === 'evenodd' ? '*' : ''
    return fill && line ? 'B' + odd : fill ? 'f' + odd : line ? 'S' : 'n'
  }
  const n4 = (a, ...k) => k.map((x) => parseFloat(a[x] || 0))
  const shape = {
    rect(a) {
      const [x, y, w, h, r1, r2] = n4(a, 'x', 'y', 'width', 'height', 'rx', 'ry')
      if (!w || !h) return []
      const [rx, ry] = [Math.min(r1 || r2, w / 2), Math.min(r2 || r1, h / 2)]
      if (!rx) return [`${[x, y, w, h].map(num).join(' ')} re`]
      return road(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`, num)
    },
    line(a) { const [x, y, x2, y2] = n4(a, 'x1', 'y1', 'x2', 'y2'); return [`${num(x)} ${num(y)} m`, `${num(x2)} ${num(y2)} l`] },
    ellipse(a) { const [x, y, rx, ry] = n4(a, 'cx', 'cy', 'rx', 'ry'); return rx && ry ? road(`M${x - rx} ${y}A${rx} ${ry} 0 0 1 ${x + rx} ${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}Z`, num) : [] },
    circle: (a) => shape.ellipse({ ...a, rx: a.r, ry: a.r }),
    path: (a) => road(a.d || '', num),
    polygon: (a) => road(`M${a.points}Z`, num),
    polyline: (a) => road(`M${a.points}`, num),
  }

  const picture = async (href) => {
    if (pics.has(href)) return pics.get(href)
    const [, type, b64] = /^data:image\/([\w+]+);base64,([\s\S]*)$/.exec(href) || []
    if (type !== 'png' && type !== 'jpeg') throw new Hard()
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    let img = null
    try { img = type === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes) } catch { throw new Hard() }
    pics.set(href, img)
    return img
  }
  const cut = (a) => { // 보이는 범위만 남긴다
    const id = url(a['clip-path'])
    if (!id) return
    const c = defs.get(id)
    if (!c || c.kids.length !== 1 || !shape[c.kids[0].tag] || c.kids[0].a.transform) throw new Hard()
    const r = shape[c.kids[0].tag](c.kids[0].a)
    out.push(...(r.length ? r : ['0 0 0 0 re']), 'W n')
  }

  // 글자. 빈칸은 그림에 없으므로 벌어진 자리에 넣어 준다. 그래야 복사하면 낱말이 떨어진다
  let last = null // 바로 앞 글자의 끝 { x, y, size, up }
  const letters = async (n, a, op, up) => {
    const text = n.text.replace(/[\r\n]/g, '').replace(/[\t ]+/g, ' ').replace(/^ | $/g, '') // 그림 안의 글은 앞뒤 빈칸이 보이지 않는다
    if (!text) return
    if (n.kids.length || a.filter || a['clip-path'] || (a['dominant-baseline'] && a['dominant-baseline'] !== 'central')) throw new Hard()
    const size = parseFloat(a['font-size'] || 16)
    const w = { bold: 700, normal: 400 }[a['font-weight']] || +a['font-weight'] || 400
    const got = await fonts.pick(a['font-family'] || 'serif', w, a['font-style'] === 'italic' ? 1 : 0, text)
    if (!got || got.face.font.colored) throw new Hard()
    const { face } = got
    if (!used.has(face.ps)) used.set(face.ps, { font: await doc.embedFont(face.bytes, { subset: true, postscriptName: face.ps }), at: new Map() })
    const u = used.get(face.ps)
    const code = (t) => {
      if (!u.at.has(t)) {
        const hex = u.font.encodeText(t).asString()
        const run = face.font.layout(t)
        u.at.set(t, { ids: hex.match(/.{4}/g) || [], pos: run.positions, wide: run.advanceWidth / face.font.unitsPerEm })
      }
      return u.at.get(t)
    }
    const c = code(text)
    const m = a.transform ? matrix(a.transform) : ONE
    const long = a.textLength ? parseFloat(a.textLength) : c.wide * size
    const sx = a.textLength && c.wide ? long / (c.wide * size) : 1
    const [x0, y0] = n4(a, 'x', 'y')
    const y = a['dominant-baseline'] ? y0 + face.mid * size : y0
    const x = x0 - ({ middle: long / 2, end: long }[a['text-anchor']] || 0)
    const ghost = a['fill-opacity'] === '0'
    const line = empty(a.stroke) ? '' : color(a.stroke)
    const fill = empty(a.fill) && a.fill !== undefined ? '' : color(a.fill || '#000000')
    if (fill === null || line === null || (!fill && !line)) throw new Hard()
    const clear = ghost ? 1 : op * (a.opacity === undefined ? 1 : +a.opacity) * (a['fill-opacity'] === undefined ? 1 : +a['fill-opacity'])
    if (clear !== 1 || now.gs) alpha(clear)
    if (fill) set('fill', fill, 'rg')
    let mode = ghost ? 3 : fill ? 0 : 1
    if (!ghost && (line || got.bold)) {
      if (fill) mode = 2
      // 굵은 글꼴이 따로 없으면 화면처럼 테두리를 둘러 굵게 보인다
      const fat = got.bold ? size * (size <= 9 ? 1 / 24 : size >= 36 ? 1 / 32 : 1 / 24 + (size - 9) / 27 * (1 / 32 - 1 / 24)) : 0
      set('stroke', line || fill, 'RG')
      set('w', num((line ? parseFloat(a['stroke-width'] || 1) : 0) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) + fat), 'w')
      set('dash', '[] 0', 'd')
    }
    const f = name('F', face.ps, u.font.ref)
    const put = (ids, px) => { // px = 글자 자리(글자 크기를 1로 볼 때)
      const t = times(times(m, [1, 0, 0, 1, x, y]), [sx, 0, got.slant ? 0.25 : 0, -1, px * size * sx, 0])
      return `${t.map((v) => +v.toFixed(4)).join(' ')} Tm <${ids}> Tj`
    }
    const here = times(m, [1, 0, 0, 1, x, y])
    const wide = Math.hypot(m[0], m[1])
    const gap = last && last.up === up && Math.abs(last.y - here[5]) < size * 0.3 ? here[4] - last.x : 0
    const bits = []
    if (gap > size * wide * 0.13 && gap < size * wide * 40 && face.font.hasGlyphForCodePoint(32)) {
      const s = code(' ')
      bits.push(`3 Tr ${[gap / (s.wide * size || 1), 0, 0, -1, last.x, here[5]].map((v) => +v.toFixed(4)).join(' ')} Tm <${s.ids.join('')}> Tj`)
    }
    bits.push(`${mode} Tr`)
    if (c.ids.length === 1) bits.push(put(c.ids[0], 0))
    else {
      let go = 0
      c.ids.forEach((id, i) => { const q = c.pos[i]; bits.push(put(id, (go + q.xOffset) / face.font.unitsPerEm)); go += q.xAdvance })
    }
    out.push(`BT ${f} ${num(size)} Tf ${bits.join(' ')} ET`)
    last = { x: here[4] + long * wide, y: here[5], up }
  }

  const walk = async (n, op, chain, from) => { // from = 바깥 묶음에서 물려받은 것
    const a = { ...from, ...n.a }
    if (n.tag === 'defs' || n.tag === 'clipPath' || n.tag === 'style' || n.tag === 'title') return
    if (shape[n.tag]) {
      const ops = shape[n.tag](a)
      if (!ops.length) return
      const own = a.transform || a['clip-path']
      if (own) { save(); if (a.transform) cm(matrix(a.transform)); cut(a) }
      const g = defs.get(url(a.fill))
      let look = a
      if (g && /^(linear|radial)Gradient$/.test(g.tag) && !a.filter) {
        const clear = op * +(a.opacity ?? 1) * +(a['fill-opacity'] ?? 1)
        if (clear !== 1 || now.gs) alpha(clear)
        blend(g, ops)
        look = { ...a, fill: 'none' }
      }
      const end = paint(look, op)
      if (end !== 'n') out.push(...ops, end)
      if (own) back()
      return
    }
    if (n.tag === 'text') return letters(n, a, op, chain.at(-1) || null)
    if (n.tag === 'image') {
      const img = await picture(a.href || a['xlink:href'] || '')
      let [x, y, w, h] = n4(a, 'x', 'y', 'width', 'height')
      if (a.preserveAspectRatio && a.preserveAspectRatio !== 'none') {
        const k = Math.min(w / img.width, h / img.height)
        ;[x, y, w, h] = [x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k]
      }
      save()
      if (a.transform) cm(matrix(a.transform))
      cut(a)
      if (op !== 1 || a.opacity !== undefined) alpha(op * (a.opacity === undefined ? 1 : +a.opacity))
      out.push(`${[w, 0, 0, -h, x, y + h].map(num).join(' ')} cm ${name('X', img.ref.toString(), img.ref)} Do`)
      return back()
    }
    if (n.tag === 'g' || n.tag === 'svg' || n.tag === 'a') {
      if (a.filter || a.mask) throw new Hard()
      save()
      if (n.tag === 'svg' && n !== svg) {
        const [x, y, w, h] = n4(a, 'x', 'y', 'width', 'height')
        out.push(`${[x, y, w, h].map(num).join(' ')} re W n`)
        const v = (a.viewBox || `0 0 ${w} ${h}`).split(/[\s,]+/).map(Number)
        if (!v[2] || !v[3]) return back()
        const [kx, ky] = a.preserveAspectRatio === 'none' ? [w / v[2], h / v[3]] : [Math.min(w / v[2], h / v[3]), Math.min(w / v[2], h / v[3])]
        cm([kx, 0, 0, ky, x + (w - v[2] * kx) / 2 - v[0] * kx, y + (h - v[3] * ky) / 2 - v[1] * ky])
      }
      if (a.transform) cm(matrix(a.transform))
      cut(a)
      const deep = op * (a.opacity === undefined ? 1 : +a.opacity)
      await all(n.kids, deep, [...chain, n], Object.fromEntries(GIVE.filter((k) => a[k] !== undefined).map((k) => [k, a[k]])))
      return back()
    }
    throw new Hard()
  }
  // 차례로 옮긴다. 막히는 것은 거기까지 쓴 것을 버리고 그림으로 넣는다. 나란히 막힌 것은 한 장으로 모은다
  const all = async (list, op, chain, from) => {
    let wait = [] // 그림으로 넣을 것
    for (const n of list) {
      const start = out.length
      const [deep, was, spot, end] = [stack.length, { ...now }, at, last]
      try {
        await walk(n, op, chain, from)
      } catch (e) {
        if (!(e instanceof Hard) && e.message !== 'SVG') throw e
        out.length = start
        stack.length = deep
        now = was
        at = spot
        last = end
        wait.push(n)
        continue
      }
      if (!wait.length || out.length === start) continue
      const own = out.splice(start) // 그림이 먼저 깔려야 한다
      const then = now
      now = was
      await place(wait, chain)
      now = then
      out.push(...own)
      wait = []
    }
    if (wait.length) await place(wait, chain)
  }
  const place = async (list, chain) => {
    const heads = chain.map((c) => src.slice(c.from, c.head)).join('')
    const tails = chain.map((c) => `</${c.tag}>`).reverse().join('')
    const shared = svg.kids.filter((k) => k.tag === 'defs').map((k) => src.slice(k.from, k.to)).join('')
    const shot = await shoot(src.slice(svg.from, svg.head) + shared + heads + list.map((n) => src.slice(n.from, n.to)).join('') + tails + '</svg>', W, H)
    if (!shot) return
    stats.shot++
    const img = await doc.embedPng(shot.png)
    // 쪽 기준 자리로 놓는다: 지금까지의 자리 바꿈을 거꾸로 푼다
    const m = at
    const det = m[0] * m[3] - m[1] * m[2]
    if (!det) return
    save()
    if (now.gs) alpha(1)
    cm([m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det])
    out.push(`${[shot.w, 0, 0, -shot.h, shot.x, shot.y + shot.h].map(num).join(' ')} cm ${name('X', 's' + stats.shot, img.ref)} Do`)
    back()
  }
  await all(svg.kids, 1, [], {})
  if (shades.size) p.node.Resources().set(PDFName.of('Shading'), doc.context.obj(Object.fromEntries(shades)))
  p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(out.join('\n'))))
}
