// 우리 엑셀 화면(public/gridcraft)을 띄워 명령·자판·마우스로 부린다. 시험용
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const R = fileURLToPath(new URL('../../../', import.meta.url))
const { chromium } = createRequire(import.meta.url)('playwright-core')
const T = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html' }
export { settle } from '../../../src/엑셀/settle.js'
export async function boot({ w = 1280, h = 720 } = {}) {
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0])
    if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end('<body style="margin:0"><iframe id=f style="border:0;width:100vw;height:100vh"></iframe>') }
    try { const b = fs.readFileSync(path.join(R, 'public', p)); r.setHeader('content-type', T[path.extname(p)] || 'application/octet-stream'); r.end(b) } catch { r.statusCode = 404; r.end() }
  }).listen(0)
  const url = 'http://127.0.0.1:' + srv.address().port
  const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] })
  const page = await br.newPage({ locale: 'ko-KR', viewport: { width: w, height: h } })
  page.on('console', (m) => { if (/panic/i.test(m.text())) console.log('콘솔', m.text().slice(0, 300)) })
  await page.goto(url)
  await page.evaluate(() => { window.got = []; addEventListener('message', (e) => got.push(e.data?.type)); document.querySelector('#f').src = '/gridcraft/index.html?host=parent&chrome=none&files=host' })
  await page.waitForFunction(() => got.includes('gridcraft:ready'), null, { timeout: 90000 })
  const run = (id, q = {}) => page.evaluate(([id, q]) => document.querySelector('#f').contentWindow.gridcraft.execute(id, q), [id, q])
  const open = async (name, bytes) => { await run('file.close', { force: true }).catch(() => {}); return run('file.open', { name, base64: Buffer.from(bytes).toString('base64') }) }
  const save = async (format = 'xlsx') => Buffer.from((await run('file.saveBytes', { format })).base64, 'base64')
  const key = async (t, end = 'Enter') => { await page.frames()[1].evaluate(() => document.querySelector('canvas').focus()); await page.waitForTimeout(120); await page.keyboard.type(t, { delay: 30 }); if (end) await page.keyboard.press(end); await page.waitForTimeout(150) }
  const at = (a) => run('selection.set', { range: a })
  const get = (a, sheet) => run('cell.get', sheet ? { cell: a, sheet } : { cell: a })
  return { page, run, open, save, key, at, get, end: async () => { await br.close(); srv.close() } }
}
export const err = (e) => String(e.message || e).replace(/\s+/g, ' ').slice(0, 160)
