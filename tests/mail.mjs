// 화면 시험(메일 창): 메일과 첨부를 골라 확장 프로그램에 맡기는 것, 확장 프로그램이 없을 때. 진짜 메일은 열지 않는다. 먼저 npm run build. FAKE, SIZE
// 확장 프로그램 자체와 메일 화면은 extension.mjs 에서 본다
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { allow, editable, finish, ok, page, shot } from './helper.mjs'

await allow('local-fonts')
const btn = (name) => page.getByRole('button', { name, exact: true })
const dlg = page.locator('.dlg')
const inDlg = (name) => dlg.getByRole('button', { name, exact: true })
const row = (name) => page.locator('.list .row .open', { has: page.locator('b', { hasText: new RegExp('^' + name.replace(/[.()]/g, '\\$&') + '$') }) })
const toast = async (t) => { await page.waitForFunction((t) => document.querySelector('.toast')?.innerText.includes(t), t, { timeout: 8000 }).catch(() => {}); return (await page.locator('.toast').innerText()).includes(t) }
const ready = async () => { await editable(); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 30000 }); await page.waitForTimeout(300) }
const tip = async () => { await dlg.locator('.tip').waitFor(); return dlg.locator('.tip').innerText() }
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex')
const orig = (name) => hash(fs.readFileSync(path.join(process.env.FAKE, name)))
// 가짜 확장 프로그램. window.__ext = true 있음, false 새로고침해야 됨, null 없음
await page.context().addInitScript(() => {
  window.__ext = JSON.parse(sessionStorage.getItem('ext') || 'null')
  window.__sent = []
  window.addEventListener('message', async ({ data: m }) => {
    if (m?.from !== 'hgdesk-mail' || window.__ext === null) return
    if (m.type === 'open' && window.__ext) {
      const files = await Promise.all(m.files.map(async (f) => {
        const b = new Uint8Array(await f.arrayBuffer())
        return { name: f.name, type: f.type, pdf: String.fromCharCode(...b.slice(0, 5)), hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('') }
      }))
      window.__sent.push({ site: m.site, subject: m.subject, files })
    }
    window.postMessage({ from: 'hgdesk-mail-ext', id: m.id, ok: window.__ext }, location.origin)
  })
  const real = window.open
  window.__opened = []
  window.open = (u, ...a) => { if (!u.startsWith('https://mail.')) return real(u, ...a); window.__opened.push(u); return window.__shut ? null : {} }
})
const ext = async (v) => page.evaluate((v) => { sessionStorage.setItem('ext', JSON.stringify(v)); window.__ext = v }, v)
const sent = () => page.evaluate(() => window.__sent)
const opened = () => page.evaluate(() => window.__opened)
const downs = []
page.on('download', (d) => downs.push(d.path().then((p) => [d.suggestedFilename(), hash(fs.readFileSync(p))])))

await page.reload()
await btn('내 폴더 열기').click()
await ready()
await page.waitForFunction(() => !document.querySelector('.reading'), null, { timeout: 40000 })
await row('회의 1.hwpx').click()
await ready()

// 확장 프로그램이 없음: 파일을 받고 메일쓰기를 연다
await btn('메일첨부').click()
await inDlg('파일 받고 메일 열기').waitFor()
ok('없으면 받아서 첨부하라고 알림', (await dlg.innerText()).includes('받은 파일을 메일쓰기에 끌어다 첨부해 주세요') && await dlg.getByLabel('네이버').isChecked())
ok('웹 스토어로 가는 설치 단추', await dlg.getByRole('link', { name: '확장 프로그램 설치' }).getAttribute('href') === 'https://chromewebstore.google.com/detail/gjcbadjhnopenpkpmigpppnhmmkmapla')
await shot('메일_확장없음')
// 제목이 길어도 줄이 창 밖으로 나가지 않는다(12/30)
const wide = await dlg.evaluate((d) => {
  const s = d.querySelector('.hung li>span'), was = s.textContent
  s.textContent = '2026-01-02-아주 긴 이름의 프로그램 사전 사후 검사 결과 보고서 기준 점수 수정 최종본.hwpx'
  const right = (el) => el.getBoundingClientRect().right
  return { out: Math.round(Math.max(...[...d.querySelectorAll('.hung ul, .hung li button, .hung small')].map(right)) - right(d)), cut: s.scrollWidth > s.clientWidth, slide: d.querySelector('.hung ul').scrollWidth > d.querySelector('.hung ul').clientWidth, was }
})
await shot('메일_긴이름')
await dlg.locator('.hung li>span').evaluate((s, was) => { s.textContent = was }, wide.was)
ok('제목이 길어도 창 안에서 줄임', wide.out < 0 && wide.cut && !wide.slide, JSON.stringify({ ...wide, was: '' }))
await page.evaluate(() => { window.__shut = true })
await inDlg('파일 받고 메일 열기').click()
ok('크롬이 새 창을 막으면 한 번 더', await tip() === '한 번 더 눌러 주세요')
await page.evaluate(() => { window.__shut = false })
await inDlg('파일 받고 메일 열기').click()
await dlg.waitFor({ state: 'detached' })
await page.waitForTimeout(500)
ok('원래 파일 그대로 한 번만 받음', JSON.stringify(await Promise.all(downs)) === JSON.stringify([['회의 1.hwpx', orig('회의 1.hwpx')]]), JSON.stringify(await Promise.all(downs)))
ok('네이버 메일쓰기를 엶', (await opened()).at(-1) === 'https://mail.naver.com/v2/new', (await opened()).join())

