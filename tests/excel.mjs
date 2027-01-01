// 화면 시험(엑셀 보기. 고치기는 excelEdit.mjs). 먼저 npm run build. FAKE = 가짜 한글 폴더, EXCEL = 가짜 엑셀 폴더(tests/excel/make_view.py), SIZE
import crypto from 'node:crypto'
import { editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const got = []
page.on('request', (r) => { if (r.url().includes('/gridcraft/')) got.push(r.url()) })
// 폴더 안 모든 파일의 지문. 보기만 했으니 끝까지 같아야 한다
const prints = () => page.evaluate(async () => {
  const out = []
  const go = async (d, p) => {
    for await (const [n, h] of d.entries()) {
      if (h.kind === 'directory') await go(h, p + n + '/')
      else out.push(p + n + ' ' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await h.getFile()).arrayBuffer()))].join(''))
    }
  }
  await go(await navigator.storage.getDirectory(), '')
  return out.sort().join('\n')
}).then((s) => crypto.createHash('md5').update(s).digest('hex') + s.split('\n').length)

await page.getByRole('button', { name: '내 폴더 열기' }).click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
const before = await prints()
const q = page.getByRole('searchbox')
const open = page.locator('.row .open')
const cover = page.locator('.work .cover:visible')
const find = async (w) => { await q.fill(w); await page.waitForTimeout(500); return open.count() }
const opened = async () => { await page.waitForTimeout(100); await cover.first().waitFor({ state: 'detached', timeout: 40000 }) }
const sheet = async () => (await (await page.locator('.sheet-view:not(.off) iframe').elementHandle()).contentFrame()) // 지금 보이는 엑셀
const cell = (a) => sheet().then((f) => f.evaluate((a) => window.gridcraft.execute('cell.get', { cell: a }).catch((e) => String(e)), a)).then(JSON.stringify)

// PART=2: 고치던 한글을 두고 엑셀을 보러 갔다 온다
if (process.env.PART === '2') {
  const btn = (n) => page.getByRole('button', { name: n, exact: true })
  const draft = () => page.evaluate(() => new Promise((r) => {
    const d = indexedDB.open('hgdesk')
    d.onsuccess = () => { const g = d.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { d.result.close(); r(g.result.map((x) => [x.dirty, x.bytes.length].join())) } }
  }))
  await find('회의')
  await open.first().click()
  await opened()
  await editable()
  await opened()
  await page.waitForTimeout(500)
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type('엑셀보기전에친글', { delay: 30 })
  await q.fill('물품 대장') // 치자마자 엑셀로
  await page.locator('.row', { hasText: '2026년 물품 대장' }).locator('.open').click()
  await opened()
  await page.waitForTimeout(1500)
  const d1 = await draft()
  ok('엑셀을 누르면 쓰던 것을 보관함', d1.length === 1 && d1[0].startsWith('true'), d1.join(' '))
  await page.keyboard.type('엑셀에서친글', { delay: 30 })
  await page.waitForTimeout(2500)
  ok('엑셀을 보는 동안 친 글은 어디에도 안 들어감', (await draft()).join() === d1.join() && before === await prints())
  ok('엑셀도 바로 고칠 수 있음', await btn('저장').isEnabled())
  await shot('x7_고치다엑셀')
  await q.fill('')
  await page.waitForTimeout(500)
  await page.locator('.row', { hasText: '수정 중' }).locator('.open').click()
  await opened()
  await btn('저장').click()
  await page.waitForTimeout(3000)
  ok('돌아와 저장하면 파일이 바뀜', before !== await prints(), await page.locator('.toast').innerText().catch(() => ''))
  await find('엑셀보기전에친글')
  await page.waitForTimeout(1500)
  ok('친 글이 저장됨', await open.count() === 1)
  await shot('x8_돌아와저장')
  await finish()
}

ok('첫 문서 앞에서는 엑셀 보기를 받지 않음', !got.length || await page.locator('.row.on img.sheet').count() === 1, got.length + '')
ok('시트 글로 찾음(둘째 시트)', await find('둘째시트글') === 1, await text('.list ul'))
ok('숨긴 시트는 안 찾음', await find('숨긴글자') === 0)
ok('옛 형식(.xls)의 글로 찾음', await find('끝877') === 1)
ok('날짜로 찾음', await find('2024.3.5') === 1)
ok('수식 결과로 찾음', await find('240,000원') === 1 || await find('240,000') === 1)
ok('업체로 셋', await find('특가') === 3)
await shot('x0_찾기')

