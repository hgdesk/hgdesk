// 화면 시험(메인 화면과 닫기): 처음 열면 파일 대신 메인 화면이 나오는지, 닫아도 쓰던 것이 남고 원래 파일은 그대로이며 다른 탭에 놓아주는지를 본다
// 먼저 npm run build. FAKE = 가짜 문서 폴더, EXCEL = 엑셀 고치기용 폴더, PDF = 가짜 PDF 폴더, PART = 1(한글·새 문서) 2(엑셀·md·PDF, 폴더 더하기)
import fs from 'node:fs'
process.env.BARE = '1'
const { editable, finish, ok, onSure, page, shot } = await import('./helper.mjs')

const PART = process.env.PART || process.argv[2] || '1'
const btn = (name) => page.getByRole('button', { name, exact: true })
const home = page.locator('.home')
const row = (name) => page.locator('.list .row', { has: page.locator('b', { hasText: new RegExp('^' + name.replace(/[.()]/g, '\\$&') + '$') }) })
const ing = page.locator('.list .row:has(.ing)')
const toast = () => page.locator('.toast').innerText()
const said = async (t) => { await page.waitForFunction((t) => document.querySelector('.toast')?.innerText.includes(t), t, { timeout: 12000 }).catch(() => {}); return (await toast()).includes(t) }
const ready = async () => { await editable(); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 30000 }); await page.waitForTimeout(400) }
const idle = () => page.waitForFunction(() => !document.querySelector('.reading'), null, { timeout: 40000 })
const put = (at, b64, root = '업무 문서') => page.evaluate(async ([at, b64, root]) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(root, { create: true })
  const p = at.split('/')
  for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n, { create: true })
  const w = await (await d.getFileHandle(p.at(-1), { create: true })).createWritable()
  await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  await w.close()
}, [at, b64, root])
const disk = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, at) => {
    for await (const c of d.values()) {
      if (c.kind === 'directory') await walk(c, at + c.name + '/')
      else out[at + c.name] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.getFile()).arrayBuffer()))].slice(0, 8).join('.')
    }
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'), '')
  return JSON.stringify(Object.entries(out).sort())
})
const kept = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').count(); g.onsuccess = () => { q.result.close(); r(g.result) } }
}))
const locks = () => page.evaluate(async () => (await navigator.locks.query()).held.length)
const free = async (n) => { for (let i = 0; i < 40 && await locks() !== n; i++) await page.waitForTimeout(100); return await locks() === n }
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const close = () => btn('닫기').click()
let yes = true
await onSure(() => yes)

if (PART === '2') {
  await put('md/메모.md', Buffer.from('# 메모\n\n처음 글\n').toString('base64'))
  if (process.env.PDF) await put('pdf/긴 보고서.pdf', fs.readFileSync(process.env.PDF + '/긴 보고서.pdf').toString('base64'))
}
const d0 = await disk()
await btn('내 폴더 열기').click()
await home.waitFor({ timeout: 40000 })
await idle()
await page.waitForTimeout(1500)
const l0 = await locks()

