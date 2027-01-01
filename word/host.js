// 워드 편집기(Euro-Office 의 CryptPad 브라우저판)를 한결데스크 화면 안에서 쓰게 잇는다.
// 앱과 다른 주소에 둔다. 문서에 나쁜 것이 들어 있어도 앱과 폴더에는 손대지 못한다. 문서는 이 창 안에서만 다루고 어디에도 보내지 않는다
// 앱 → { id, do, ... }, 여기 → { id, ok, ... } 또는 { id, err }. 창이 뜨면 { word: 'here' }, 준비되면 { word: 'ready' }, Ctrl+P 를 누르면 { word: 'print' }, Ctrl+S 는 { word: 'save' }, 고칠 때마다 { word: 'edit' }
import { give, ready, used } from './fonts.js'
import { together } from './live.js'

const APPS = /^(https:\/\/(www\.)?hgdesk\.kr|https:\/\/([\w-]+\.)?hangyeol-desk\.pages\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/
const ME = { id: '1', idOriginal: '1', username: '작성자', indexUser: 1, connectionId: 'c1', isCloseCoAuthoring: false, view: false }
const GHOST = { id: 'g', idOriginal: 'g', username: '', indexUser: 0, connectionId: 'g', isCloseCoAuthoring: false, view: false } // 편집기는 두 사람부터 함께 쓰기로 안다
const WAIT = 60000

window.hgFonts = { give }
const tell = (word) => parent.postMessage({ word }, '*')

// 파일 형식을 바꾸는 부분(x2t). 압축해 올린 것을 풀어 켠다
const x2t = new Promise((ok, no) => {
  Module.onRuntimeInitialized = ok
  Module.onAbort = no
  Module.instantiateWasm = (imports, done) => {
    fetch('./x2t/x2t.wasmz').then((r) => {
      if (!r.ok) throw new Error('LOAD')
      return WebAssembly.instantiateStreaming(new Response(r.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': 'application/wasm' } }), imports)
    }).then((r) => done(r.instance, r.module)).catch(no)
    return {}
  }
  document.head.append(Object.assign(document.createElement('script'), { src: new URL('./x2t/x2t.js', document.baseURI).href, onerror: no }))
})
x2t.catch(() => {})

const DIR = '/working'
function clear(dir) {
  for (const n of Module.FS.readdir(dir)) {
    if (n === '.' || n === '..') continue
    const p = dir + '/' + n
    if (Module.FS.isDir(Module.FS.stat(p).mode)) { clear(p); Module.FS.rmdir(p) } else Module.FS.unlink(p)
  }
}
// files = { 이름: 내용 } 함께 넣을 것. → { bytes, media: { 이름: 내용 } }
function convert(bytes, from, to, files = {}, more = '') {
  const F = Module.FS
  try { F.mkdir(DIR) } catch { clear(DIR) }
  for (const d of ['media', 'fonts', 'themes']) F.mkdir(DIR + '/' + d)
  F.writeFile(`${DIR}/in.${from}`, bytes)
  for (const [k, v] of Object.entries(files)) F.writeFile(DIR + '/' + k, v)
  F.writeFile(DIR + '/params.xml', `<?xml version="1.0" encoding="utf-8"?><TaskQueueDataConvert xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><m_sFileFrom>${DIR}/in.${from}</m_sFileFrom><m_sThemeDir>${DIR}/themes</m_sThemeDir><m_sFileTo>${DIR}/out.${to}</m_sFileTo>${more}<m_bIsNoBase64>false</m_bIsNoBase64></TaskQueueDataConvert>`)
  const code = Module.ccall('main1', 'number', ['string'], [DIR + '/params.xml'])
  if (code) throw new Error(code === 90 || code === 91 ? 'LOCKED' : 'BROKEN')
  const media = Object.fromEntries(F.readdir(DIR + '/media').filter((n) => n[0] !== '.').map((n) => [n, F.readFile(`${DIR}/media/${n}`)]))
  const out = F.readFile(`${DIR}/out.${to}`)
  clear(DIR)
  return { bytes: out, media }
}

// 파일 이름은 압축 안에도 글자 그대로 들어 있다. 벡터 그림이 있을 때만 바꾸는 부분을 받는다
async function plain(b) {
  const s = new TextDecoder('latin1').decode(b)
  return /\.[ew]m[fz]/i.test(s) ? (await import('./emf.js')).plain(b) : b
}

// 이름과 달리 속이 다른 형식인 파일이 있어 첫 글자들을 본다
const formOf = (name, b) => (b[0] === 0x50 && b[1] === 0x4B ? 'docx' : b[0] === 0x7B && b[1] === 0x5C ? 'rtf' : /\.docx$/i.test(name) ? 'docx' : 'doc')

// 문서에 적힌 글꼴 이름들. docx(zip) 안의 word/fontTable.xml 만 꺼내 본다
async function fontsIn(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let p = b.length - 22
  while (p > 0 && v.getUint32(p, true) !== 0x06054B50) p--
  const say = new TextDecoder()
  for (let n = v.getUint16(p + 10, true), at = v.getUint32(p + 16, true); n > 0; n--) {
    const len = v.getUint16(at + 28, true)
    if (say.decode(b.subarray(at + 46, at + 46 + len)) === 'word/fontTable.xml') {
      const o = v.getUint32(at + 42, true)
      const from = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true)
      const part = new Blob([b.subarray(from, from + v.getUint32(at + 20, true))]).stream()
      const xml = await new Response(v.getUint16(at + 10, true) ? part.pipeThrough(new DecompressionStream('deflate-raw')) : part).text()
      return [...xml.matchAll(/<w:(?:font|altName)\b[^>]*?w:(?:name|val)="([^"]*)"/g)].map((m) => m[1])
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
  }
  return []
}

let count = 0
let now = null // 지금 연 문서 { id: 몇 번째로 연 것, file: 연 docx, ed, media: { 그림 이름: 내용 }, at: { 그림 이름: 주소 }, more: 새로 넣은 그림 수, names: 글꼴 이름들, urls: 치울 주소들 }
const inside = () => document.querySelector('iframe[name=frameEditor]').contentWindow

// 보기에서 감추는 것: 메뉴, 도구, 왼쪽 단추, 아래 줄. 문서와 쪽 번호만 남긴다
const PLAIN = '#toolbar,#left-menu,#right-menu,#statusbar,.extra{display:none!important}'

// 고칠 때 감추는 것: 앱의 위 줄에 있는 것(파일·저장·인쇄), 서버가 있어야 되는 것(함께 편집·문서 견주기·다른 파일의 글 넣기), 쓰지 않는 것(맞춤법 언어·화면 색·정보)
const TRIM = [
  '#toolbar .ribtab:has([data-tab=file])', '#toolbar .extra>*', '#slot-btn-save', '#slot-btn-print', '#slot-btn-coauthmode', '#slot-btn-compare', '#slot-btn-combine', '#slot-btn-text-from-file',
  '#slot-btn-interface-theme', '#slot-btn-dark-document', '#left-btn-about', '#btn-cnt-lang', '#btn-doc-lang', '#btn-doc-spell', '#statusbar .el-lang',
].join() + '{display:none!important}'

// 문서를 누른 채 친 Ctrl+P 는 앱의 [인쇄]로, Ctrl+S 는 앱의 [저장]으로 넘긴다
const keys = (e) => {
  const what = { KeyP: 'print', KeyS: 'save' }[e.code]
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !what) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (!e.repeat && !e.shiftKey) tell(what)
}

// 넣거나 붙인 그림. 서버에 올리는 대신 이 창 안에 둔다. 워드가 모르는 형식은 PNG 로 바꾼다
const BIG = 8 * 1024 * 1024 // 함께 쓸 때는 그림도 고친 것과 함께 보낸다. 이보다 크면 서버가 받지 않으니 줄여서 넣는다
async function small(blob) {
  const m = await createImageBitmap(blob)
  for (let side = 3000; blob.size > BIG; side /= 1.5) { // 3000점이면 종이 가득 인쇄해도 또렷하다
    const k = Math.min(1, side / Math.max(m.width, m.height))
    const c = new OffscreenCanvas(Math.round(m.width * k), Math.round(m.height * k))
    const g = c.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(m, 0, 0, c.width, c.height)
    blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
  }
  return blob
}
const KINDS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp' }
async function pic(blob) {
  let kind = KINDS[blob.type]
  if (!kind) {
    const m = await createImageBitmap(blob)
    const c = new OffscreenCanvas(m.width, m.height)
    c.getContext('2d').drawImage(m, 0, 0)
    blob = await c.convertToBlob()
    kind = 'png'
  }
  if (now.live && blob.size > BIG) {
    blob = await small(blob)
    kind = 'jpg'
  }
  const name = `new${now.tag || ''}${++now.more}.${kind}`
  const url = URL.createObjectURL(blob)
  now.media[name] = new Uint8Array(await blob.arrayBuffer())
  now.at[name] = url
  now.urls.push(url)
  now.live?.media(name, now.media[name])
  return { name, path: 'media/' + name, url }
}
// 남이 넣은 그림
function has(name, bytes) {
  if (now.media[name]) return
  const url = URL.createObjectURL(new Blob([bytes]))
  now.media[name] = bytes
  now.at[name] = url
  now.urls.push(url)
  inside().AscCommon.g_oDocumentUrls.addUrls({ ['media/' + name]: url })
}
// 함께 쓰는 문서의 새 바탕. 편집기의 형식 그대로 그림과 함께 담는다
function pack() {
  const bin = new TextEncoder().encode(inside().Asc.editor.asc_nativeGetFile())
  const list = [['', bin], ...Object.entries(now.media)]
  const head = new TextEncoder().encode(JSON.stringify({ names: now.names, list: list.map(([n, b]) => [n, b.length]) }))
  const out = new Uint8Array(4 + head.length + list.reduce((n, [, b]) => n + b.length, 0))
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  let at = 4 + head.length
  for (const [, b] of list) { out.set(b, at); at += b.length }
  return out
}
async function unpack(b) {
  if (b[0] !== 0x1F || b[1] !== 0x8B) return null // 눌러 담은 것이 아니면 docx 다
  b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const n = new DataView(b.buffer).getUint32(0)
  const { names, list } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)))
  let at = 4 + n
  const all = list.map(([k, len]) => [k, b.slice(at, (at += len))])
  return { names, bin: all[0][1], media: Object.fromEntries(all.slice(1)) }
}
APP.AddImage = (done, fail) => {
  const f = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' })
  f.onchange = () => pic(f.files[0]).then(done, fail)
  f.click()
}
APP.UploadImageFiles = async (files, doc, user, jwt, done) => {
  const w = inside()
  try {
    const list = []
    for (const f of files) list.push(await pic(f))
    w.AscCommon.g_oDocumentUrls.addUrls(Object.fromEntries(list.map((x) => [x.path, x.url])))
    done(0, list.map((x) => x.url))
  } catch { done(w.Asc.c_oAscError.ID.UplImageExt) }
}
// 붙일 글에서 인터넷에 있는 그림을 뺀다. 그림만 복사한 것이면 글은 두고 그림 파일을 쓰게 빈 글을 준다
window.hgPaste = (html, files) => {
  const s = html.replace(/<img\b[^>]*\ssrc\s*=\s*["']?\s*(https?:)?\/\/[^>]*>/gi, '')
  const bare = !/<(img|table|hr)\b/i.test(s) && !s.replace(/<!--[^]*?-->|<(style|script|title|xml)\b[^]*?<\/\1>|<[^>]*>|&nbsp;|\s/gi, '')
  return bare && (files.length || s !== html) ? '' : s
}
// 붙인 글에 든 그림. 인터넷에 있는 그림은 받지 않는다
const pasted = async (p) => {
  if (now.at[p.replace(/^media\//, '')]) return { path: p, url: now.at[p.replace(/^media\//, '')] }
  try {
    if (/^(data|blob):/.test(p)) return await pic(await (await fetch(p)).blob())
  } catch { /* 아래로 */ }
  return { path: 'error', url: 'error' }
}

async function modern(data, old) {
  const { bytes } = convert(data, old, 'docx')
  if (old !== 'doc') return bytes
  try { return (await import('./old.js')).mend(data, bytes) } catch { return bytes }
}

// who = 메모와 고침 표시에 남길 이름
async function open({ name, bytes, edit, local, who, live }) {
  await x2t
  let data = new Uint8Array(bytes)
  const was = live && await unpack(data)
  const old = was ? 'docx' : formOf(name, data)
  if (old !== 'docx') data = await modern(data, old) // 옛 형식은 docx 를 거쳐야 열린다
  const names = was?.names || await fontsIn(data)
  await ready(local, names)
  const { bytes: bin, media } = was ? { bytes: was.bin, media: was.media } : convert(await plain(data), 'docx', 'bin')
  close()
  const urls = Object.fromEntries(Object.entries(media).map(([n, b]) => [n, URL.createObjectURL(new Blob([b]))]))
  const url = URL.createObjectURL(new Blob([bin]))
  const at = (p) => urls[p.replace(/^media\//, '')] || ''
  now = { id: ++count, file: data, media, names, at: urls, more: 0, urls: [url, ...Object.values(urls)] }
  const me = { ...ME, username: who || ME.username, view: !edit, ...(live && { indexUser: 1000 + Math.floor(Math.random() * 1e9) }) } // 함께 쓸 때는 새로 만드는 것의 이름이 남과 겹치지 않아야 한다
  await new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('LATE')), WAIT)
    const ed = new DocsAPI.DocEditor('ed', {
      documentType: 'word', width: '100%', height: '100%',
      document: { fileType: 'docx', key: 'k' + Date.now(), title: name, url, permissions: { edit, download: false, print: true, chat: false, protect: false } },
      editorConfig: {
        mode: edit ? 'edit' : 'view', lang: 'ko', region: 'ko-KR', user: { id: '1', name: me.username },
        customization: {
          compactHeader: true, chat: false, comments: edit, hideRightMenu: true, uiTheme: 'theme-classic-light', macros: false, plugins: false, help: false, feedback: false, about: false, autosave: false,
          features: { spellcheck: { mode: false, change: false }, featuresTips: false, tabBackground: { mode: 'toolbar', change: false }, tabStyle: { mode: 'line', change: false } },
          layout: { header: { editMode: false, save: false, user: false, users: false }, toolbar: { file: false, save: false, plugins: false, protect: false } },
        },
      },
      events: {
        onAppReady: () => { hold(inside()); ed.injectCSS(edit ? TRIM : PLAIN) },
        onDocumentReady: () => {
          clearTimeout(t)
          const w = inside()
          w.addEventListener('keydown', keys, true)
          w.onbeforeunload = null // 저장했는지는 앱이 안다
          if (live) {
            now.live = together({ w, say: (x) => parent.postMessage({ word: 'live', say: x }, '*'), put: has, pack, us: [me, GHOST] })
            now.tag = me.indexUser.toString(36) + '-'
          }
          if (edit) w.Asc.editor.asc_registerCallback('asc_onDocumentModifiedChanged', () => { if (w.Asc.editor.isDocumentModified()) tell('edit') })
          ok()
        },
        onError: (e) => { clearTimeout(t); no(new Error('OPEN ' + JSON.stringify(e.data))) },
      },
    })
    const say = (m) => setTimeout(() => ed.sendMessageToOO(m))
    ed.connectMockServer({
      getParticipants: () => ({ index: me.indexUser, list: live ? [me, GHOST] : [me] }),
      getInitialChanges: () => [],
      getImageURL: async (n) => at(n),
      onMessage(m) {
        if (m.type === 'isSaveLock') say({ type: 'saveLock', saveLock: false })
        else if (m.type === 'getLock') say({ type: 'getLock', locks: {} })
        else if (m.type === 'getMessages') say({ type: 'message' })
        else if (m.type === 'saveChanges') say({ type: 'unSaveLock', index: -1, time: Date.now() })
        else if (m.type === 'unLockDocument' && m.isSave) say({ type: 'unSaveLock', time: -1, index: -1 })
        else if (m.type === 'openDocument' && m.message.c === 'imgurls') Promise.all((m.message.data || []).map(pasted)).then((urls) => say({ type: 'documentOpen', data: { type: 'imgurls', status: 'ok', data: { urls, error: 0 } } }))
      },
    })
    now.ed = ed
  })
}
function close() {
  if (!now) return
  now.live?.end()
  now.ed?.destroyEditor()
  now.urls.forEach((u) => URL.revokeObjectURL(u))
  now = null
}

// 지금 연 문서를 PDF 로. 편집기가 쪽마다 그린 것을 받아 x2t 가 PDF 로 바꾼다
async function pdf() {
  const w = inside()
  const draw = await new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('LATE')), WAIT)
    APP.printPdf = (o, done) => { clearTimeout(t); done(); ok(o.data) }
    w.Asc.editor.asc_Print({})
  })
  const bin = new TextEncoder().encode(w.Asc.editor.asc_nativeGetFile())
  const files = { 'pdf.bin': draw, ...await used(w, now.names) }
  for (const [n, b] of Object.entries(now.media)) files['media/' + n] = b
  return { bytes: convert(bin, 'bin', 'pdf', files, `<m_sFontDir>${DIR}/fonts/</m_sFontDir>`).bytes }
}

