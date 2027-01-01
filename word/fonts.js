// 편집기에 줄 글꼴 목록을 만든다: 함께 올려 둔 글꼴(fonts.json) + 이 PC 에 깔린 글꼴.
// 편집기의 글꼴표(AllFonts.js) 자리에서 부른다. 글꼴 파일은 쓰일 때 하나씩 읽는다
import { faces } from './ttf.js'

const KEEP = 'hgword-fonts'
// 한국어 글꼴로 그릴 자리: 화살표, 도형, 낫표, 한글, 전각 글자. 맑은 고딕이 있으면 원문자와 단위(㎡)까지
const HANGUL = [[0x1100, 0x11FF], [0x2190, 0x2199], [0x21D2, 0x21D2], [0x21D4, 0x21D4], [0x25A0, 0x25A1], [0x25A3, 0x25A9], [0x25B2, 0x25B3], [0x25B6, 0x25B7], [0x25BC, 0x25BD], [0x25C0, 0x25C1], [0x25C6, 0x25C8],
  [0x25CB, 0x25CC], [0x25CE, 0x25D1], [0x2605, 0x2606], [0x3001, 0x3003], [0x3008, 0x3011], [0x3013, 0x3015], [0x3130, 0x318F], [0xA960, 0xA97F], [0xAC00, 0xD7FF], [0xFF01, 0xFF5E]]
const MALGUN = [[0x2460, 0x246E], [0x3200, 0x321E], [0x3260, 0x327F], [0x3380, 0x3384], [0x3388, 0x33CA]]
// 문서마다 쓸 만한 것. 처음에는 이것과 그 문서가 쓰는 글꼴만 읽고, 나머지는 뒤에서 읽는다
const CORE = ['Malgun Gothic', 'Batang', 'Dotum', 'Gulim', 'Arial', 'Times New Roman', 'Calibri', 'Cambria', 'Cambria Math', 'Symbol', 'Courier New']
// 문서에 한글 이름으로 적힌 글꼴의 영어 이름
const KO = {
  '맑은 고딕': 'Malgun Gothic', 바탕: 'Batang', 바탕체: 'BatangChe', 돋움: 'Dotum', 돋움체: 'DotumChe', 굴림: 'Gulim', 굴림체: 'GulimChe', 궁서: 'Gungsuh', 궁서체: 'GungsuhChe', 새굴림: 'New Gulim',
  함초롬바탕: 'HCR Batang', 함초롬돋움: 'HCR Dotum', 한컴바탕: 'Haansoft Batang', 한컴돋움: 'Haansoft Dotum', 나눔고딕: 'NanumGothic', 나눔명조: 'NanumMyeongjo', 나눔바른고딕: 'NanumBarunGothic', 나눔스퀘어: 'NanumSquare',
  HY견고딕: 'HYGothic-Extra', HY견명조: 'HYMyeongJo-Extra', HY중고딕: 'HYGothic-Medium', HY신명조: 'HYSinMyeongJo-Medium', HY헤드라인M: 'HYHeadLine-Medium', HY그래픽M: 'HYGraphic-Medium',
}
const low = (t) => t.trim().toLowerCase()
let ours = null // { list, ranges } 함께 올려 둔 것
let files = [] // 이 PC 의 글꼴(queryLocalFonts)
let known = null // 읽은 것: 글꼴 번호(ps) → 기록. 못 읽은 것은 0
let mine = [] // 이번 문서에 줄 이 PC 의 글꼴
// 크롬은 읽은 파일을 바로 치우지 않는다. 글꼴 400개를 이어 읽으면 1.7GB 가 쌓여 그 사이 문서를 못 열 수 있다. 치운 것을 세어 가며 읽는다
let held = 0
const gone = new FinalizationRegistry((size) => { held -= size })
const MUCH = 300e6

