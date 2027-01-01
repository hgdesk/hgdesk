// 화면 시험(누르면 바로 고치기): 열기만 하면 아무것도 남지 않는지, 고친 것만 남고 [취소]하면 없어지는지를 본다
import fs from 'node:fs'
import path from 'node:path'
import { sealed } from '../src/새로쓰기/file.js'
import { cut, editable, finish, ok, onSure, page, piece } from './helper.mjs'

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
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').count(); g.onsuccess = () => { q.result.close(); r(g.result) } }
}))
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const found = async (w) => {
  await page.getByRole('searchbox').fill(w)
  await page.waitForTimeout(600)
  const n = await page.locator('.list .row:not(:has(.ing))').count()
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(400)
  return n
}
page.on('dialog', (d) => d.accept())
await onSure(() => true)

// 배포용·암호 표시가 있는 hwp 를 가려내는지
const one = fs.readdirSync(process.env.FAKE).find((f) => f.endsWith('.hwp'))
const raw = new Uint8Array(fs.readFileSync(path.join(process.env.FAKE, one)))
const spot = Buffer.from(raw).indexOf('HWP Document File') + 36
const mark = (bit) => { const b = raw.slice(); b[spot] |= bit; return sealed(b) }
ok('배포용과 암호 표시를 앎', !sealed(raw) && mark(4) === 'DIST' && mark(2) === 'LOCKED', `${sealed(raw)} ${mark(4)} ${mark(2)}`)

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const d0 = await disk()
ok('첫 문서도 바로 고칠 수 있음', await btn('저장').isEnabled() && await btn('취소').count() === 0 && await btn('문서 수정').count() === 0)

// 열기만
await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
const rows = page.locator('.list .row .open')
for (const i of [0, 1, 2]) { await rows.nth(i).click(); await ready() }
const t = Date.now()
await rows.nth(3).click()
await ready()
console.log(`      누르고 고칠 수 있기까지 ${Date.now() - t - 400}ms`)
await page.waitForTimeout(1500)
ok('열기만 하면 아무것도 안 남음', await drafts() === 0 && await page.locator('.list .ing').count() === 0 && JSON.stringify(await disk()) === JSON.stringify(d0))

// 모아 둔 파일의 다른 건은 자리만 옮긴다
await page.locator('.dirs .n', { hasText: '모든 폴더' }).click()
await piece('구입품의서 2025.hwp', 2)
await ready()
const pg = () => page.frames().find((x) => x.url().includes('/studio/')).evaluate(() => document.querySelector('#status-bar')?.innerText.match(/\d+ \/ \d+/)?.[0])
const a = await pg()
await piece('구입품의서 2025.hwp', 7)
await page.waitForTimeout(500)
ok('같은 파일의 다른 페이지로', a === '2 / 12' && await pg() === '7 / 12', `${a} → ${await pg()}`)

// 고치다 다른 페이지를 눌러도 고치던 내용이 이어진다
await type('옮겨도남는글')
await page.waitForTimeout(2500)
await piece('구입품의서 2025.hwp', 3)
await page.waitForTimeout(500)
ok('고치던 채로 자리만 옮김', await pg() === '3 / 12' && await btn('취소').count() === 1 && await drafts() === 1, await pg())

// 고친 내용까지 새 파일로 가져가고 원래 파일은 그대로 둔다
await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
await rows.nth(1).click()
await ready()
const name = (await page.locator('.ttl').getAttribute('title')).split(' / ').at(-1)
await type('새파일로갈글')
await cut()
await ready()
ok('새 파일이 됨', (await page.locator('.ttl').getAttribute('title')).endsWith('새 파일'), name)
await btn('저장').click()
await page.locator('.dlg .primary').click()
await page.waitForTimeout(3500)
const d1 = await disk()
const more = Object.keys(d1).filter((k) => !(k in d0))
ok('고친 내용이 새 파일에, 원래 파일은 그대로', more.length === 1 && Object.keys(d0).every((k) => d0[k] === d1[k]) && await found('새파일로갈글') === 1, more.join())

// [취소]하자마자 다시 열어도 버린 글이 되살아나지 않는다
await page.locator('.dirs .n', { hasText: '모든 폴더' }).click()
for (let i = 0; i < 6 && await page.locator('.list .ing').count(); i++) {
  await page.locator('.list .row:has(.ing) .open').first().click()
  await ready()
  await btn('취소').click()
  await page.locator('.list .row:not(:has(.ing)) .open').first().click()
  await page.waitForTimeout(1200)
}
await ready()
ok('취소한 것은 다시 열어도 없음', await drafts() === 0 && await btn('취소').count() === 0 && JSON.stringify(await disk()) === JSON.stringify(d1), await drafts() + '')
await finish()
