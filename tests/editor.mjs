// 시험할 때 편집기(hangyeol-desk-editor.pages.dev)를 인터넷 대신 이 PC 의 같은 파일에서 준다.
// 시험은 매번 빈 브라우저로 시작해 편집기를 7MB 씩 새로 받았고, 하루에 수백 번 돌려 그때 쓰던 구글의 무료 한도를 넘겼다(2026-12-29 4.3GB)
// REAL=1 이면 인터넷에서 받는다. 배포한 뒤 한 번 볼 때만 쓴다
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('../hwp-test/editor-site/public')
const trial = !!process.env.LIVE?.includes('//share.') // 올린 시험 주소는 올린 편집기까지 함께 본다
const real = !!process.env.REAL || trial
// 편집기는 함께 쓰기가 든 것(tools/put-editor.mjs 맨 위 줄), 글 읽는 엔진은 전자결재와 같은 것이다
if (!real && !fs.existsSync('dist-studio/index.html')) { console.log('함께 쓰기 편집기를 먼저 만들어 주세요: tools/put-editor.mjs. 만들지 않고 돌리려면 REAL=1 을 붙여 인터넷에서 받습니다'); process.exit(1) }
if (!real && !fs.existsSync(ROOT + '/engine/current.json')) { console.log('이 PC 에 편집기 파일이 없습니다: ' + ROOT + '. REAL=1 을 붙이면 인터넷에서 받습니다'); process.exit(1) }

export const EDITOR = (trial ? 'share' : 'room') + '.hangyeol-desk-editor.pages.dev'
export const WORD = 'word.hangyeol-desk-editor.pages.dev' // 워드 편집기(tools/put-word.mjs 가 만드는 dist-word)
export const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css', wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml', json: 'application/json', woff2: 'font/woff2' }
// 여기서 놓친 요청이 몰래 인터넷에서 받아 오지 못하게 그 주소를 막는다. 놓치면 시험이 틀린다
export const args = real ? [] : [`--host-resolver-rules=MAP ${EDITOR} ~NOTFOUND,MAP ${WORD} ~NOTFOUND`]
// 편집기 주소에 줄 답. true 면 인터넷으로 보낸다
export function editor(u) {
  if (real) return true
  const at = decodeURIComponent(u.pathname)
  const f = path.join(...(at.startsWith('/studio/') ? ['dist-studio', at.slice(8)] : [ROOT, at]), u.pathname.endsWith('/') ? 'index.html' : '')
  if (!fs.existsSync(f)) return { status: 404, body: '' }
  return { status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(f) }
}
// 워드 편집기 주소에 줄 답. 올릴 때와 같은 보안 규칙(CSP)을 붙인다
let csp
export function word(u) {
  const f = path.join('dist-word', decodeURIComponent(u.pathname), u.pathname.endsWith('/') ? 'index.html' : '')
  if (!fs.existsSync(f)) return { status: 404, body: '' }
  csp ||= fs.readFileSync('dist-word/_headers', 'utf8').match(/Content-Security-Policy: (.*)/)[1].trim()
  return { status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', headers: { 'Content-Security-Policy': csp }, body: fs.readFileSync(f) }
}
// 시험 창(ctx)이 두 주소를 이 PC 파일에서 받게 한다
export async function serve(ctx) {
  if (real) return
  await ctx.route(`https://${EDITOR}/**`, (r) => r.fulfill(editor(new URL(r.request().url()))))
  await ctx.route(`https://${WORD}/**`, (r) => r.fulfill(word(new URL(r.request().url()))))
}