async function read(todo, lanes, slow) {
  const left = todo.filter((f) => !known.has(f.postscriptName))
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let f = left.shift(); f; f = left.shift()) {
      for (let i = 0; slow && held > MUCH && i < 40; i++) await new Promise((r) => { setTimeout(r, 500) })
      const b = await f.blob().catch(() => null) // 파일을 통째로 읽어 큰 것은 오래 걸린다
      if (b) { held += b.size; gone.register(b, b.size) }
      const all = b ? await faces(async (o, k) => new DataView(await b.slice(o, o + k).arrayBuffer())).catch(() => []) : []
      const x = all.find((q) => low(q.ps) === low(f.postscriptName))
      known.set(f.postscriptName, x?.en ? { ...x, legal: undefined } : 0)
      if (known.size % 50 === 0) keep()
    }
  }))
  keep()
}
// 보기 창과 고치기 창이 함께 쓴다. 다른 창이 읽어 둔 것을 지우지 않게 합쳐 적는다
const load = () => { try { for (const [k, v] of JSON.parse(localStorage.getItem(KEEP)) || []) if (!known.has(k)) known.set(k, v) } catch { /* 처음부터 읽는다 */ } }
const keep = () => { load(); try { localStorage.setItem(KEEP, JSON.stringify([...known])) } catch { /* 다음에 또 읽는다 */ } }

// names = 문서가 쓰는 글꼴 이름. 글꼴을 못 보게 했으면 함께 올려 둔 것만 쓴다
async function look(names) {
  known ||= new Map()
  load()
  const first = !files.length
  if (first) files = await self.queryLocalFonts().catch(() => [])
  const want = new Set([...CORE, ...names].map((n) => low(KO[n] || n)))
  await read(files.filter((f) => [f.family, f.fullName, f.postscriptName].some((n) => want.has(low(n)))), 3)
  mine = files.flatMap((f, n) => (known.get(f.postscriptName) ? [{ ...known.get(f.postscriptName), path: '/local/' + n }] : []))
  if (first) setTimeout(() => navigator.locks.request(KEEP, () => { load(); return read(files, 1, true) }), 3000) // 한 창씩만. 다음 창은 앞 창이 읽어 둔 것을 쓴다
}

export const ready = (local, names) => Promise.all([
  ours || fetch('./fonts.json').then((r) => { if (!r.ok) throw new Error('LOAD'); return r.json() }).then((r) => { ours = r }),
  local && look(names),
])

// 글꼴 하나의 기록. 편집기가 이름이 없는 글꼴 대신 쓸 것을 고를 때 본다
function record(x) {
  const say = new TextEncoder()
  const out = []
  const i32 = (n) => out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255)
  const text = (s) => { const b = say.encode(s); i32(b.length); out.push(...b) }
  text(x.en)
  const also = [x.ko, ...(x.also || [])].filter((n) => n && n !== x.en)
  i32(also.length)
  also.forEach(text)
  text(x.path)
  for (const n of [x.i, x.it, x.bold, x.mono, 10]) i32(n)
  out.push(...x.pan)
  x.sets.forEach(i32)
  x.nums.forEach((n) => out.push(n & 255, (n >> 8) & 255))
  const all = new Uint8Array(out.length + 4)
  new DataView(all.buffer).setInt32(0, all.length, true)
  all.set(out, 4)
  return all
}