if (PART === '1') {
  ok('처음에는 메인 화면', await home.isVisible() && (await home.locator('h1').innerText()).replace(/\s+/g, ' ') === '한결데스크 시험판' && (await home.innerText()).includes('시험판이니 중요한 문서는 사본을 따로 두고 쓰세요') && await home.locator('ul li').count() === 9 && (await home.locator('.team').innerText()).startsWith('공동작업') && await home.locator('.team ol li').count() === 3)
  ok('연 파일이 없음', !await page.locator('.list [aria-current]').count() && !(await page.locator('.bar').innerText()).trim() && await kept() === 0)
  await shot('메인')

  await row('회의 4.hwp').locator('.open').click()
  await ready()
  ok('파일을 누르면 열림', !await home.count() && (await page.locator('.ttl b').innerText()) === '회의 4.hwp')
  ok('맨 끝은 이력과 닫기', (await page.locator('.bar button').allInnerTexts()).slice(-2).join() === '이력,닫기', (await page.locator('.bar button').allInnerTexts()).join())
  await close()
  ok('닫으면 메인 화면', await home.isVisible() && !await page.locator('.list [aria-current]').count() && !(await page.locator('.bar').innerText()).trim())
  ok('안 고친 파일은 아무것도 안 남음', await free(l0) && await kept() === 0 && !await ing.count(), `잠금 ${await locks()} 보관 ${await kept()}`)
  ok('알림도 없음', !await toast(), await toast())
  ok('파일은 그대로', await disk() === d0)

  // 치자마자 닫기
  await row('회의 4.hwp').locator('.open').click()
  await ready()
  await type('닫기전에친글')
  await close()
  ok('고치던 것이 남았다고 알림', await said('저장하지 않은 내용은 목록의 「수정 중」에 있습니다'), await toast())
  ok('목록에 「수정 중」', await ing.count() === 1 && (await ing.innerText()).includes('수정 중'))
  ok('보관함에 한 건, 다른 탭에 놓아줌', await kept() === 1 && await free(l0), `잠금 ${await locks()}`)
  ok('파일은 아직 그대로', await disk() === d0)
  await shot('메인_수정중')
  await page.reload()
  await home.waitFor({ timeout: 40000 })
  ok('새로 켜도 메인 화면, 쓰던 문서를 물음', await page.locator('.resume').isVisible() && !await page.locator('.list [aria-current]').count())
  await btn('이어 쓰기').click()
  await ready()
  await shot('이어쓰기')
  await btn('저장').click()
  ok('이어 써서 저장', await said('「회의 4.hwp」 저장했습니다'), await toast())
  await close() // 저장하자마자
  ok('저장한 것은 안 남음', await home.isVisible() && await free(l0) && !await ing.count())
  await page.getByRole('searchbox').fill('닫기전에친글')
  await page.waitForFunction(() => document.querySelectorAll('.list .row').length === 1, null, { timeout: 15000 }).catch(() => {})
  ok('친 글이 파일에 있음', await page.locator('.list .row').count() === 1 && await home.isVisible(), await page.locator('.list .row').count())
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(500)

  // 저장을 누르고 끝나기 전에 닫기
  await row('회의 2.hwp').locator('.open').click()
  await ready()
  await type('저장하며닫은글')
  await btn('저장').click()
  await close()
  ok('저장하는 사이 닫아도 저장됨', await said('「회의 2.hwp」 저장했습니다'), await toast())
  await page.waitForTimeout(1500)
  ok('그 뒤에도 메인 화면', await home.isVisible() && !await ing.count() && await free(l0), `수정 중 ${await ing.count()} 잠금 ${await locks()}`)

  // 새 문서
  const fresh = async () => {
    await btn('새 문서').click()
    await page.getByRole('menuitem', { name: /한글/ }).or(page.getByRole('button', { name: /^한글/ })).first().click()
    await ready()
  }
  await fresh()
  await close()
  ok('쓰지 않은 새 문서는 닫으면 없어짐', await home.isVisible() && await free(l0) && !await ing.count(), await ing.count())
  await fresh()
  await type('새로쓴글')
  await close()
  ok('쓰던 새 문서는 「작성 중」으로', await said('저장하지 않은 내용은 목록의 「작성 중」에 있습니다') && await ing.count() === 1, await toast())
  await ing.locator('.open').click()
  await ready()
  await btn('취소').click()
  await home.waitFor({ timeout: 8000 }).catch(() => {})
  ok('새 문서를 취소하면 메인 화면', await home.isVisible() && !await ing.count())

  // 연 것을 빨리 바꿔 누르며 닫기
  await row('회의 1.hwpx').locator('.open').click()
  await close()
  ok('여는 도중에 닫기', await home.isVisible())
  await page.waitForTimeout(2500)
  ok('닫은 뒤 저절로 다시 열리지 않음', await home.isVisible() && !await page.locator('.list [aria-current]').count() && await free(l0), `잠금 ${await locks()}`)
  await row('회의 1.hwpx').locator('.open').click()
  await ready()
  ok('다시 열림', (await page.locator('.ttl b').innerText()) === '회의 1.hwpx')
}

