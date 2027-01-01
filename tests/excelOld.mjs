// 화면 시험(옛 엑셀 .xls 을 .xlsx 로 바꿔 수정): 먼저 npm run build. FAKE = 가짜 한글 폴더, EXCEL = tests/excel/make_old.py 로 만든 폴더
// 저장된 파일은 OUT 폴더(없으면 tests/out)에 꺼내 둔다. 진짜 엑셀로 견주기는 python tests/excel/old_check.py <EXCEL 폴더> <OUT 폴더>
import fs from 'node:fs'
import { sheetsOf } from '../src/읽기/excel.js'
import { editable, finish, ok, onSure, page, shot } from './helper.mjs'

const OUT = process.env.OUT || 'tests/out'
const btn = (name) => page.getByRole('button', { name, exact: true })
const ready = async () => { await page.waitForTimeout(200); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await page.waitForTimeout(300) }
const root = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, at) => {
    for await (const c of d.values()) {
      if (c.kind === 'directory') await walk(c, at + c.name + '/')
      else { const b = new Uint8Array(await (await c.getFile()).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); out[at + c.name] = btoa(s) }
    }
  }
  await walk(await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('엑셀'), '')
  return out
})
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ name: d.fromName, ext: d.ext, dirty: d.dirty, lost: (d.lost || []).map((x) => x.what) }))) } }
}))
const pick = async (name) => {
  await page.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  const rows = page.locator('.list .row:not(:has(.ing)):has(img.sheet) .open')
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).click()
    if ((await page.locator('.ttl').getAttribute('title')).endsWith(name)) return ready()
  }
  throw new Error(name + ' 없음')
}
const run = (id, q = {}) => page.frames().filter((f) => f.url().includes('/gridcraft/') && !f.url().includes('readonly')).at(-1).evaluate(([id, q]) => window.gridcraft.execute(id, q), [id, q])
const words = (b64) => sheetsOf(new Uint8Array(Buffer.from(b64, 'base64'))).flatMap((s) => s.rows.flat().map((c) => c.t)).join('|')
await onSure(() => true)
await page.getByRole('button', { name: '내 폴더 열기' }).click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
const TURN = 'xlsx로 바꿔 수정'
const before = await root()

await pick('옛 차트_엑셀이바꿈.xlsx')
ok('.xlsx 에는 [xlsx로 바꿔 수정]이 없음', await btn(TURN).count() === 0)
await pick('옛 차트.xls')
ok('.xls 에는 있음', await btn(TURN).isVisible())
await shot('old_view')
await btn(TURN).click()
await editable(); await ready()
ok('새 엑셀 문서로 열림', JSON.stringify(await drafts()) === JSON.stringify([{ name: '옛 차트.xls', ext: 'xlsx', dirty: true, lost: ['차트', '도형과 글상자'] }]), JSON.stringify(await drafts()))
// 다른 문서를 봤다가 다시 눌러도 하나다
await pick('옛 차트.xls')
await btn(TURN).click()
await editable(); await ready()
ok('다시 눌러도 하나', (await drafts()).length === 1)
await run('cell.set', { cell: 'B12', input: '바꿔서고친글' })
await page.waitForTimeout(500)
await btn('저장').click()
await page.locator('.dlg').waitFor()
ok('처음 이름은 원래 이름', await page.locator('.dlg input').inputValue() === '옛 차트', await page.locator('.dlg input').inputValue())
ok('빠지는 것을 알림', /차트/.test(await page.locator('.dlg .risk').innerText()) && /도형과 글상자/.test(await page.locator('.dlg .risk').innerText()))
await shot('old_save')
await page.locator('.dlg .primary').click()
await page.locator('.dlg').waitFor({ state: 'detached' })
await page.waitForTimeout(1500)
let now = await root()
ok('.xlsx 로 저장됨', '옛 차트.xlsx' in now && words(now['옛 차트.xlsx']).includes('바꿔서고친글'), Object.keys(now).join(', '))
ok('원래 .xls 는 그대로', now['옛 차트.xls'] === before['옛 차트.xls'])

// 아무것도 빠지지 않는 파일은 알림 없이. 저장할 자리에 같은 이름이 있으면 덮지 않는다
await pick('옛 양식.xls')
await btn(TURN).click()
await editable(); await ready()
ok('빠지는 것 없음', (await drafts()).find((d) => d.name === '옛 양식.xls')?.lost.length === 0, JSON.stringify(await drafts()))
await btn('저장').click()
await page.locator('.dlg').waitFor()
ok('달라지는 것 알림 없음', await page.locator('.dlg .risk').count() === 0)
await page.locator('.dlg input').fill('옛 차트')
await page.locator('.dlg .primary').click()
await page.locator('.dlg').waitFor({ state: 'detached' })
await page.waitForTimeout(1500)
const was = now
now = await root()
const fresh = Object.keys(now).filter((k) => !(k in was))
ok('같은 이름은 덮지 않고 따로', fresh.length === 1 && now['옛 차트.xlsx'] === was['옛 차트.xlsx'], fresh.join(', '))

// 색·링크·메모·그림·조건부 서식·인쇄 설정·보호가 든 파일. 견주기는 old_check.py 가 진짜 엑셀로 한다
await pick('옛 꾸밈.xls')
await btn(TURN).click()
await editable(); await ready()
console.log('옛 꾸밈에서 빠지는 것', JSON.stringify((await drafts()).find((d) => d.name === '옛 꾸밈.xls')?.lost))
await btn('저장').click()
await page.locator('.dlg').waitFor()
await page.locator('.dlg .primary').click()
await page.locator('.dlg').waitFor({ state: 'detached' })
await page.waitForTimeout(1500)
now = await root()
ok('꾸민 파일도 저장됨', '옛 꾸밈.xlsx' in now, Object.keys(now).join(', '))
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/옛 꾸밈_앱이바꿈.xlsx`, Buffer.from(now['옛 꾸밈.xlsx'], 'base64'))
fs.writeFileSync(`${OUT}/옛 차트_앱이바꿈.xlsx`, Buffer.from(now['옛 차트.xlsx'], 'base64'))
fs.writeFileSync(`${OUT}/옛 양식_앱이바꿈.xlsx`, Buffer.from(now[fresh[0]], 'base64'))
await finish()
