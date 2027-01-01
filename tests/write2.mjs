// 화면 시험(저장 사고 2): 두 탭, 도중에 실패한 저장, 폴더 빼기, 쉬지 않고 쓰기, 저장 뒤 버리기, 바뀐 파일
import { cut, finish, ok, onSure, page, shot } from './helper.mjs'

const names = () => page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')
  const out = []
  for await (const c of d.values()) out.push(c.name + ':' + (await c.getFile()).size)
  return out.sort()
})
const stored = (p = page) => p.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ at: d.at, dirty: d.dirty, saved: d.saved?.name, title: d.title }))) } }
}))
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const ready = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }); await p.waitForTimeout(300) }
const type = async (t, o) => {
  const b = await page.locator('.work').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t, o)
}
const count = async (w) => {
  await page.getByRole('searchbox').fill(w)
  await page.waitForTimeout(500)
  const n = await page.locator('.list .row').count()
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(200)
  return n
}
const pickDir = (n) => page.locator('.dirs .n', { hasText: n }).first().click()
const fresh = async () => {
  await pickDir('회의 휴가')
  await page.locator('.list .row:not(:has(.ing)) .open', { hasText: '회의록' }).first().click()
  await ready()
  await cut()
  await btn('저장').waitFor()
  await ready()
}
let answer = true
page.on('dialog', (d) => (answer ? d.accept() : d.dismiss()))
await onSure(() => answer)

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const frame = page.frames().find((f) => f.url().includes('/studio/'))
ok('편집기에 문서를 놓아 바꾸지 못하는 방식', frame.url().includes('chrome=embed'))

// 쉬지 않고 쓰기: 멈추지 않아도 보관된다
await fresh()
const t0 = (await stored())[0].at
const typing = type('가'.repeat(100), { delay: 110 })
await page.waitForTimeout(10500)
ok('쉬지 않고 써도 보관됨', (await stored())[0].at > t0)
await typing
await page.waitForTimeout(1800)

// 두 탭: 다른 탭에서는 같은 문서를 못 쓴다
const two = await page.context().newPage()
await two.goto(page.url())
await btn('이어 쓰기', two).click()
await two.getByText('다른 탭에서 쓰고 있는 문서입니다. 그 탭에서 이어 써 주세요').waitFor()
ok('다른 탭에서는 안 열림', true)
const s0 = JSON.stringify(await stored())
await btn('취소', two).click()
await two.waitForTimeout(500)
ok('다른 탭에서 버리지 못함', JSON.stringify(await stored()) === s0)
await btn('저장', two).click()
await two.locator('.dlg .primary').click()
await two.waitForTimeout(1500)
const n0 = await names()
ok('다른 탭에서 저장하지 못함', !n0.some((n) => n.includes('2026-12-')), await two.locator('.toast').innerText())
await two.close()

// 다 쓰고 나서 확인하다 실패한 저장 → 다시 누르면 같은 파일
await page.bringToFront()
await page.evaluate(() => {
  const real = FileSystemWritableFileStream.prototype.close
  FileSystemWritableFileStream.prototype.close = async function () {
    await real.call(this)
    FileSystemWritableFileStream.prototype.close = real
    throw new DOMException('x', 'NoModificationAllowedError')
  }
})
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(1500)
const n1 = await names()
ok('실패로 알림', (await page.locator('.toast').innerText()).includes('저장하지 못했습니다') && n1.length === n0.length + 1)
await page.keyboard.press('Escape') // 창을 닫고 더 쓴 뒤 다시
await type('더쓴글')
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(2000)
const n2 = await names()
ok('다시 저장해도 파일 하나', n2.length === n1.length, n2.filter((n) => !n0.includes(n)).join(', '))
ok('더 쓴 글도 들어감', await count('더쓴글') === 1)

// 저장한 뒤 잘못 고친 것 버리기
await type('잘못쓴글')
await page.waitForTimeout(2000)
await btn('취소').click()
await page.waitForTimeout(1500)
ok('저장 뒤 고친 것만 버림', JSON.stringify(await names()) === JSON.stringify(n2) && (await stored()).length === 0 && await count('잘못쓴글') === 0)

// 작성 중에 폴더를 빼도 저장된다
await fresh()
await type('폴더뺀글')
await btn('업무 문서 빼기').click()
await page.waitForTimeout(1200)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor()
await ready().catch(() => {})
await page.locator('.list .row', { hasText: '작성 중' }).locator('.open').click()
await ready()
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(700)
await shot('x2_폴더뺀뒤')
await page.locator('.reading').waitFor({ state: 'detached' })
await page.waitForTimeout(1800)
ok('폴더를 뺐다 더해도 저장됨', await count('폴더뺀글') === 1, (await names()).filter((n) => !n2.includes(n)).join(', '))

ok('폴더를 다시 더하면 목록이 보임', await page.locator('.list .row').count() > 5)

// 목록을 읽은 뒤 바뀐 파일
await pickDir('회의 휴가')
await page.locator('.list .row:not(:has(.ing)) .open', { hasText: '회의록' }).last().click()
await ready()
const file = (await page.locator('.ttl').getAttribute('title')).split(' / ').at(-1).split(',')[0]
await page.evaluate(async (n) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')
  const h = await d.getFileHandle(n)
  const b = await (await h.getFile()).arrayBuffer()
  const w = await h.createWritable()
  await w.write(b)
  await w.close()
}, file)
await cut()
await page.waitForTimeout(1500)
ok('열어 둔 내용으로 새 파일을 만듦', (await page.locator('.ttl').getAttribute('title')).endsWith('새 파일') && (await stored()).filter((d) => d.dirty).length === 1)
await finish()
