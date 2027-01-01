// 화면 시험이 같이 쓰는 준비: 크롬을 켜고, 가짜 문서를 브라우저 안 폴더(OPFS)에 넣고, 폴더 고르기가 그것을 돌려주게 한다
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { args, EDITOR, serve, WORD } from './editor.mjs'
import { room } from './room.mjs'

const FAKE = process.env.FAKE
if (!FAKE) { console.log('FAKE 폴더를 정해 주세요'); process.exit(1) }
export const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number)
const OUT = 'tests/out'
fs.mkdirSync(OUT, { recursive: true })
// 앱을 이 PC 의 공유 서버와 함께 띄운다. SHARE = 줄인 한도({"away":"3e3"})
export const api = await room(process.env.SHARE?.startsWith('{') ? JSON.parse(process.env.SHARE) : {})
const server = await preview({ preview: { port: 0, strictPort: false, proxy: { '/api': { target: api.url, ws: true } } }, logLevel: 'error' })
const url = process.env.LIVE || server.resolvedUrls.local[0] // LIVE = 올린 주소에서 눌러 보기
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...args, ...(process.env.DPR ? [`--force-device-scale-factor=${process.env.DPR}`, `--window-size=${W},${H}`] : []), ...(process.env.EXCEL ? ['--use-angle=d3d11', '--enable-gpu'] : [])] }) // 엑셀 보기는 그래픽카드로 그린다
setTimeout(() => { console.log('시간 넘음'); process.exit(1) }, 70000)
// 모니터로 들어가는 움직임은 건너뛴다. ENTER = 1 이면 그대로 둔다(tests/enter.mjs)
const quick = process.env.ENTER ? {} : { reducedMotion: 'reduce' }
const ctx = await browser.newContext({ viewport: process.env.DPR ? null : { width: W, height: H }, ...quick }) // DPR=1.25 : 윈도우 배율 125%. deviceScaleFactor 로 흉내 내면 엑셀 캔버스 크기가 안 따라간다
await serve(ctx)
export const page = await ctx.newPage()
// 다른 사람: 폴더도 기억도 없는 새 브라우저
export async function other(opt = {}) {
  const c = await browser.newContext({ viewport: { width: W, height: H }, acceptDownloads: true, ...quick, ...opt })
  await serve(c)
  const p = await c.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push('다른 사람: ' + e.message))
  await p.goto(url)
  return p
}

page.setDefaultTimeout(8000)
export const errors = []
export const outside = []
const SHARED = process.argv[1].endsWith('share.mjs')
let sent = 0
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error' && page.url().startsWith(m.location().url?.slice(0, 20) || '-')) errors.push(m.text()) })
page.on('request', (r) => {
  const h = new URL(r.url())
  if (/^(http|ws)/.test(h.protocol) && !['localhost', new URL(url).hostname, EDITOR, WORD, 'cdn.jsdelivr.net'].includes(h.hostname)) outside.push(r.url())
  if (r.method() !== 'GET' && !(SHARED && h.origin === new URL(url).origin && h.pathname.startsWith('/api/rooms/'))) sent++ // 공유는 우리 서버로만 보낸다
})
let bad = 0
export const ok = (name, v, more = '') => { if (!v) bad++; console.log((v ? '맞음  ' : '틀림  ') + name, more) }
// 앱 확인창에 답한다. fn(글) 이 참이면 하는 단추, 아니면 그만두는 단추를 누른다
export async function onSure(fn, p = page) {
  await p.exposeFunction('__sure', fn)
  const watch = () => setInterval(async () => {
    const d = document.querySelector('dialog[role=alertdialog][open]:not([data-seen])')
    if (!d) return
    d.dataset.seen = 1
    const yes = await window.__sure('confirm:' + d.querySelector('h2').textContent + ' ' + (d.querySelector('p')?.textContent || ''))
    d.querySelector('.act').children[yes ? 1 : 0].click()
  }, 30)
  await p.addInitScript(watch)
  await p.evaluate(watch)
}
// [더 보기] 안의 것을 누른다
export async function more(name, p = page) {
  await p.getByRole('button', { name: '더 보기', exact: true }).click()
  await p.getByRole('menuitem', { name, exact: true }).click()
}
// [페이지 골라 새 파일로]: 그 페이지들(1부터, 없으면 제목 줄에 적힌 페이지)을 골라 연다
export async function cut(p = page, ...some) {
  if (!some.length) some = [+((await p.locator('.ttl').getAttribute('title')).match(/, (\d+)페이지$/)?.[1] || 1)]
  await more('페이지 골라 새 파일로', p)
  for (const n of some) {
    const b = p.locator('.dlg').getByRole('button', { name: `${n}페이지`, exact: true })
    if (await b.getAttribute('aria-pressed') !== 'true') await b.click()
  }
  await p.locator('.dlg .primary').click()
  await p.locator('.dlg').waitFor({ state: 'detached', timeout: 30000 })
}
// 크롬이 물어볼 것을 미리 허락해 둔다(다른 허락은 그대로 두고)
export async function allow(...names) {
  const c = page.context()
  const { targetInfo } = await (await c.newCDPSession(page)).send('Target.getTargetInfo')
  const s = await c.browser().newBrowserCDPSession()
  for (const name of names) await s.send('Browser.setPermission', { permission: { name }, setting: 'granted', origin: new URL(page.url()).origin, browserContextId: targetInfo.browserContextId })
}
export const shot = (n) => page.screenshot({ path: `${OUT}/${W}_${n}.png` })
// 모아 둔 파일의 n페이지에 있는 건을 찾기로 연다. 목록에는 파일 한 줄만 보인다. 그 건의 줄 글을 돌려준다
export async function piece(file, n) {
  const q = page.getByRole('searchbox')
  await q.fill(file)
  await page.waitForTimeout(500)
  const rows = page.locator('.list .row:not(:has(.ing)) .open')
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).click()
    if (!(await page.locator('.ttl').getAttribute('title')).endsWith(`${file}, ${n}페이지`)) continue
    const g = await page.locator('.list .row.on .g').innerText()
    // 문서가 자판을 가져갔다 앱이 돌려주는 짧은 사이에 지우기가 빠질 수 있다
    do { await q.fill(''); await page.waitForTimeout(300) } while (await q.inputValue())
    return g
  }
  throw new Error(`${file} ${n}페이지 없음`)
}
// 고칠 수 있게 열릴 때까지 기다린다(여는 동안 [저장]은 눌리지 않는다)
export const editable = (p = page) => p.locator('.bar button.primary:enabled', { hasText: '저장' }).first().waitFor({ timeout: 40000 })
export const text = (s) => page.locator(s).innerText()

