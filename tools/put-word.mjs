// 워드 편집기를 dist-word 에 담는다. node tools/put-word.mjs <onlyoffice-editor.zip 을 푼 폴더> <x2t.zip 을 푼 폴더>
// 받는 곳: https://github.com/cryptpad/onlyoffice-editor/releases (v9.3.2+3), https://github.com/cryptpad/onlyoffice-x2t-wasm/releases (v9.3.2+4)
// 우리가 바꾸는 것은 일곱: 글꼴표(word/fonts.js 가 만든다), 바깥 일꾼 등록 끄기, 창 이름, 한국어 낱말 몇 개, 글을 붙일 때 그림 남기기, 옛 양식 칸을 함께 고칠 때 멈추는 것, 문서 편집에 안 쓰는 파일 빼기
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { buildSync } from 'esbuild'
import { faces } from '../word/ttf.js'

const [oo, x2t] = process.argv.slice(2)
const to = 'dist-word'
const tmp = to + '/p'
fs.rmSync(to, { recursive: true, force: true })
fs.mkdirSync(tmp + '/fonts/fonts', { recursive: true })

const DOC = 'web-apps/apps/documenteditor/main/'
const SHEET = 'web-apps/apps/spreadsheeteditor/main/' // 차트의 숫자를 고치는 작은 표
const TAKE = [
  ...['index.html', 'app.js', 'code.js', 'locale/ko.json', 'locale/en.json', ...['css', 'img', 'numbering', 'symboltable', 'watermark'].map((d) => 'resources/' + d)].map((f) => DOC + f),
  ...['index_internal.html', 'app.js', 'code.js', 'locale/ko.json', 'locale/en.json', 'resources/css', 'resources/img', 'resources/formula-lang/ko.json', 'resources/formula-lang/ko_desc.json', 'resources/formula-lang/en.json', 'resources/formula-lang/en_desc.json'].map((f) => SHEET + f), 'sdkjs/cell',
  'web-apps/apps/api/documents/api.js', 'web-apps/apps/api/documents/api-orig.js', 'web-apps/apps/common/main/resources/img', 'web-apps/apps/common/main/resources/alphabetletters',
  ...['requirejs/require.js', 'xregexp/xregexp-all-min.js', 'socketio/socket.io.min.js', 'es6-promise', 'fetch', 'jquery', 'underscore'].map((f) => 'web-apps/vendor/' + f),
  'sdkjs/word/sdk-all-min.js', 'sdkjs/word/sdk-all.js', 'sdkjs/vendor',
  ...['Charts', 'Drawings', 'Images', 'SmartArts', 'hash', 'libfont/engine/fonts.js', 'libfont/engine/fonts.wasm', 'zlib/engine', 'device_scale.js'].map((f) => 'sdkjs/common/' + f),
]
for (const f of TAKE) fs.cpSync(path.join(oo, f), `${tmp}/${f}`, { recursive: true, filter: (s) => !/\.(map|br|gz)$|ie\.js$/.test(s) })
const change = (f, was, now) => {
  const s = fs.readFileSync(`${tmp}/${f}`, 'utf8')
  if (s.split(was).length !== 2) throw new Error(f + ' 에서 바꿀 자리를 찾지 못했습니다: ' + was)
  fs.writeFileSync(`${tmp}/${f}`, s.replace(was, now))
}
change(DOC + 'index.html', '"serviceWorker"in navigator', 'false')
// 붙인 글의 그림을 모두 빼던 것을, 인터넷 주소의 그림만 빼게 한다(host.js)
change('sdkjs/word/sdk-all.js', 'var _html_without_images=_html_format.replace(/<img[^>]+>/g,"");if(!_html_without_images&&_html_format){this.PasteFlag=false;g_clipboardBase.Paste_End();return false}_html_format=_html_without_images;',
  'if(_html_format){_html_format=parent.hgPaste(_html_format,_clipboard.files);if(!_html_format&&!_clipboard.files.length){this.PasteFlag=false;g_clipboardBase.Paste_End();return false}}')