// 편집기 창에 글꼴표를 넣고, 이 PC 의 글꼴 파일은 여기서 내주게 한다
export function give(w) {
  const own = new Set(mine.map((x) => x.en))
  const list = [...ours.list.filter((x) => !own.has(x.en)), ...mine]
  const paths = [...new Set(list.map((x) => x.path))]
  const infos = new Map() // 이름 → [이름, 보통 파일, 차례, 기운 것, 차례, 굵은 것, 차례, 굵고 기운 것, 차례]
  for (const x of list) {
    if (!infos.has(x.en)) infos.set(x.en, [x.en, -1, -1, -1, -1, -1, -1, -1, -1])
    const at = 1 + x.it * 2 + x.bold * 4
    const row = infos.get(x.en)
    if (row[at] < 0) { row[at] = paths.indexOf(x.path); row[at + 1] = x.i }
  }
  const names = [...infos.keys()]
  const han = names.indexOf(own.has('Malgun Gothic') ? 'Malgun Gothic' : 'NanumGothic')
  const korean = own.has('Malgun Gothic') ? [...HANGUL, ...MALGUN].sort((a, b) => a[0] - b[0]) : HANGUL
  const ranges = []
  const put = (a, b, f) => { if (a <= b) ranges.push(a, b, f) }
  for (const [a, b, name] of ours.ranges) { // 글꼴에 없는 글자를 그릴 글꼴. 한글 자리는 맑은 고딕이나 나눔고딕으로
    let at = a
    for (const [s, e] of korean) {
      if (e < at || s > b) continue
      put(at, s - 1, names.indexOf(name))
      put(Math.max(at, s), Math.min(b, e), han)
      at = e + 1
    }
    put(at, b, names.indexOf(name))
  }
  const rows = list.map(record)
  const bin = new Uint8Array(4 + rows.reduce((n, r) => n + r.length, 0))
  new DataView(bin.buffer).setInt32(0, rows.length, true)
  let at = 4
  for (const r of rows) { bin.set(r, at); at += r.length }
  let text = ''
  for (let i = 0; i < bin.length; i += 0x8000) text += String.fromCharCode(...bin.subarray(i, i + 0x8000))
  Object.assign(w, { __all_fonts_js_version__: 2, __fonts_files: paths, __fonts_infos: [...infos.values()], __fonts_ranges: ranges, g_fonts_selection_bin: btoa(text) })

  const X = w.XMLHttpRequest.prototype
  const [open, send] = [X.open, X.send]
  X.open = function (how, url, ...more) {
    this.local = /\/local\/(\d+)$/.exec(url)?.[1]
    if (!this.local) open.call(this, how, url, ...more)
  }
  X.send = function (...a) {
    if (!this.local) return send.apply(this, a)
    return files[this.local].blob().then((b) => {
      const url = URL.createObjectURL(b)
      this.addEventListener('loadend', () => URL.revokeObjectURL(url))
      open.call(this, 'GET', url, true)
      this.responseType = 'arraybuffer'
      send.call(this)
    }, () => this.onerror())
  }
}

const bytesOf = async (path) => new Uint8Array(await (path.startsWith('/local/') ? await files[path.slice(7)].blob() : await fetch('./fonts' + path)).arrayBuffer())

// 글꼴 파일 끝에 이름표를 새로 달아 다른 이름의 글꼴로 만든다. PDF 를 만드는 쪽은 이름으로만 글꼴을 찾는다
function rename(b, name) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const ids = [[1, name], [4, name], [6, name.replace(/\s/g, '')]]
  const text = ids.map(([, t]) => Uint8Array.from([...t].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255])))
  const size = 6 + ids.length * 12 + text.reduce((n, t) => n + t.length, 0)
  const from = (b.length + 3) & ~3
  const out = new Uint8Array(from + size)
  out.set(b)
  const o = new DataView(out.buffer)
  const head = [0, ids.length, 6 + ids.length * 12]
  head.forEach((n, i) => o.setUint16(from + i * 2, n))
  let at = 0
  ids.forEach(([id], i) => {
    [3, 1, 0x409, id, text[i].length, at].forEach((n, k) => o.setUint16(from + 6 + i * 12 + k * 2, n))
    out.set(text[i], from + head[2] + at)
    at += text[i].length
  })
  for (let i = 0; i < v.getUint16(4); i++) {
    const p = 12 + i * 16
    if (v.getUint32(p) === 0x6E616D65) { o.setUint32(p + 8, from); o.setUint32(p + 12, size) }
  }
  return out
}
// 편집기가 지금까지 읽은 글꼴 파일 { 'fonts/번호': 내용 }. 다른 이름으로 대신 보여 준 것은 그 이름으로도 넣는다. names = 문서가 쓰는 글꼴 이름
export async function used(w, names) {
  const say = new Set(names.flatMap((n) => [low(n), low(KO[n] || n)]))
  const out = {}
  for (const path of w.AscFonts.g_font_files.filter((f) => f.GetStatus() === 0).map((f) => f.GetID())) {
    const b = await bytesOf(path)
    const own = ours.list.filter((x) => x.path === path)
    out['fonts/' + Object.keys(out).length] = b
    for (const x of own.slice(1)) if (!mine.some((m) => m.en === x.en) && (!names.length || [x.en, x.ko].some((n) => say.has(low(n))))) out['fonts/' + Object.keys(out).length] = rename(b, x.en)
  }
  return out
}