// 가짜 폴더: 브라우저 안 폴더(OPFS)에 파일을 넣고, 폴더 고르기가 그것을 돌려주게 한다
// EXCEL = 가짜 엑셀 폴더(tests/excel/make_view.py). 없으면 한글만 넣는다
const all = [FAKE, process.env.EXCEL].filter(Boolean).flatMap((d) => fs.readdirSync(d).filter((f) => /\.(hwpx?|xls[xm]?)$/i.test(f)).map((f) => path.join(d, f)))
const files = all.map((p) => ({ p, name: path.basename(p) })).map(({ p, name }) => ({
  name,
  dir: /휴가|회의/.test(name) ? ['회의 휴가'] : /\.xls/i.test(name) ? ['엑셀'] : /구입/.test(name) ? ['총무', '2026년'] : ['총무'],
  b64: fs.readFileSync(p).toString('base64'),
}))
await page.addInitScript(() => {
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(window.__pick || '업무 문서')
})
// 앱은 메인 화면으로 열린다. 문서가 열린 데서 시작하는 시험이 많아, 창을 켤 때마다 맨 위 문서(엑셀은 나중)를 한 번 눌러 준다. BARE = 누르지 않는다
if (!process.env.BARE) {
  await page.context().addInitScript(() => {
    const t = setInterval(() => {
      if (!document.querySelector('.home')) return
      const rows = [...document.querySelectorAll('.list .row:not(:has(.ing))')]
      const row = rows.find((r) => !r.querySelector('img[alt=엑셀]')) || rows[0]
      if (!row) return
      clearInterval(t)
      row.querySelector('.open').click()
    }, 20)
  })
}
await page.goto(url)
await page.evaluate(async (files) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서', { create: true })
  for (const f of files) {
    let d = root
    for (const n of f.dir) d = await d.getDirectoryHandle(n, { create: true })
    const w = await (await d.getFileHandle(f.name, { create: true })).createWritable()
    await w.write(Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0)))
    await w.close()
  }
}, files)

export async function finish() {
  ok('화면 오류 0', !errors.length, errors.slice(0, 3).join(' | '))
  ok('다른 곳으로 나간 요청 0', !outside.length, [...new Set(outside)].slice(0, 3).join(' '))
  if (!api) ok('내보낸 자료 0', !sent, sent + '건')
  await browser.close()
  await api?.stop()
  await server.close()
  console.log(bad ? `틀림 ${bad}개` : '모두 맞음')
  process.exit(bad ? 1 : 0)
}
