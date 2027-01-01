// 한글 편집기의 지금 판을 dist-editor 에 담는다. node tools/put-editor.mjs
// node tools/put-editor.mjs share = 함께 쓰기가 든 편집기(../rhwp-live)를 dist-studio 에 새로 만들고 dist-editor-share 에 담는다. 글 읽는 엔진은 같다
// 원본은 전자결재와 같이 쓰는 ../hwp-test/editor-site/public. 거기에는 옛 엔진이 여러 개 쌓여 있어 지금 판이 쓰는 것만 고른다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const share = process.argv[2] === 'share'
const from = path.resolve('../hwp-test/editor-site/public'), to = share ? 'dist-editor-share' : 'dist-editor'
const studio = share ? 'dist-studio' : from + '/studio'
if (share) {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--base', '/studio/', '--outDir', path.resolve(studio), '--emptyOutDir'], { cwd: '../rhwp-live/rhwp-studio', stdio: ['ignore', 'ignore', 'inherit'] })
  fs.rmSync(studio + '/fonts', { recursive: true, force: true }) // 저장소에는 다른 폴더를 가리키는 표시만 있다
  fs.cpSync(from + '/studio/fonts', studio + '/fonts', { recursive: true })
  fs.copyFileSync(from + '/studio/registerSW.js', studio + '/registerSW.js') // 편집기를 브라우저에 붙박아 두지 않게 고친 것(전자결재와 같다)
}
const all = fs.readdirSync(studio + '/assets')
const used = new Set()
// 첫 화면에서 시작해 이름이 나오는 파일을 따라간다
const todo = ['index.html', 'print.html']
while (todo.length) {
  const f = todo.pop()
  if (!/\.(html|js|css)$/.test(f)) continue
  const text = fs.readFileSync(`${studio}/${f}`, 'utf8')
  for (const n of all) if (!used.has(n) && text.includes(n)) { used.add(n); todo.push('assets/' + n) }
}
if (![...used].some((n) => /^rhwp_bg-.*\.wasm$/.test(n))) throw new Error('편집기 엔진을 찾지 못했습니다')

fs.rmSync(to, { recursive: true, force: true })
for (const n of fs.readdirSync(studio)) if (n !== 'assets') fs.cpSync(`${studio}/${n}`, `${to}/studio/${n}`, { recursive: true })
for (const n of used) fs.cpSync(`${studio}/assets/${n}`, `${to}/studio/assets/${n}`)
// 글 읽는 엔진. 이름이 고정된 옛 파일은 전자결재만 쓴다
const now = JSON.parse(fs.readFileSync(from + '/engine/current.json', 'utf8'))
for (const n of ['current.json', now.js, now.wasm]) fs.cpSync(`${from}/engine/${n}`, `${to}/engine/${n}`)
// 엔진을 만든 PC 의 사용자 이름이 오류 자리 표시로 들어 있다. 길이를 그대로 두고 지운다(put-gridcraft.mjs 와 같음)
const me = os.userInfo().username
for (const f of fs.readdirSync(to, { recursive: true }).filter((f) => f.endsWith('.wasm'))) {
  const b = fs.readFileSync(path.join(to, f))
  for (const slash of ['\\', '/']) {
    const word = Buffer.from(`Users${slash}${me}${slash}`)
    for (let i = b.indexOf(word); i >= 0; i = b.indexOf(word, i)) b.fill('x', i + 6, i + 6 + Buffer.byteLength(me))
  }
  fs.writeFileSync(path.join(to, f), b)
}
// 이것이 없으면 pages.dev 는 없는 파일에도 첫 화면을 대신 보낸다
fs.cpSync('public/404.html', to + '/404.html')
fs.writeFileSync(to + '/_headers', `/*
  Cache-Control: no-cache
  X-Robots-Tag: noindex
/studio/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
/engine/*
  Access-Control-Allow-Origin: *
/engine/v/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`)
const files = fs.readdirSync(to, { recursive: true }).map((f) => fs.statSync(path.join(to, f))).filter((s) => s.isFile())
console.log(`${files.length}개, ${(files.reduce((a, s) => a + s.size, 0) / 1048576).toFixed(0)}MB, 엔진 ${now.wasm}, 편집기 ${[...used].filter((n) => /^(index|rhwp_bg)-/.test(n)).join(' ')}`)
