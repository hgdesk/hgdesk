// 이 PC 에 깔린 글꼴을 찾아 준다. 화면이 고르는 차례(글꼴 이름 목록 → 굵기)를 그대로 따른다
import fontkit from '@cantoo/fontkit'

const LAST = ['맑은 고딕', '바탕', 'Segoe UI Symbol', 'MS Gothic', 'Cambria Math', 'Segoe UI', 'Microsoft YaHei', 'Nirmala UI']
const GENERIC = { serif: '바탕', 'sans-serif': '맑은 고딕', monospace: '굴림체' }
// 연 글꼴. PDF 부품도 여기서 꺼내 쓴다(두 번 풀지 않게)
const opened = new Map()
export const kit = { create: (bytes, name) => opened.get(name) }
function unpack(bytes, c) {
  let font = fontkit.create(bytes, String.fromCharCode(...bytes.subarray(0, 4)) === 'ttcf' ? c.ps : undefined) // 묶음 파일이 아닌데 이름을 주면 못 연다
  if (c.vary) {
    font = font.getVariation({ wght: c.w })
    const make = font.createSubset.bind(font)
    font.createSubset = () => Object.assign(make(), { glyphEncoder: { encodeSimple: glyf } }) // 부품의 것은 고장 나 있다
  }
  const T = font.directory.tables
  font.colored = !!(T.COLR || T.CBLC || T.sbix) // 색 글자(이모지)
  // 작은 글자용 점 그림이 든 글꼴(바탕·굴림)은 부품이 테두리를 못 읽는다. 점 그림이 없는 것으로 알게 한다
  for (const t of ['EBLC', 'CBLC', 'COLR', 'sbix']) delete T[t]
  opened.set(c.ps, font)
  return font
}
// 굵기를 바꾼 글자의 테두리 → 글꼴 파일에 넣는 꼴(glyf)
function glyf(path) {
  const pts = []
  const ends = []
  for (const { command, args } of path.commands) {
    if (command === 'closePath') ends.push(pts.length - 1)
    for (let i = 0; i < args.length; i += 2) pts.push([Math.round(args[i]), Math.round(args[i + 1]), command === 'quadraticCurveTo' && !i ? 0 : 1])
  }
  if (!pts.length) return new Uint8Array(0)
  const size = 12 + ends.length * 2 + pts.length * 5
  const v = new DataView(new ArrayBuffer(size + (4 - size % 4) % 4))
  let at = 0
  const put = (n) => { v.setInt16(at, n); at += 2 }
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  for (const n of [ends.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), ...ends, 0]) put(n)
  for (const p of pts) v.setUint8(at++, p[2])
  for (const l of [xs, ys]) l.forEach((n, i) => put(n - (i ? l[i - 1] : 0)))
  return new Uint8Array(v.buffer)
}
const WEIGHT = { thin: 100, extralight: 200, light: 300, demilight: 350, semilight: 350, regular: 400, normal: 400, italic: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900, heavy: 900 }
const low = (t) => t.trim().toLowerCase()

// 글꼴 파일에서 이름(한글 이름까지)·굵기·기울임·넣어도 되는지를 읽는다. 묶음 파일(ttc)이면 그 안의 하나
async function card(f) {
  const b = await f.blob()
  const view = async (o, n) => new DataView(await b.slice(o, o + n).arrayBuffer())
  let h = await view(0, 12)
  let starts = [0]
  if (h.getUint32(0) === 0x74746366) {
    const n = h.getUint32(8)
    const l = await view(12, n * 4)
    starts = Array.from({ length: n }, (_, i) => l.getUint32(i * 4))
  }
  for (const s of starts) {
    h = await view(s, 12)
    const n = h.getUint16(4)
    const d = await view(s + 12, n * 16)
    const T = {}
    for (let i = 0; i < n; i++) T[String.fromCharCode(...[0, 1, 2, 3].map((k) => d.getUint8(i * 16 + k)))] = [d.getUint32(i * 16 + 8), d.getUint32(i * 16 + 12)]
    const v = await view(...T.name)
    const names = { 1: [], 4: [], 6: [], 16: [] }
    for (let i = 0, all = v.getUint16(2); i < all; i++) {
      const e = 6 + i * 12
      const id = v.getUint16(e + 6)
      if (v.getUint16(e) !== 3 || !names[id]) continue
      const o = v.getUint16(4) + v.getUint16(e + 10)
      let t = ''
      for (let k = 0; k < v.getUint16(e + 8); k += 2) t += String.fromCharCode(v.getUint16(o + k))
      names[id].push(low(t))
    }
    if (starts.length > 1 && !names[6].includes(low(f.postscriptName))) continue
    const os = T['OS/2'] && await view(T['OS/2'][0], 64)
    const no = os ? (os.getUint16(8) & 15) === 2 : false // 넣지 못하게 한 글꼴
    if (T.fvar) { // 한 파일이 굵기를 바꿔 가며 여러 글꼴 노릇을 한다. 굵기는 이름에서 안다
      const style = low(f.style).split(' ')
      const w = WEIGHT[style[0]]
      if (!w || (style[1] && style[1] !== 'italic')) return null
      return { ps: f.postscriptName, fam: [...new Set([...names[16], ...(names[16].length ? [] : names[1]), low(f.family)])], full: [low(f.fullName)], w, it: +style.includes('italic'), no, vary: true }
    }
    return { ps: f.postscriptName, fam: [...new Set([...names[1], ...names[16], low(f.family)])], full: names[4], w: os ? os.getUint16(4) : 400, it: os ? os.getUint16(62) & 1 : 0, no }
  }
  return null
}

