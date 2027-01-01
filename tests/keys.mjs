// 화면 시험(저장·인쇄 키): 한글 편집기 안과 밖에서 누른 Ctrl+S·Ctrl+P·Alt+P 가 [저장]·[인쇄]와 같은지. 인쇄 창은 넘기는 것만 본다
import { editable, finish, ok, onSure, page } from './helper.mjs'

await page.evaluate(() => {
  window.__out = []
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() {
    if (this.className !== 'paper') return real.call(this)
    return { print: () => window.__out.push([...this.contentDocument.body.children].map((p) => p.shadowRoot.textContent.replace(/\s/g, '')).join('')) }
  } })
  window.print = () => window.__out.push('앱 화면')
})
const btn = (name) => page.getByRole('button', { name, exact: true })
const ready = async () => { await editable(); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 20000 }); await page.waitForTimeout(400) }
const disk = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, at) => {
    for await (const c of d.values()) {
      if (c.kind === 'directory') await walk(c, at + c.name + '/')
      else out[at + c.name] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.getFile()).arrayBuffer()))].slice(0, 8).join('.')
    }
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'), '')
  return out
})
const changed = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k] && !k.startsWith('한결데스크 이력/'))
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const said = (re) => page.waitForFunction((re) => new RegExp(re).test(document.querySelector('.toast')?.textContent || ''), re, { timeout: 20000 }).then(() => page.locator('.toast').innerText())
const quiet = () => page.waitForFunction(() => !document.querySelector('.toast')?.textContent, null, { timeout: 15000 })
const prints = () => page.evaluate(() => window.__out.length)
const printed = async (press) => {
  const n = await prints()
  await press()
  await page.waitForFunction((n) => window.__out.length > n, n, { timeout: 20000 })
  await page.waitForTimeout(900)
  return { n: await prints() - n, t: await page.evaluate(() => window.__out.at(-1)) }
}
await onSure(() => true)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()

// 있던 파일
await page.locator('.dirs .n', { hasText: '회의 휴가' }).first().click()
await page.locator('.list .row .open', { hasText: '회의 1.hwpx' }).first().click()
await ready()
const F = '회의 휴가/회의 1.hwpx'
const d0 = await disk()
await type('자판저장하나')
await page.keyboard.press('Control+s')
ok('편집기 안 Ctrl+S', (await said('저장했습니다|못했습니다|않았습니다')).includes('「회의 1.hwpx」 저장했습니다'))
const d1 = await disk()
ok('그 파일만 바뀜', changed(d0, d1).join() === F, changed(d0, d1).join())
await quiet()
await page.keyboard.type('둘')
await page.keyboard.down('Control'); await page.keyboard.down('s'); await page.keyboard.down('s'); await page.keyboard.up('s'); await page.keyboard.press('s'); await page.keyboard.up('Control')
await said('저장했습니다')
await page.waitForTimeout(1500)
const d2 = await disk()
ok('빨리 두 번 눌러도 한 파일', changed(d1, d2).join() === F && Object.keys(d2).filter((k) => k.startsWith('한결데스크 이력/')).length <= 2, Object.keys(d2).filter((k) => k.startsWith('한결데스크 이력/')).length + '개 이력')

// 인쇄
const p1 = await printed(() => page.keyboard.press('Control+p'))
ok('편집기 안 Ctrl+P', p1.n === 1 && p1.t.includes('자판저장하나둘'), p1.n + '번')
await page.keyboard.type('셋')
const p2 = await printed(() => page.keyboard.press('Alt+p'))
ok('편집기 안 Alt+P, 방금 친 글까지', p2.n === 1 && p2.t.includes('자판저장하나둘셋'), p2.n + '번')
ok('인쇄해도 저장은 안 함', changed(d2, await disk()).length === 0)

// 편집기 밖(목록)
await quiet()
await page.getByRole('searchbox').focus()
await page.keyboard.press('Control+s')
await said('저장했습니다')
const d3 = await disk()
ok('편집기 밖 Ctrl+S', changed(d2, d3).join() === F, changed(d2, d3).join())
const p3 = await printed(() => page.keyboard.press('Control+p'))
ok('편집기 밖 Ctrl+P 도 앱 화면이 아니라 문서', p3.n === 1 && p3.t.includes('자판저장하나둘셋'), p3.t.slice(0, 20))

// 이력에서 고른 옛것은 보기만
await btn('이력').click()
await page.locator('.hist .ver').nth(1).waitFor()
await page.locator('.hist .ver').last().click()
await btn('이때로 되돌리기').waitFor()
await page.waitForTimeout(1500)
await quiet()
const b = await page.locator('.editor').boundingBox()
await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
await page.keyboard.press('Control+s')
ok('옛것에서 Ctrl+S 는 알리기만', (await said('.')).includes('보기만 할 수 있는'))
ok('폴더는 그대로', changed(d3, await disk()).length === 0)
const p4 = await printed(() => page.keyboard.press('Control+p'))
ok('옛것도 Ctrl+P', p4.n === 1 && !p4.t.includes('자판저장하나둘셋'))
await btn('이력 닫기').click()
await ready()

// 새 문서: 이름을 묻고, 창이 뜬 동안에는 키가 듣지 않는다
await btn('새 문서').click()
await btn('한글 문서(hwpx)').click()
await ready()
await type('새글자판')
await page.keyboard.press('Control+s')
await page.locator('.dlg').waitFor()
ok('새 문서는 이름부터 물음', await page.locator('.dlg h2').innerText() === '저장')
const n0 = await prints()
await page.keyboard.press('Control+s')
await page.keyboard.press('Control+p')
await page.waitForTimeout(1200)
ok('창이 뜬 동안은 그대로', await page.locator('.dlg').count() === 1 && await prints() === n0)
await page.locator('.dlg input').fill('자판새문서')
await page.keyboard.press('Enter')
await said('저장했습니다')
ok('새 파일', changed(d3, await disk()).some((k) => k.includes('자판새문서')), changed(d3, await disk()).join())
await finish()