// 지금 내용을 docx 로. doc = 몇 번째로 연 문서인지(앱이 다른 문서의 내용으로 잘못 알지 않게)
async function docx() {
  const bin = new TextEncoder().encode(inside().Asc.editor.asc_nativeGetFile())
  return { bytes: convert(bin, 'bin', 'docx', Object.fromEntries(Object.entries(now.media).map(([n, b]) => ['media/' + n, b]))).bytes, doc: now.id }
}
// 연 파일을 docx 로 바꾼 것. 편집기를 거치기 전의 것이라 덜 달라진다
const file = async () => ({ bytes: now.file.slice() })

// 저장할 파일이 열리는 파일인지
const check = async ({ bytes }) => { convert(await plain(new Uint8Array(bytes)), 'docx', 'bin') }
// 편집기는 문서를 열면 스스로 자판을 가져간다. 앱이 넘겨주거나 사람이 이 안을 누르기 전에는 막는다
let free = false
function hold(w) {
  free = false
  for (const o of [w, w.HTMLElement.prototype]) {
    const real = o.focus
    o.focus = function (...a) { if (free) real.apply(this, a) }
  }
  for (const e of ['pointerdown', 'focus']) w.addEventListener(e, () => { free = true }, true)
}
const focus = async () => { free = true; inside().focus(); inside().Asc.editor.asc_enableKeyEvents(true) }

// 함께 쓰기: 앱(src/공유/live.js)이 시킨 것
const live = async ({ method, params }) => ({ r: await now.live.DO[method](params || {}) })
// 함께 쓰는 문서의 바탕을 docx 로
const made = async ({ bytes }) => {
  const was = await unpack(new Uint8Array(bytes))
  return { bytes: was ? convert(was.bin, 'bin', 'docx', Object.fromEntries(Object.entries(was.media).map(([n, b]) => ['media/' + n, b]))).bytes : new Uint8Array(bytes).slice() }
}

const DO = { open, pdf, docx, file, check, focus, live, made, close: async () => close() }

addEventListener('message', async (e) => {
  if (e.source !== parent || !APPS.test(e.origin) || !DO[e.data?.do]) return
  const { id, do: what, ...q } = e.data
  const say = (m, give) => parent.postMessage({ id, ...m }, e.origin, give)
  try {
    const r = await DO[what](q)
    say({ ok: 1, ...r }, r?.bytes ? [r.bytes.buffer] : [])
  } catch (x) {
    say({ err: String(x?.message || x) })
  }
})
tell('here')
x2t.then(() => tell(window.DocsAPI ? 'ready' : 'failed'), () => tell('failed'))