// 깔린 글꼴 목록. 한글 이름을 읽는 데 몇 초 걸려 적어 두고, 글꼴이 늘거나 줄면 다시 읽는다
const KEEP = 'hgdesk-fonts'
async function cards(all, mark) {
  try {
    const old = JSON.parse(localStorage.getItem(KEEP))
    if (old.mark === mark) return old.list
  } catch { /* 처음 */ }
  const list = []
  const todo = [...all]
  await Promise.all([1, 2].map(async () => { // 글꼴이 모두 1GB 를 넘기도 해서 둘씩만 연다
    while (todo.length) { const c = await card(todo.shift()).catch(() => null); if (c) list.push(c) }
  }))
  try { localStorage.setItem(KEEP, JSON.stringify({ mark, list })) } catch { /* 다음에 또 읽는다 */ }
  return list
}

// CSS 가 굵기를 고르는 차례
const order = (w) => (a, b) => {
  const far = (x) => (w >= 400 && w <= 500 ? (x >= w && x <= 500 ? x - w : x < w ? 1000 + w - x : 2000 + x) : w < 400 ? (x <= w ? w - x : 1000 + x) : (x >= w ? x - w : 1000 + w - x))
  return far(a.w) - far(b.w)
}

// 글꼴을 못 보게 했을 때 대신 쓰는, 앱에 든 글꼴
const OURS = [['NanumMyeongjo', 'Regular', 400], ['NanumMyeongjo', 'Bold', 700], ['NanumGothic', 'Regular', 400], ['NanumGothic', 'Bold', 700]]
const ours = () => ({
  files: new Map(OURS.map(([n, s]) => [n + s, { blob: () => fetch(`/fonts/${n}-${s}.ttf`).then((r) => { if (!r.ok) throw new Error('FONT'); return r.blob() }) }])),
  list: OURS.map(([n, s, w]) => ({ ps: n + s, fam: n === 'NanumGothic' ? ['맑은 고딕', '굴림체'] : ['바탕'], full: [], w, it: 0 })),
})

// all = 이 PC 의 글꼴(queryLocalFonts). 비었으면 앱에 든 글꼴로.
// → { pick(이름 목록, 굵기, 기울임, 글자) → { face, bold, slant } 또는 null }
let last = null
export async function load(all) {
  const mark = all.map((f) => f.postscriptName).join()
  if (last?.mark !== mark) last = { mark, set: index(all.length ? { files: new Map(all.map((f) => [f.postscriptName, f])), list: (await cards(all, mark)).filter((c) => !c.no) } : ours()) }
  return last.set
}
function index({ files, list }) {
  const fam = new Map()
  const full = new Map()
  for (const c of list) {
    for (const n of c.fam) fam.set(n, [...(fam.get(n) || []), c])
    for (const n of c.full) if (!full.has(n)) full.set(n, c)
  }
  const faces = new Map() // 연 글꼴
  const open = (c) => {
    if (!faces.has(c.ps)) {
      faces.set(c.ps, files.get(c.ps).blob().then(async (b) => {
        const bytes = new Uint8Array(await b.arrayBuffer())
        const font = unpack(bytes, c)
        const o = font['OS/2']
        const [up, down] = !o ? [font.ascent, -font.descent] : o.fsSelection.useTypoMetrics ? [o.typoAscender, -o.typoDescender] : [o.winAscent, o.winDescent]
        return { ps: c.ps, w: c.w, it: c.it, bytes, font, mid: (up - down) / 2 / font.unitsPerEm } // mid = 글자 높이의 한가운데
      }).catch(() => null))
    }
    return faces.get(c.ps)
  }
  const lines = new Map()
  const line = (names, w, it) => { // 이름 목록 → 써 볼 글꼴들
    const key = names + '|' + w + '|' + it
    if (!lines.has(key)) {
      const got = []
      for (const raw of [...names.split(',').map((n) => low(n.replace(/['"]/g, ''))), ...LAST.map(low)]) {
        const n = GENERIC[raw] ? low(GENERIC[raw]) : raw
        const g = fam.get(n) || (full.has(n) ? [full.get(n)] : [])
        const best = [...g].sort((a, b) => (a.it !== it) - (b.it !== it) || order(w)(a, b))[0]
        if (best && !got.includes(best)) got.push(best)
      }
      lines.set(key, got)
    }
    return lines.get(key)
  }
  return {
    async pick(names, w, it, text) {
      const cp = [...text].map((c) => c.codePointAt(0))
      for (const c of line(names, w, it)) {
        const face = await open(c)
        if (face && cp.every((x) => face.font.hasGlyphForCodePoint(x))) return { face, bold: w >= 600 && face.w < 600, slant: it && !face.it }
      }
      return null
    },
  }
}