// 창을 열어 둔 채 설치하고 돌아오면 바로 [메일 열기]로
await btn('메일첨부').click()
await inDlg('파일 받고 메일 열기').waitFor()
await ext(true)
await page.evaluate(() => window.dispatchEvent(new Event('focus')))
await inDlg('메일 열기').waitFor()
ok('설치하고 돌아오면 안내가 사라짐', await dlg.locator('.get').count() === 0)
await inDlg('취소').click()

// 있음: 여러 개 골라 하나 빼고, 하나는 PDF 로
await ext(true)
await row('회의 2.hwp').click({ modifiers: ['Control'] })
await row('회의 3.hwpx').click({ modifiers: ['Control'] })
await row('회의 3.hwpx').click({ button: 'right' })
await page.locator('.menu button', { hasText: '메일로 보내기' }).click()
await inDlg('메일 열기').waitFor()
ok('고른 파일이 모두 첨부에', await dlg.locator('.hung li').count() === 3 && !(await dlg.innerText()).includes('끌어다'))
await inDlg('회의 2.hwp 빼기').click()
await dlg.getByLabel('지메일').check()
await dlg.getByLabel('회의 1.hwpx 형식').selectOption('PDF')
ok('이름과 크기가 PDF 것으로', await dlg.locator('.hung li', { hasText: '회의 1.pdf' }).locator('small', { hasText: 'KB' }).waitFor({ timeout: 20000 }).then(() => true, () => false))
await shot('메일_확장있음')
await inDlg('메일 열기').dblclick()
await dlg.waitFor({ state: 'detached' })
await page.waitForTimeout(500)
let s = await sent()
ok('한 번만 맡김', s.length === 1, s.length)
ok('고른 메일, 제목은 맨 위 첨부의 이름', s[0].site === 'gmail' && s[0].subject === '회의 3', JSON.stringify(s[0]).slice(0, 200))
ok('원래 파일과 PDF', s[0].files.length === 2 && s[0].files[0].name === '회의 3.hwpx' && s[0].files[0].hash === orig('회의 3.hwpx') && s[0].files[1].name === '회의 1.pdf' && s[0].files[1].pdf === '%PDF-' && s[0].files[1].type === 'application/pdf', JSON.stringify(s[0].files))
ok('파일을 따로 받지 않음', downs.length === 1 && (await opened()).length === 2)

// 고른 메일을 기억. 창을 연 뒤 바뀐 파일은 바뀐 것으로
await page.reload()
await ready()
await row('회의 3.hwpx').click()
await ready()
await btn('메일첨부').click()
await inDlg('메일 열기').waitFor()
ok('고른 메일을 기억', await dlg.getByLabel('지메일').isChecked())
const now = await page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')
  const h = await d.getFileHandle('회의 3.hwpx')
  const w = await h.createWritable({ keepExistingData: true })
  await w.seek((await h.getFile()).size)
  await w.write('덧붙임')
  await w.close()
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await h.getFile()).arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('')
})
await inDlg('메일 열기').click()
await dlg.waitFor({ state: 'detached' })
s = await sent()
ok('바뀐 내용으로 맡김', s.at(-1).files[0].hash === now && now !== orig('회의 3.hwpx'))

// 확장 프로그램을 막 바꿈, 첨부가 없음, 파일이 없어짐
await row('회의 5.hwpx').click()
await ready()
await ext(false)
await btn('메일첨부').click()
await inDlg('메일 열기').click()
ok('끊긴 확장 프로그램이면 새로고침', await tip() === '메일을 열지 못했습니다. 화면을 새로고침하고 다시 눌러 주세요')
await shot('메일_새로고침')
await ext(true)
await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')).removeEntry('회의 5.hwpx'))
await inDlg('메일 열기').click()
await page.waitForFunction(() => document.querySelector('.dlg .tip')?.innerText.includes('찾지 못했습니다'))
ok('없어진 파일은 맡기지 않음', await tip() === '「회의 5.hwpx」 파일을 찾지 못했습니다. 빼고 다시 눌러 주세요' && (await sent()).length === s.length)
await inDlg('회의 5.hwpx 빼기').click()
await inDlg('메일 열기').click()
ok('첨부가 없으면 알림', (await tip()).startsWith('첨부할 파일이 없습니다') && (await sent()).length === s.length)
await inDlg('취소').click()

// 고치던 문서는 저장부터
await row('회의 1.hwpx').click()
await ready()
const b = await page.locator('.editor').boundingBox()
await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.4)
await page.keyboard.type('가나')
await page.waitForTimeout(500)
await btn('메일첨부').click()
ok('고치던 문서면 저장부터', await toast('고치던 내용을 먼저 저장하거나 취소해 주세요') && await dlg.count() === 0)
await finish()