// 함께 쓸 때 보내는 글에서, 옛 양식 칸(체크·목록·글 칸)을 쓰는 쪽과 읽는 쪽이 달라 그 칸을 고치면 받는 사람의 편집기가 멈췄다(원본의 잘못)
const FF = 'if(ffData&64)ffData.helpText=FFDataText.fromBinary(reader);if(ffData&128)ffData.label=reader.GetLong();if(ffData&256)ffData.name=reader.GetString2();if(ffData&512)ffData.statusText=FFDataText.fromBinary(reader);if(ffData&1024)ffData.tabIndex=reader.GetLong();if(ffData&2048)'
change('sdkjs/word/sdk-all.js', FF, FF.replaceAll('if(ffData&', 'if(flags&'))
change('sdkjs/word/sdk-all.js', 'var ddList=new DDList;var flags=reader.GetBool();', 'var ddList=new DDList;var flags=reader.GetLong();')
change('sdkjs/word/sdk-all.js', 'new TextInput;var flags=reader.GetByte();', 'new TextInput;var flags=reader.GetLong();')
// 차트의 숫자를 고치는 표의 화면에 단추 그림이 빠져 있다
change(SHEET + 'index_internal.html', '<div class="inlined-svg"></div>', () => `<div class="inlined-svg">${fs.readFileSync(`${oo}/${SHEET}resources/img/toolbar/icons.svg`, 'utf8')}</div>`)
change(DOC + 'index.html', '<title>ONLYOFFICE Document Editor</title>', '<title>워드</title>')
// 한국어 화면 글 가운데 뜻이 어긋난 것을 워드에서 쓰는 말로
const KO = {
  'DE.Views.Statusbar.pageIndexText': '{0} / {1}쪽', 'DE.Views.Statusbar.txtWordCount': '글자 수', 'DE.Views.Toolbar.tipIncFont': '글꼴 크기 크게', 'DE.Views.Toolbar.capImgWrapping': '텍스트 배치',
  'DE.Views.Toolbar.tipMarkers': '글머리 기호', 'DE.Views.Toolbar.textBold': '굵게', 'Common.Controllers.ReviewChanges.textBold': '굵게',
  'DE.Controllers.DocProtection.txtIsProtectedView': '보호된 문서라 볼 수만 있습니다', 'DE.Controllers.DocProtection.txtIsProtectedForms': '보호된 문서라 양식 칸만 작성할 수 있습니다', 'DE.Controllers.DocProtection.txtIsProtectedComment': '보호된 문서라 메모만 쓸 수 있습니다', 'DE.Controllers.DocProtection.txtIsProtectedTrack': '보호된 문서라 고친 곳이 모두 표시로 남습니다',
}
const ko = { ...JSON.parse(fs.readFileSync(`${tmp}/${DOC}locale/ko.json`, 'utf8')), ...KO }
const JOSA = { 을: '를', 이: '가', 은: '는', 과: '와' }
for (const k of Object.keys(ko)) ko[k] = ko[k].replaceAll('코멘트', '메모').replace(/테이블([을이은과](?![가-힣]))?/g, (_, j) => '표' + (JOSA[j] || ''))
fs.writeFileSync(`${tmp}/${DOC}locale/ko.json`, JSON.stringify(ko))
fs.writeFileSync(tmp + '/sdkjs/common/AllFonts.js', '(parent.hgFonts || parent.parent.hgFonts).give(window)\n')
// 켜질 때 찾지만 쓰지 않는 것. 없으면 오류가 남는다
fs.mkdirSync(tmp + '/sdkjs/common/spell/spell', { recursive: true })
fs.writeFileSync(tmp + '/sdkjs/common/spell/spell/spell.js', '// 맞춤법 검사는 쓰지 않는다\n')
fs.writeFileSync(tmp + '/themes.json', '{"themes":[]}\n')

// 글꼴: 나눠 줘도 되는 것만. 받은 묶음에는 마이크로소프트의 Calibri 와 모노타입의 Arial 이 들어 있어 쓰지 않는다
// also = 이 글꼴로 대신 보여 줄 이름. 이 PC 에 그 글꼴이 있으면 그것을 쓴다
const STYLE = ['-Regular', '-Bold', '-Italic', '-BoldItalic']
const FONTS = [
  ...[['Arimo', ['Arial']], ['Tinos', ['Times New Roman']], ['Cousine', ['Courier New']], ['Carlito', ['Calibri']], ['Caladea', ['Cambria']]].flatMap(([n, also]) => STYLE.map((s) => [`${oo}/fonts/fonts/${n}${s}.ttf`, also])),
  ...['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'opens___.ttf', 'Symbola717.ttf', 'komorebi-gothic.ttf'].map((f) => [`${oo}/fonts/fonts/${f}`, []]),
  [`${oo}/fonts/fonts/Asana-Math.otf`, ['Cambria Math']], [`${oo}/fonts/fonts/SymbolNeu.ttf`, ['Symbol']],
  ...['Regular', 'Bold'].flatMap((s) => [
    [`public/fonts/NanumGothic-${s}.ttf`, [['Malgun Gothic', '맑은 고딕'], ['Dotum', '돋움'], ['DotumChe', '돋움체'], ['Gulim', '굴림'], ['GulimChe', '굴림체'], ['HCR Dotum', '함초롬돋움']]],
    [`public/fonts/NanumMyeongjo-${s}.ttf`, [['Batang', '바탕'], ['BatangChe', '바탕체'], ['Gungsuh', '궁서'], ['GungsuhChe', '궁서체'], ['HCR Batang', '함초롬바탕'], ['HYSinMyeongJo-Medium', 'HY신명조']]],
  ]),
]
const list = []
for (const [f, also] of FONTS) {
  const b = fs.readFileSync(f)
  const [x] = await faces(async (o, n) => new DataView(b.buffer, b.byteOffset + o, Math.min(n, b.length - o)))
  if (/monotype|microsoft/i.test(x.legal.join())) throw new Error('나눠 줄 수 없는 글꼴: ' + f)
  const name = path.basename(f)
  fs.copyFileSync(f, `${tmp}/fonts/fonts/${name}`)
  const row = { ...x, legal: undefined, path: '/fonts/' + name }
  list.push(row, ...also.map((n) => (Array.isArray(n) ? { ...row, en: n[0], ko: n[1] } : { ...row, en: n, ko: '' })))
}
// 글꼴에 없는 글자를 그릴 글꼴의 표. 받은 것에서 뺀 글꼴은 남긴 것으로 바꾼다
const all = fs.readFileSync(path.join(oo, 'sdkjs/common/AllFonts.js'), 'utf8')
const names = [...all.match(/"__fonts_infos"\] = \[([\s\S]*?)\n\]/)[1].matchAll(/^\["([^"]+)"/gm)].map((m) => m[1])
const v = all.match(/"__fonts_ranges"\] = \[\s*([\d,\s]+?)\s*\]/)[1].split(',').map(Number)
const SWAP = { 'WenQuanYi Zen Hei Mono': 'komorebi gothic', Arial: 'Arimo', Calibri: 'Carlito' }
const have = new Set(list.map((x) => x.en))
const ranges = []
for (let i = 0; i < v.length; i += 3) {
  const n = SWAP[names[v[i + 2]]] || names[v[i + 2]]
  ranges.push([v[i], v[i + 1], have.has(n) ? n : 'DejaVu Sans'])
}
fs.writeFileSync(tmp + '/fonts.json', JSON.stringify({ list, ranges }))

