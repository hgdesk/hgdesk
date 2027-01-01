// 화면 시험(인쇄): 인쇄 창으로 넘기는 쪽 수·종이 크기·글·파일 이름. 실제 인쇄 창은 headless 에서 안 뜨므로 넘기는 것만 본다
import { cut, finish, ok, page, piece, shot } from './helper.mjs'

await page.evaluate(() => {
  window.__out = []
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() {
    if (this.className !== 'paper') return real.call(this)
    return { print: () => window.__out.push({
      name: document.title, sandbox: this.sandbox.value,
      pages: [...this.contentDocument.body.children].map((p) => ({ w: p.offsetWidth, h: p.offsetHeight, t: p.shadowRoot.textContent.replace(/\s/g, '') })),
    }) }
  } })
})
const btn = (name) => page.getByRole('button', { name, exact: true })
const ready = async () => { await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }); await page.waitForTimeout(300) }
const out = async () => {
  const n = await page.evaluate(() => window.__out.length)
  const t = Date.now()
  await btn('인쇄').click()
  await page.waitForFunction((n) => window.__out.length > n, n, { timeout: 30000 })
  const r = await page.evaluate(() => window.__out.at(-1))
  console.log(`      「${r.name}」 ${r.pages.length}쪽, ${Date.now() - t}ms`)
  return r
}

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const title = await page.title()

// 모아 둔 파일: 고른 한 건만
await page.locator('.dirs .n', { hasText: '총무' }).first().click()
await page.locator('.list .row', { hasText: '구입품의서 2025.hwp' }).locator('.open').click()
await ready()
const count = +(await page.locator('.ttl').getAttribute('title')).match(/(\d+)페이지$/)[1] // 누르면 맨 뒤 건
const seen = []
for (const i of [0, 6, count - 1]) {
  await piece('구입품의서 2025.hwp', i + 1)
  await ready()
  const r = await out()
  ok(`${i + 1}번째 건만`, r.pages.length === 1 && r.pages[0].t.length > 20 && !seen.includes(r.pages[0].t))
  ok('종이 A4', Math.abs(r.pages[0].w - 794) < 2 && Math.abs(r.pages[0].h - 1123) < 2, `${r.pages[0].w}×${r.pages[0].h}`)
  seen.push(r.pages[0].t)
}
ok('앱에서 돌지 못하게 가둠', !(await page.evaluate(() => window.__out[0].sandbox)).includes('allow-scripts'))
ok('인쇄 틀을 치움', await page.locator('.paper').count() === 0)
ok('탭 이름 그대로', await page.title() === title)

// 새로 쓰는 문서: 방금 친 글까지
await cut()
await btn('저장').waitFor()
await ready()
const b = await page.locator('.work').boundingBox()
await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
await page.keyboard.press('Control+End')
await page.keyboard.type('인쇄시험글')
const d = await out()
ok('방금 친 글까지', d.pages.some((p) => p.t.includes('인쇄시험글')))
ok('쓰던 문서 그대로', await btn('저장').count() === 1)
await shot('p_새로쓰기')
await btn('저장').click()
await page.waitForTimeout(300)
await shot('p_저장창')
await page.locator('.dlg').getByRole('button', { name: '취소' }).click()

// 빨리 두 번 눌러도 한 번만
const n = await page.evaluate(() => window.__out.length)
await btn('인쇄').evaluate((x) => { x.click(); x.click() })
await page.waitForTimeout(2500)
ok('두 번 눌러도 한 번', await page.evaluate(() => window.__out.length) === n + 1)
await finish()