const t = Date.now()
await open.first().click()
await opened()
console.log(`      처음 엑셀 열기 ${Date.now() - t}ms`)
await page.waitForTimeout(800)
await shot('x1_견적')
ok('엑셀 줄은 그림이 다름', await page.locator('.row.on img.sheet').count() === 1)
ok('고치기 전에는 [취소]가 없음', /저장/.test(await text('.bar')) && !/취소/.test(await text('.bar')), (await text('.bar')).replace(/\n/g, ' | '))
console.log('      B3 =', (await cell('B3')).slice(0, 160))

// 칸에 쳐 넣어도 [취소]하면 파일은 그대로다
const box = await page.locator('.sheet-view iframe:visible').boundingBox()
await page.mouse.click(box.x + 200, box.y + 120)
await page.keyboard.type('zzz')
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
await page.waitForTimeout(3000)
await shot('x2_쳐봄')
page.on('dialog', (d) => d.accept())
await onSure(() => true)
await page.getByRole('button', { name: '취소', exact: true }).click()
await page.waitForTimeout(800)
await opened()
ok('취소하면 고치기 전으로', !/취소/.test(await text('.bar')) && !JSON.stringify(await Promise.all(page.frames().filter((f) => f.url().includes('/gridcraft/')).map((f) => f.evaluate(() => window.gridcraft.execute('sheet.read', {}).catch(() => ''))))).includes('zzz'))

// 한글 ↔ 엑셀을 빨리 바꿔 누르기
await q.fill('')
await page.waitForTimeout(500)
const name = () => page.locator('.ttl').getAttribute('title').then((s) => s.split(' / ').pop().replace(/, \d+페이지$/, ''))
const xl = page.locator('.row', { has: page.locator('img.sheet') }).locator('.open')
const hw = page.locator('.row', { has: page.locator('img.page') }).locator('.open')
const n = await xl.count()
ok('목록에 엑셀이 함께', n >= 6 && await hw.count() > 10, `${n} / ${await hw.count()}`)
for (const b of [xl.nth(0), hw.nth(1), xl.nth(2), hw.nth(3), xl.nth(1)]) await b.click()
await opened()
await page.waitForTimeout(500)
const docs = await sheet().then((f) => f.evaluate(() => window.gridcraft.docInspect({}).catch((e) => ({ e: String(e) }))))
ok('마지막에 누른 엑셀이 열림', JSON.stringify(docs).includes((await name()).replace(/\.\w+$/, '')), `${await name()} ${JSON.stringify(docs).slice(0, 200)}`)
await shot('x3_바꿔누름')
await hw.nth(2).click()
await opened()
await page.waitForTimeout(500)
const ed = page.frames().find((f) => f.url().includes('/studio/'))
ok('한글로 돌아오면 한글이 열림', (await ed.evaluate(() => document.title + (document.querySelector('#sb-message')?.textContent || ''))).includes(await name()) && !await page.locator('.sheet-view:not(.off)').count(), await name())
ok('한글은 바로 고칠 수 있음', /저장/.test(await text('.bar')))
await shot('x4_한글')

// 엑셀마다 열어 본다
for (const w of ['기능 많은', '옛 형식', '매크로 파일', '물품 대장']) {
  await find(w)
  await open.first().click()
  await opened()
  await page.waitForTimeout(600)
  await shot('x5_' + w.replace(/ /g, ''))
  ok('열림: ' + w, !await cover.count(), await name())
}
ok('기본 날짜는 한국식', (await cell('F4')).includes('2024-03-05'), (await cell('F4')).slice(-120))
ok('프로그램은 한 번만 받아 고치기와 보기가 나눠 씀', got.filter((u) => u.endsWith('.wasmz')).length === 1 && page.frames().filter((f) => f.url().includes('/gridcraft/')).length === 2)
await page.getByRole('button', { name: /^못 읽은 파일/ }).click()
const bad = await text('.folds')
ok('암호·깨진 파일은 못 읽은 파일에', /암호\.xlsx\s*암호 걸림/.test(bad) && /깨진 엑셀\.xlsx\s*파일 깨짐/.test(bad) && !bad.includes('~$'), bad.replace(/\n/g, ' '))
await shot('x6_못읽음')
ok('폴더의 파일이 하나도 안 바뀜', before === await prints())
await finish()