if (PART === '2') {
  const each = async (name, open, change, back) => {
    await row(name).locator('.open').click()
    await open()
    await close()
    ok(`${name}: 닫으면 메인 화면, 남는 것 없음`, await home.isVisible() && await free(l0) && await kept() === 0 && await disk() === d0, `잠금 ${await locks()} 보관 ${await kept()}`)
    if (!change) return
    await row(name).locator('.open').first().click()
    await open()
    await change()
    await close()
    ok(`${name}: 고친 것은 「수정 중」`, await said('저장하지 않은 내용은 목록의 「수정 중」에 있습니다') && await ing.count() === 1 && await free(l0) && await disk() === d0, await toast())
    await ing.locator('.open').click()
    await ready()
    ok(`${name}: 다시 열면 고친 것이 있음`, await back())
    await btn('취소').click()
    await page.waitForTimeout(800)
    await close()
    ok(`${name}: 취소하면 원래대로`, await home.isVisible() && !await ing.count() && await free(l0) && await kept() === 0 && await disk() === d0, `잠금 ${await locks()} 보관 ${await kept()}`)
  }
  await each('메모.md', ready, () => page.locator('.md-edit textarea').press('Control+End').then(() => page.keyboard.type('더 쓴 글')), async () => (await page.locator('.md-edit textarea').inputValue()).includes('더 쓴 글'))
  if (process.env.EXCEL) {
    await each('01 지출결의서.xlsx', ready, async () => { const b = await page.locator('.work').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7); await page.keyboard.type('777', { delay: 40 }) }, async () => btn('취소').isVisible())
  }
  if (process.env.PDF) await each('긴 보고서.pdf', () => page.getByRole('tab', { name: '쪽 수정', exact: true }).waitFor({ timeout: 20000 }).then(() => page.waitForTimeout(800)))

  // 메인 화면에서 폴더를 더해도 메인 화면 그대로
  for (let i = 0; i < 60; i++) await put(`글 ${i}.md`, Buffer.from(`# 글 ${i}`).toString('base64'), '다른 문서')
  await page.evaluate(() => {
    window.__pick = '다른 문서'
    window.__gone = 0
    new MutationObserver(() => { if (!document.querySelector('.home')) window.__gone++ }).observe(document.body, { childList: true, subtree: true })
  })
  await btn('+ 폴더 추가').click()
  await page.locator('.dirs .n', { hasText: '다른 문서' }).waitFor({ timeout: 20000 })
  await idle()
  await page.waitForTimeout(1500)
  ok('폴더를 더해도 메인 화면', await home.isVisible() && await page.evaluate(() => window.__gone) === 0)

  // 폴더를 모두 빼면 처음 화면, 다시 고르면 메인 화면
  for (const n of ['다른 문서', '업무 문서']) {
    await btn(n + ' 빼기').click()
    await page.waitForTimeout(900)
  }
  ok('폴더를 모두 빼면 폴더 고르기', await btn('내 폴더 열기').isVisible())
  ok('폴더를 고르기 전에도 개인정보 처리방침으로 감', await page.locator('.enter').getByRole('link', { name: '개인정보 처리방침' }).getAttribute('href') === '/privacy')
  await btn('내 폴더 열기').click()
  await home.waitFor({ timeout: 20000 })
  ok('다시 고르면 메인 화면', await home.isVisible())
}
// 메인 화면 맨 아래의 개인정보 처리방침(public/privacy.html). 창 크기를 바꾸므로 맨 끝에 본다
if (PART === '1') {
  while (!await home.count()) { await close(); await page.waitForTimeout(500) }
  const [rule] = await Promise.all([page.context().waitForEvent('page'), home.getByRole('link', { name: '개인정보 처리방침' }).click()])
  await rule.waitForLoadState()
  ok('개인정보 처리방침이 새 탭으로 열림', await rule.locator('h1').innerText() === '개인정보 처리방침' && await home.isVisible())
  ok('문의할 곳이 적혀 있음', /@[\w-]+\.\w+/.test(await rule.locator('main p').last().innerText()))
  await rule.setViewportSize({ width: 360, height: 700 })
  ok('좁은 화면에서도 옆으로 넘치지 않음', await rule.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}

await finish()
