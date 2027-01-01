// 화면 시험(새로 쓰기와 저장): 저장 사고를 일부러 일으켜 본다. 먼저 npm run build
import fs from 'node:fs'
import { cut, finish, ok, onSure, page, piece, shot, W } from './helper.mjs'

// 폴더 안 모든 파일의 { 경로: 지문 }
const files = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, p) => {
    for await (const c of d.values()) {
      if (c.kind === 'directory') await walk(c, p + c.name + '/')
      else {
        const b = await (await c.getFile()).arrayBuffer()
        out[p + c.name] = b.byteLength + ':' + [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].slice(0, 6).join('.')
      }
    }
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'), '')
  return out
})
const added = (a, b) => Object.keys(b).filter((k) => !(k in a))
const intact = (a, b) => Object.keys(a).every((k) => a[k] === b[k])
const ready = async () => { await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }); await page.waitForTimeout(400) }
const frame = () => page.frames().find((f) => f.url().includes('/studio/'))
const btn = (name) => page.getByRole('button', { name, exact: true })
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ title: d.title, sub: d.sub, dirty: d.dirty, saved: d.saved?.name, n: d.bytes.length }))) } }
}))
const type = async (t) => {
  const b = await page.locator('.work').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const inDoc = async (w) => { // 편집기에 든 문서를 찾기로 확인하지 않고, 저장된 파일을 앱이 읽은 글로 확인한다
  const q = page.getByRole('searchbox')
  await q.fill(w)
  await page.waitForTimeout(500)
  const n = await page.locator('.list .row').count()
  await q.fill('')
  await page.waitForTimeout(200)
  return n
}
const toastText = async () => (await page.locator('.toast').innerText().catch(() => '')) || ''

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const f0 = await files()

// 모아 둔 파일의 7번째 건
const pick = async (n) => {
  const more = btn('총무 하위 폴더')
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
  await page.locator('.dirs .n', { hasText: '2026년' }).click()
  const g = await piece('구입품의서 2025.hwp', n + 1)
  await ready()
  return g
}
const sub = (await pick(6)).replace(/, 구입품의서 2025.hwp$/, '')
let t = Date.now()
await cut()
await btn('저장').waitFor()
await ready()
console.log(`      새 문서 열기 ${Date.now() - t}ms`)
await page.waitForTimeout(600)
ok('새 문서는 한 쪽', (await frame().evaluate(() => document.querySelector('#status-bar').innerText)).startsWith('1 / 1'))
ok('편집기 메뉴 보임', await frame().evaluate(() => document.querySelector('#menu-bar').offsetHeight > 0))
ok('말풍선 없음', await frame().locator('.mark-tip').count() === 0)
ok('목록에 작성 중이 보임', await page.locator('.list .tag.ing').evaluate((e) => e.getBoundingClientRect().top > e.closest('.scroll').getBoundingClientRect().top))
await shot('w1_새문서')
ok('원래 파일 그대로', JSON.stringify(await files()) === JSON.stringify(f0))

// 쓰다가 새로고침
await type('첫째보관글')
await page.waitForTimeout(2500)
ok('고친 것이 보관됨', (await drafts()).length === 1)
page.on('dialog', (d) => d.accept())
await onSure(() => true)
await page.reload()
await page.locator('.resume').waitFor({ timeout: 15000 })
await ready()
await shot('w2_이어쓰기')
await btn('이어 쓰기').click()
await ready()

// 저장: 이름 창, 두 번 누르기
await btn('저장').click()
const input = page.locator('.dlg .f input')
const name = await input.inputValue()
ok('추천 이름', name.startsWith(sub) && /\d{4}-\d\d-\d\d$/.test(name), name)
await shot('w3_저장')
await page.locator('.dlg .primary').dblclick()
await page.locator('.dlg').waitFor({ state: 'detached' })
await page.waitForTimeout(1500)
const f1 = await files()
ok('두 번 눌러도 새 파일 하나', added(f0, f1).length === 1 && intact(f0, f1), added(f0, f1).join(', '))
ok('같은 폴더에 저장', added(f0, f1)[0] === `총무/2026년/${name}.hwpx`)
ok('저장 알림', (await toastText()).includes('저장했습니다'), await toastText())
ok('새로고침 전에 쓴 글이 파일에 있음', await inDoc('첫째보관글') === 1)
ok('작성 중 표시 사라짐', await page.locator('.list .tag.ing').count() === 0)

// 한/글로 열어 볼 수 있게 저장본을 꺼내 둔다
fs.writeFileSync(`tests/out/${W}_저장본.hwpx`, Buffer.from(await page.evaluate(async (p) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const a = p.split('/')
  for (const n of a.slice(0, -1)) d = await d.getDirectoryHandle(n)
  const b = new Uint8Array(await (await (await d.getFileHandle(a.at(-1))).getFile()).arrayBuffer())
  return [...b]
}, added(f0, f1)[0])))

