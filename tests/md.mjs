// 화면 시험(md): 보기·찾기·인쇄, 고쳐 저장·이력·되돌리기, 저장 사고, 두 탭·보관. 먼저 npm run build. FAKE = 가짜 한글 폴더, PART = 1 ~ 4
import { editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const PART = process.env.PART || process.argv[2] || '1234'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const ready = async (p = page) => { await p.waitForTimeout(200); await p.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 30000 }); await p.waitForTimeout(200) }
const MEET = '# 회의 준비\r\n\r\n작성일: 2026. 3. 4.\r\n\r\n| 품목 | 수량 |\r\n|---|--:|\r\n| **토너** | 3 |\r\n\r\n- [x] 자료 인쇄\r\n- [ ] 자리 배치\r\n\r\n첫 줄<br>둘째 줄 <!-- 숨긴 글 -->\r\n\r\n'
  + '<script>window.__x=1</script><img src=x onerror="window.__x=1"><div class="app" style="position:fixed" onclick="window.__x=1">상자</div>\r\n\r\n[나쁜 곳](javascript:window.__x=1) [좋은 곳](https://example.com/) [옆 파일](옛글.md)\r\n\r\n![약도](https://example.com/a.png)\r\n'
const put = (name, body, p = page) => p.evaluate(async ([name, body]) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('메모', { create: true })
  const w = await (await d.getFileHandle(name, { create: true })).createWritable()
  await w.write(typeof body === 'string' ? body : new Uint8Array(body))
  await w.close()
}, [name, body])
// 폴더와 이력 속 md 파일 { 자리: 내용 }
const disk = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, at) => {
    for await (const c of d.values()) {
      if (c.kind === 'directory') await walk(c, at + c.name + '/')
      else if (c.name.endsWith('.md')) out[at + c.name] = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await (await c.getFile()).arrayBuffer())
    }
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'), '')
  return out
})
const hist = (d, name) => Object.entries(d).filter(([k]) => k.startsWith(`한결데스크 이력/메모/${name}/`)).map(([, v]) => v)
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ dirty: d.dirty, t: new TextDecoder().decode(d.bytes) }))) } }
}))
const pick = async (name, p = page) => {
  await p.locator('.dirs .n', { hasText: '메모' }).click()
  const rows = p.locator('.list .row:not(:has(.ing)) .open')
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).click()
    if ((await p.locator('.ttl').getAttribute('title')).endsWith(' / ' + name)) return ready(p)
  }
  throw new Error(name + ' 없음')
}
const box = (p = page) => p.locator('.md-edit textarea')
// 파일을 누르면 자판은 목록에 남으므로 글 칸으로 옮긴다
const start = async (p = page) => { await editable(p); await box(p).waitFor(); await p.waitForTimeout(200); await box(p).focus() }
const toast = () => page.locator('.toast').innerText()
const saved = async () => { await page.keyboard.press('Control+s'); await page.waitForFunction(() => /저장했습니다|못했습니다|않았습니다/.test(document.querySelector('.toast')?.textContent), null, { timeout: 10000 }); await page.waitForTimeout(500) }
const setup = async (p = page) => { await p.locator('.app').waitFor({ timeout: 40000 }); await p.locator('.reading').waitFor({ state: 'detached', timeout: 40000 }); await p.waitForTimeout(300) }
let yes = true
const asked = []
page.on('dialog', (d) => { asked.push(d.type() + ':' + d.message()); if (yes) d.accept(); else d.dismiss() })
await onSure((m) => { asked.push(m); return yes })

await put('회의 준비.md', MEET)
await put('옛글.md', [0xB0, 0xA1, 0xB3, 0xAA, 0xB4, 0xD9])
await put('빈 글.md', '')
await put('README.MD', '\uFEFF가\n나\r\n다\n')
await btn('내 폴더 열기').click()
await setup()

