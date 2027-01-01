import { page } from '../../helper.mjs'
const B = 'tests/out/compare/shot/'
await page.getByRole('button', { name: '내 폴더 열기' }).click(); await page.locator('.app').waitFor({ timeout: 40000 }); await page.locator('.reading').waitFor({ state: 'detached', timeout: 60000 }); await page.waitForTimeout(500)
console.log('목록:', (await page.locator('.list').innerText()).replace(/\s+/g, ' ').slice(0, 900))
const grid = () => page.frames().filter((f) => f.url().includes('/gridcraft/')).at(-1)
const pick = async (n) => { const r = page.locator('.list .row', { hasText: n }).first().locator('.open'); if (!await r.count()) return false; await r.click(); return true }
for (const n of (process.env.N || 'web_euckr,tab_euckr,xml2003,old5,renamed,locked').split(',')) {
  if (!await pick(n)) { console.log(n, '→ 목록에 없음'); continue }
  await page.waitForTimeout(5000); await page.screenshot({ path: B + 'app_' + n + '.png' })
  console.log(n, '→', ((await page.locator('.work').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 220), '| 알림', await page.locator('.toast').innerText().catch(() => ''))
}
// 파일이 열리는 사이 찾기 칸에 글을 침
for (const n of ['names', 'big1']) {
  await page.getByRole('searchbox').fill(''); await page.waitForTimeout(600); await pick(n); await page.getByRole('searchbox').click(); await page.keyboard.type('sample words here', { delay: 220 }); await page.waitForTimeout(2500)
  const g = grid(); const r = await g.evaluate(async () => { const x = window.gridcraft; return [JSON.stringify((await x.execute('cell.get', {})).input), document.hasFocus()] }).catch((e) => String(e).slice(0, 100))
  console.log(n, '찾기 칸', JSON.stringify(await page.getByRole('searchbox').inputValue()), '엑셀 칸', r); await page.screenshot({ path: B + 'app_focus_' + n + '.png' }); await page.keyboard.press('Escape')
}
process.exit(0)