// 이어 고쳐 다시 저장: 같은 파일
await type('둘째글')
await btn('저장').click()
await page.waitForTimeout(2500)
const f2 = await files()
// 늘어난 파일은 이력 하나뿐이고, 그 내용은 덮어쓰기 전 판이다
const mine = added(f0, f1)[0]
const kept = (from, to, was) => { const n = added(from, to); return n.length === 1 && n[0].startsWith('한결데스크 이력/' + mine + '/') && to[n[0]] === was }
ok('다시 저장하면 같은 파일', intact(f0, f2) && f2[mine] !== f1[mine], added(f1, f2).join(' | '))
ok('덮어쓰기 전 판이 이력에 있음', kept(f1, f2, f1[mine]))
ok('둘째 글도 있음', await inDoc('둘째글') === 1)

// 저장한 뒤 더 고치고 곧바로 다른 문서로 옮긴다
await type('넷째글')
await page.locator('.list .row:not(.on) .open').nth(1).click()
await ready()
ok('저장 뒤 고치고 바로 옮겨도 남음', (await drafts()).filter((d) => d.dirty && d.saved).length === 1)
await page.locator('.list .row', { hasText: '작성 중' }).locator('.open').click()
await ready()
await btn('저장').click()
await page.waitForTimeout(2500)
const f2b = await files()
ok('돌아와 저장하면 넷째 글도 있음', await inDoc('넷째글') === 1)
ok('둘째 판도 이력에 있음', kept(f2, f2b, f2[mine]), added(f2, f2b).join(' | '))

// 바깥에서 고친 파일은 덮어쓰지 않는다
await page.evaluate(async (p) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const a = p.split('/')
  for (const n of a.slice(0, -1)) d = await d.getDirectoryHandle(n)
  const h = await d.getFileHandle(a.at(-1))
  const b = await (await h.getFile()).arrayBuffer()
  const w = await h.createWritable()
  await w.write(b)
  await w.write(new Uint8Array(8))
  await w.close()
}, added(f0, f1)[0])
const f3 = await files()
await type('셋째글')
await btn('저장').click()
await page.waitForTimeout(2500)
const f4 = await files()
ok('바깥에서 고친 파일은 두고 따로 저장', intact(f3, f4) && added(f3, f4).length === 1 && added(f3, f4)[0].endsWith('(2).hwpx'), added(f3, f4).join(', '))

// 저장 실패: 쓰던 것은 남고 빈 파일은 안 남는다
await pick(6)
await cut()
await btn('저장').waitFor()
await ready()
await page.evaluate(() => {
  window.__cw = FileSystemFileHandle.prototype.createWritable
  FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('x', 'QuotaExceededError') }
})
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(1200)
const f5 = await files()
ok('저장 실패하면 파일이 안 생김', added(f4, f5).length === 0 && intact(f4, f5), await toastText())
ok('실패해도 쓰던 것은 남음', (await drafts()).some((d) => d.dirty && !d.saved))
await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.__cw })
await page.locator('.dlg .primary').click()
await page.waitForTimeout(1500)
const f6 = await files()
ok('같은 이름이면 (3)', added(f5, f6).length === 1 && added(f5, f6)[0].endsWith('(3).hwpx') && intact(f5, f6), added(f5, f6).join(', '))

// 고치자마자 다른 문서로 옮겨도 보관된다 → 돌아와서 버리기
await pick(2)
await cut()
await btn('저장').waitFor()
await ready()
await type('바로옮김')
await page.locator('.list .row:not(.on) .open').nth(1).click()
await ready()
ok('저장 끝난 것은 치움', (await drafts()).length === 1)
await page.locator('.list .row', { hasText: '작성 중' }).locator('.open').click()
await ready()
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(2000)
ok('바로 옮겼던 글이 남아 있음', await inDoc('바로옮김') === 1)

await pick(3)
await cut()
await btn('저장').waitFor()
await ready()
const f7 = await files()
await btn('취소').click()
await page.waitForTimeout(800)
ok('버리면 사라짐', (await drafts()).filter((d) => d.dirty).length === 0 && JSON.stringify(await files()) === JSON.stringify(f7) && await page.locator('.list .tag.ing').count() === 0)
ok('원래 파일은 끝까지 그대로', intact(f0, await files()))
await finish()
