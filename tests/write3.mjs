// 화면 시험(저장 사고 3): 보관함 고장, 두 PC 가 겹쳐 저장, 잠긴 파일, 옮긴 폴더, 다른 탭에서 치운 문서
import { cut, finish, ok, onSure, page, shot } from './helper.mjs'

const DIR = '회의 휴가'
const names = () => page.evaluate(async (n) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle(n)
  const out = []
  for await (const c of d.values()) out.push(c.name)
  return out.sort()
}, DIR)
const stored = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ at: d.at, dirty: d.dirty, saved: d.saved?.name }))) } }
}))
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const ready = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }); await p.waitForTimeout(300) }
const type = async (t, p = page) => {
  const b = await p.locator('.work').boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await p.keyboard.press('Control+End')
  await p.keyboard.type(t)
}
const count = async (w) => {
  await page.getByRole('searchbox').fill(w)
  await page.waitForTimeout(500)
  const n = await page.locator('.list .row').count()
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(200)
  return n
}
const fresh = async (p = page) => {
  await p.locator('.dirs .n', { hasText: DIR }).first().click()
  await p.locator('.list .row:not(:has(.ing)) .open', { hasText: '회의록' }).first().click()
  await ready(p)
  await cut(p)
  await btn('저장', p).waitFor()
  await ready(p)
}
const save = async () => {
  await btn('저장').click()
  await page.locator('.dlg .primary').click()
  await page.waitForTimeout(1500)
}
const toast = () => page.locator('.toast').innerText()
const seen = []
page.on('dialog', (d) => { seen.push(d.type()); d.accept() })
await onSure((m) => { seen.push(m); return true })

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()

// 두 PC 가 같은 이름으로 겹쳐 저장: 쓰는 사이에 다른 PC 가 먼저 쓴 것처럼 꾸민다
await fresh()
await type('겹친글')
await page.evaluate(() => {
  const real = FileSystemFileHandle.prototype.createWritable
  FileSystemFileHandle.prototype.createWritable = async function () {
    FileSystemFileHandle.prototype.createWritable = real
    const mine = await real.call(this)
    const theirs = await real.call(this)
    await theirs.write('다른 PC 의 글')
    await theirs.close()
    return mine
  }
})
const n0 = await names()
await save()
const n1 = (await names()).filter((n) => !n0.includes(n))
const theirs = await page.evaluate(async ([dir, n]) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle(dir)
  return (await (await d.getFileHandle(n)).getFile()).text()
}, [DIR, n1.find((n) => !n.includes('(2)'))])
ok('겹치면 남의 파일은 두고 (2)로', n1.length === 2 && theirs === '다른 PC 의 글' && await count('겹친글') === 1, n1.join(', '))

// 다른 탭을 켜도, 이 탭이 쓰는 저장된 문서의 보관본을 치우지 않는다
const two = await page.context().newPage()
await two.goto(page.url())
await two.locator('.app').waitFor()
await ready(two)
ok('다른 탭이 켜져도 보관본이 남음', (await stored()).length === 1)

// 이미 만든 파일이 잠겨 있을 때
await page.bringToFront()
await type('잠긴뒤글')
await page.evaluate(() => {
  window.__cw = FileSystemFileHandle.prototype.createWritable
  FileSystemFileHandle.prototype.createWritable = async function () {
    if (this.name.includes('(2)')) throw new DOMException('x', 'NoModificationAllowedError')
    return window.__cw.call(this)
  }
})
await btn('저장').click()
await page.locator('.dlg').waitFor()
await page.waitForTimeout(300)
await shot('y1_잠긴파일')
ok('잠긴 파일이면 까닭과 새 이름 창', (await toast()).includes('그 파일을 연 프로그램을 닫고'))
await page.locator('.dlg .primary').click()
await page.waitForTimeout(1500)
ok('새 파일로 저장됨', await count('잠긴뒤글') === 1, (await names()).filter((n) => !n0.includes(n)).join(', '))
await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.__cw })

// 다른 탭에서 치운 문서를 누를 때, 이 탭에서 쓰던 글이 남는다
await fresh()
await page.waitForTimeout(500)
await two.reload()
await two.locator('.app').waitFor()
await btn('나중에', two).click()
await fresh(two)
const before = (await stored()).length
await page.locator('.list .row:not(.on):not(:has(.ing)) .open').first().click()
await ready()
await page.locator('.list .row', { hasText: '작성 중' }).locator('.open').click()
await ready()
await btn('취소').click()
await page.waitForTimeout(800)
await two.bringToFront()
await type('두탭글', two)
await two.locator('.list .row:not(.on)', { hasText: '작성 중' }).locator('.open').first().click()
await two.waitForTimeout(2500)
ok('치운 문서를 눌러도 쓰던 글이 남음', before === 2 && (await stored()).length === 1)
await two.locator('.list .row', { hasText: '작성 중' }).locator('.open').first().click()
await ready(two)
await btn('저장', two).click()
await two.locator('.dlg .primary').click()
await two.waitForTimeout(1500)
await two.close()
await page.bringToFront()
await page.reload()
await page.locator('.app').waitFor()
await page.waitForTimeout(1500)
ok('그 글이 저장됨', await count('두탭글') === 1)

// 폴더를 옮겼을 때 다른 폴더에 저장
await fresh()
await type('옮긴글')
await page.evaluate(async (dir) => {
  await (await navigator.storage.getDirectory()).getDirectoryHandle('옮긴 폴더', { create: true })
  window.__pick = '옮긴 폴더'
  window.__gd = FileSystemDirectoryHandle.prototype.getDirectoryHandle
  FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) {
    return n === dir ? Promise.reject(new DOMException('x', 'NotFoundError')) : window.__gd.call(this, n, o)
  }
}, DIR)
await save()
await shot('y2_폴더없음')
await btn('폴더 고르기').click()
await page.waitForTimeout(400)
await page.locator('.dlg .primary').click()
await page.waitForTimeout(1500)
const moved = await page.evaluate(async () => {
  FileSystemDirectoryHandle.prototype.getDirectoryHandle = window.__gd
  const out = []
  for await (const c of (await (await navigator.storage.getDirectory()).getDirectoryHandle('옮긴 폴더')).values()) out.push(c.name)
  return out
})
ok('고른 폴더에 저장됨', moved.length === 1, moved.join(', ') + ' | ' + await toast())

// 보관함에 못 쓸 때: 닫기 전에 묻고, 폴더에는 저장된다
await fresh()
await page.evaluate(() => {
  const real = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (...a) {
    if (this.name === 'drafts') throw new DOMException('x', 'QuotaExceededError')
    return real.apply(this, a)
  }
})
await type('보관못한글')
await page.waitForTimeout(1800)
ok('보관 못 하면 알림', (await toast()).includes('보관하지 못했습니다'))
await save()
ok('보관 못 해도 폴더에는 저장됨', await count('보관못한글') === 1, await toast())
await type('또못한글')
await page.waitForTimeout(1500)
seen.length = 0
await page.reload()
ok('닫기 전에 물음', seen.includes('beforeunload'))
await finish()