// 형식을 바꾸는 부분. 클라우드플레어는 한 파일 25MiB 까지만 받아, 압축해 올리고 받는 쪽에서 푼다
fs.mkdirSync(tmp + '/x2t')
fs.copyFileSync(x2t + '/x2t.js', tmp + '/x2t/x2t.js')
fs.writeFileSync(tmp + '/x2t/x2t.wasmz', zlib.gzipSync(fs.readFileSync(x2t + '/x2t.wasm'), { level: 9 }))
for (const f of ['host.js', 'live.js', 'fonts.js', 'ttf.js']) fs.copyFileSync('word/' + f, `${tmp}/${f}`)
for (const f of ['emf.js', 'old.js']) buildSync({ entryPoints: ['word/' + f], outfile: `${tmp}/${f}`, bundle: true, format: 'esm', minify: true, platform: 'browser', logLevel: 'error' })
const EMF = 'node_modules/emf-converter/'
fs.writeFileSync(tmp + '/emf-converter.txt', fs.readFileSync(EMF + 'LICENSE', 'utf8') + '\n\n' + fs.readFileSync(EMF + 'THIRD_PARTY_NOTICES', 'utf8') + '\n\n===== fflate =====\n\n' + fs.readFileSync('node_modules/fflate/LICENSE', 'utf8'))
fs.copyFileSync('word/emf.js', tmp + '/emf-source.js')
buildSync({ entryPoints: ['word/old.js'], outfile: tmp + '/old-source.js', bundle: true, format: 'esm', external: ['fflate'], charset: 'utf8', logLevel: 'error' })
fs.copyFileSync('tools/put-word.mjs', tmp + '/put-word.mjs') // 사용 조건(AGPL)에 따라 우리가 바꾼 방법도 함께 준다

// 내용의 지문을 폴더 이름으로 쓴다. 판을 바꾸면 새로 받고, 아니면 받아 둔 것을 쓴다
const files = fs.readdirSync(tmp, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => fs.statSync(`${tmp}/${f}`).isFile()).sort()
const sum = crypto.createHash('sha256')
let size = 0
for (const f of files) {
  const b = fs.readFileSync(`${tmp}/${f}`)
  if (b.length > 26214400) throw new Error('25MiB 를 넘음: ' + f)
  size += b.length
  sum.update(f).update(b)
}
const id = 'p-' + sum.digest('hex').slice(0, 12)
fs.renameSync(tmp, `${to}/${id}`)
fs.writeFileSync(to + '/index.html', fs.readFileSync('word/index.html', 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <base href="./${id}/">`))
fs.writeFileSync(to + '/NOTICE.txt', fs.readFileSync('word/NOTICE.txt', 'utf8').replaceAll('{폴더}', id))
fs.copyFileSync(fs.existsSync('LICENSE') ? 'LICENSE' : '공개/LICENSE', to + '/LICENSE.txt')
fs.cpSync('public/404.html', to + '/404.html')
fs.writeFileSync(to + '/_headers', `/*
  Cache-Control: no-cache
  X-Robots-Tag: noindex
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; object-src 'none'; form-action 'none'; frame-ancestors 'self' https://www.hgdesk.kr https://hgdesk.kr https://hangyeol-desk.pages.dev https://*.hangyeol-desk.pages.dev http://localhost:*
/p-*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`)
console.log(`${files.length}개, ${(size / 1048576).toFixed(0)}MB, ${id}`)