if (PART.includes('1')) {
  await pick('회의 준비.md')
  let m = page.locator('.md-edit .look .md')
  ok('열면 바로 고칠 수 있음', await box().count() === 1 && await btn('저장').isEnabled() && await btn('취소').count() === 0)
  ok('폴더와 파일 이름', (await text('.ttl')).replace(/\s+/g, ' ') === '업무 문서 / 메모 회의 준비.md' && (await page.locator('.ttl').getAttribute('title')) === '업무 문서 / 메모 / 회의 준비.md')
  ok('표·할 일·줄바꿈', await m.locator('td').count() === 2 && await m.locator('input[type=checkbox]:disabled').count() === 2 && await m.locator('br').count() === 1)
  ok('오른쪽 정렬', await m.locator('td').nth(1).evaluate((e) => getComputedStyle(e).textAlign) === 'right')
  ok('숨긴 글은 안 보임', !(await m.innerText()).includes('숨긴 글'))
  await m.getByText('상자').click()
  ok('파일 속 코드가 돌지 않음', await page.evaluate(() => window.__x === undefined) && await m.locator('script,img,[style],[class],[onclick]').count() === 0)
  ok('링크는 인터넷 주소만', await m.locator('a[href]').count() === 1 && await m.locator('a[href="https://example.com/"][target=_blank][rel*=noopener]').count() === 1)
  ok('그림은 이름만', (await m.innerText()).includes('[그림: 약도]'))
  await shot('m1_보기')
  ok('목록에 md 그림', await page.locator('.list img.text').count() === 4)
  await page.getByRole('searchbox').fill('회의 준비')
  await page.waitForTimeout(500)
  ok('찾으면 글 속 날짜', (await page.locator('.list .row', { hasText: '회의 준비' }).first().innerText()).includes('2026.3.4.'))
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(300)
  await page.getByRole('searchbox').fill('토너 자리배치')
  await page.waitForTimeout(400)
  ok('글 속 찾기', (await text('.list')).includes('회의 준비'), (await text('.list')).replace(/\n/g, ' ').slice(0, 90))
  await page.getByRole('searchbox').fill('')
  await pick('옛글.md')
  m = page.locator('.md-view .md') // 보기만 할 수 있는 글
  ok('옛 한글 형식도 보임', (await m.innerText()) === '가나다')
  await page.waitForTimeout(500)
  ok('옛 한글 형식은 고치지 않음', (await toast()).includes('UTF-8') && await box().count() === 0, await toast())
  // 인쇄
  await page.evaluate(() => {
    const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() {
      if (this.className !== 'paper') return real.call(this)
      return { print: () => { const d = this.contentDocument; window.__out = { name: document.title, t: d.body.innerText, h1: getComputedStyle(d.querySelector('h1')).fontSize, td: getComputedStyle(d.querySelector('td')).borderTopWidth, flow: getComputedStyle(d.body).overflow } } }
    } })
  })
  await pick('회의 준비.md')
  await btn('인쇄').click()
  await page.waitForFunction(() => window.__out, null, { timeout: 15000 })
  const o = await page.evaluate(() => window.__out)
  ok('인쇄', o.name === '회의 준비' && o.t.includes('토너') && o.h1 === '24px' && o.td === '1px' && o.flow === 'visible', JSON.stringify(o).slice(0, 160))
  await page.locator('.list .row .open').first().click()
  await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
  await page.locator('.list .row .open').first().click()
  await ready()
  ok('한글 문서로 돌아가면 md 는 사라짐', await page.locator('.md-view, .md-edit').count() === 0 && await page.locator('.editor iframe').count() === 1)
}

if (PART.includes('2')) {
  await pick('회의 준비.md')
  await start()
  ok('고치기 전에는 [취소]가 없음', await btn('취소').count() === 0)
  await page.waitForTimeout(1600)
  ok('열기만 하면 고친 것이 아님', (await drafts()).every((d) => !d.dirty))
  ok('첫 글자에서 시작', await box().evaluate((e) => document.activeElement === e && e.selectionStart === 0))
  await page.keyboard.press('Control+End')
  await page.keyboard.type('## 덧붙임\n끝 글')
  await page.waitForTimeout(300)
  ok('오른쪽에 바로 보임', (await page.locator('.look h2').last().innerText()) === '덧붙임')
  await shot('m2_고치기')
  await page.waitForTimeout(1500)
  ok('저절로 보관', (await drafts()).some((d) => d.dirty && d.t.endsWith('끝 글')))
  await saved()
  let d = await disk()
  ok('고친 줄만 달라짐', d['메모/회의 준비.md'] === MEET + '## 덧붙임\r\n끝 글', JSON.stringify(d['메모/회의 준비.md'].slice(-20)))
  ok('바꾸기 전 것이 이력에', hist(d, '회의 준비.md').length === 1 && hist(d, '회의 준비.md')[0] === MEET)
  await saved()
  ok('두 번 저장해도 그대로', Object.keys(await disk()).length === Object.keys(d).length, await toast())
  await btn('이력').click()
  await page.waitForTimeout(600)
  ok('이력에 바뀐 글', (await text('.hist')).includes('덧붙임'), (await text('.hist')).replace(/\n/g, ' '))
  await shot('m3_이력')
  await page.locator('.hist .ver').nth(1).click()
  await ready()
  ok('옛 판 보기', !(await text('.md-view')).includes('덧붙임'))
  await btn('이때로 되돌리기').click()
  await page.waitForFunction(() => document.querySelector('.toast').textContent.includes('되돌렸습니다'), null, { timeout: 10000 })
  d = await disk()
  ok('되돌리고, 고친 것도 이력에 남음', d['메모/회의 준비.md'] === MEET && hist(d, '회의 준비.md').some((t) => t.endsWith('끝 글')))
  await btn('이력 닫기').click().catch(() => {})
}

if (PART.includes('3')) {
  // 다른 프로그램이 고친 파일은 덮지 않는다
  await pick('회의 준비.md')
  await start()
  await page.keyboard.type('내 글 ')
  await put('회의 준비.md', '# 남이 고침\n')
  await saved()
  let d = await disk()
  ok('남이 고친 것을 덮지 않음', d['메모/회의 준비.md'] === '# 남이 고침\n' && d['메모/회의 준비 (2).md']?.startsWith('내 글 # 회의'), await toast())
  // 다 지우고 저장, 빈 파일에 쓰고 저장
  await page.waitForTimeout(500)
  await pick('README.MD')
  await start()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('라')
  await saved()
  ok('섞인 줄바꿈과 맨 앞 표시가 그대로', (await page.evaluate(async () => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('메모')
    return [...new Uint8Array(await (await (await d.getFileHandle('README.MD')).getFile()).arrayBuffer())].map((x) => x.toString(16).padStart(2, '0')).join('')
  })) === 'efbbbfeab0800aeb82980d0aeb8ba40aeb9dbc')
  await pick('빈 글.md')
  await start()
  await page.keyboard.type('첫 글')
  await saved()
  ok('빈 파일에 쓰고 저장', (await disk())['메모/빈 글.md'] === '첫 글', await toast())
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await saved()
  d = await disk()
  ok('다 지우고 저장', d['메모/빈 글.md'] === '' && hist(d, '빈 글.md').includes('첫 글') && (await toast()).includes('저장했습니다'), await toast())
  // 이력을 못 남기면 저장하지 않는다
  await page.keyboard.type('다시')
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.getDirectoryHandle
    window.__undo = () => { FileSystemDirectoryHandle.prototype.getDirectoryHandle = real }
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) { return n === '한결데스크 이력' ? Promise.reject(new DOMException('', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await saved()
  await page.evaluate(() => window.__undo())
  ok('빈 파일은 남길 이력이 없어 저장됨', (await disk())['메모/빈 글.md'] === '다시')
  await page.keyboard.type(' 또')
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.getDirectoryHandle
    window.__undo = () => { FileSystemDirectoryHandle.prototype.getDirectoryHandle = real }
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) { return n === '한결데스크 이력' ? Promise.reject(new DOMException('', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await page.waitForTimeout(3200)
  await saved()
  ok('이력을 못 남기면 저장하지 않음', (await disk())['메모/빈 글.md'] === '다시' && (await toast()).includes('이력'), await toast())
  await page.evaluate(() => window.__undo())
  await page.waitForTimeout(3200)
  await saved()
  ok('다시 누르면 저장', (await disk())['메모/빈 글.md'] === '다시 또', await toast())
}

if (PART.includes('4')) {
  // 다른 문서로 옮겼다 와도 이어 쓴다
  await pick('회의 준비.md')
  await start()
  await page.keyboard.type('옮기기 전 ')
  await pick('README.MD')
  ok('옮기면 바로 보관', (await drafts()).some((d) => d.dirty && d.t.startsWith('옮기기 전 ')))
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await box().waitFor()
  ok('돌아오면 이어 씀', (await box().inputValue()).startsWith('옮기기 전 '))
  // 보관하기 전에 새로고침
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('새로고침 전 ')
  asked.length = 0
  await page.reload()
  await setup()
  ok('보관 전에 닫으면 묻는다', asked.some((x) => x.startsWith('beforeunload')))
  await btn('이어 쓰기').click()
  await box().waitFor()
  ok('새로고침 뒤 이어 쓰기', (await box().inputValue()).startsWith('새로고침 전 옮기기 전 '), JSON.stringify((await box().inputValue()).slice(0, 20)))
  // 두 탭
  const two = await page.context().newPage()
  await two.goto(page.url())
  await setup(two)
  await two.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await two.waitForTimeout(600)
  ok('두 탭에서 함께 고치지 못함', (await two.locator('.work').innerText()).includes('다른 탭') && await box(two).count() === 0)
  await two.close()
  // 보관함이 고장 나도 저장은 된다
  await page.bringToFront()
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('', 'QuotaExceededError') } })
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('고장 ')
  await page.waitForTimeout(1800)
  ok('보관 못 하면 알림', (await toast()).includes('보관하지 못했습니다'), await toast())
  await page.waitForTimeout(3200)
  await saved()
  ok('그래도 폴더에 저장', (await disk())['메모/회의 준비.md'].startsWith('고장 새로고침 전 '), await toast())
  await page.reload()
  await setup()
  // 버리기, 고치는 중에 폴더 빼기
  await pick('README.MD')
  await start()
  await page.keyboard.type('버릴 글')
  await page.waitForTimeout(1600)
  yes = false
  await btn('취소').click()
  await page.waitForTimeout(300)
  ok('버리기를 취소하면 그대로', (await box().inputValue()).startsWith('버릴 글'))
  yes = true
  await btn('취소').click()
  await page.waitForTimeout(800)
  ok('버리기', (await drafts()).every((d) => !d.t.includes('버릴 글')) && !(await disk())['메모/README.MD']?.includes('버릴'))
  await pick('빈 글.md')
  await start()
  await page.keyboard.type('빼기 전')
  await btn('업무 문서 빼기').click()
  await btn('내 폴더 열기').waitFor()
  await page.waitForTimeout(300)
  ok('폴더를 빼도 보관', (await drafts()).some((d) => d.t === '빼기 전'))
}
await finish()
