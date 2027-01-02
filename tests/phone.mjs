// 화면 시험(휴대폰): 파일을 골라 시작하고, 초대 주소로 들어온 AI(PC 크기 브라우저)와 대화하며 고치고, 내보내고 끝내기까지. npm run build 뒤에
// 1 엑셀, 2 한글, 3 첫 화면·못 여는 파일·돌아오기, 4 워드, 5 휴대폰으로 초대받기·AI 가 보는 화면. FAKE, EXCEL, WORD 는 다른 시험과 같다
import fs from 'node:fs'
import path from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { finish, ok, onSure, other } from './helper.mjs'

const PART = process.argv[2] || '1'
// 배율은 1로 둔다. 2로 흉내 내면 창 속 편집기의 그림 크기가 실제와 달라진다
const PHONE = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] }
const btn = (name, p) => p.getByRole('button', { name, exact: true })
const tab = (name, p) => p.getByRole('tab', { name })
const seen = (l, timeout = 20000) => l.first().waitFor({ timeout }).then(() => true, () => false)
const shot = (p, n) => p.screenshot({ path: `tests/out/phone_${n}.png` })
const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((r) => { setTimeout(r, 200) }) } return false }
const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.phone button,.dlg button')].every((b) => { const r = b.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth + 1) }))

const me = await other(PHONE)
await me.context().addInitScript(() => { delete window.showDirectoryPicker }) // 아이폰에는 폴더 고르기가 없다
await me.reload()
let yes = true
const sures = []
await onSure((t) => { sures.push(t); return yes }, me)
const choose = (f) => me.locator('input[type=file]').setInputFiles(f)
const start = async (f) => {
  await choose(f)
  await seen(me.locator('.dlg'))
  await shot(me, PART + '_begin')
  ok('시작 창이 화면 안에 듦', await noScroll(me))
  await btn('시작', me).click()
  ok('이름을 넣으라고 알림', await seen(me.locator('.dlg .tip')))
  await me.locator('.dlg').getByLabel('내 이름').fill('가람')
  await btn('시작', me).click()
  ok('[피클 부르기] 창이 열림', await seen(me.locator('.dlg h2', { hasText: '피클 부르기' })))
}
// 복사한 말에 든 주소로 들어온다
const call = async () => {
  await btn('부르는 말 복사', me).click()
  await seen(me.locator('.toast', { hasText: '복사했습니다' }))
  await shot(me, PART + '_call')
  ok('부르기 창이 화면 안에 듦', await noScroll(me))
  const text = await me.evaluate(() => navigator.clipboard.readText())
  await btn('닫기', me).click()
  const url = /https?:\/\/\S+/.exec(text)[0]
  const ai = await other()
  await ai.goto(url)
  ok('번호와 이름이 채워져 있음', await until(async () => await ai.locator('.dlg input').nth(1).inputValue().catch(() => '') === '피클') && /^\d{3} \d{3} \d{3}$/.test(await ai.locator('.dlg input').first().inputValue()))
  await btn('들어가기', ai).click()
  ok('휴대폰에 허락을 물음', await seen(me.locator('.knock', { hasText: '피클' })))
  await shot(me, PART + '_knock')
  await btn('허락', me.locator('.knock')).click()
  return { ai, text }
}
const talk = async (p, t) => { await p.getByLabel('메시지 입력').fill(t); await btn('보내기', p).click() }
const save = async () => {
  await btn('내보내기', me).click()
  await seen(me.locator('.dlg button.primary:enabled'))
  await shot(me, PART + '_out')
  const [d] = await Promise.all([me.waitForEvent('download'), btn('휴대폰에 저장', me).click()])
  const at = `tests/out/phone_${PART}${path.extname(d.suggestedFilename())}`
  await d.saveAs(at)
  return { name: d.suggestedFilename(), bytes: fs.readFileSync(at) }
}
const textOf = (bytes, part) => Object.entries(unzipSync(new Uint8Array(bytes))).filter(([k]) => part.test(k)).map(([, v]) => strFromU8(v).replace(/<[^>]+>/g, '')).join('')
// 두 손가락을 from 에서 to 만큼 벌린다
const pinch = async (x, y, from, to) => {
  const c = await me.context().newCDPSession(me)
  const send = (type, d) => c.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: x - d / 2, y, id: 1 }, { x: x + d / 2, y, id: 2 }] : [] })
  await send('touchStart', from)
  for (let i = 1; i <= 20; i++) { await send('touchMove', from + (to - from) * i / 20); await me.waitForTimeout(16) }
  await send('touchEnd')
  await me.waitForTimeout(600)
}
// 문서를 누르고 끝에 쓴다
const write = async (title, t) => {
  const b = await me.locator(title).boundingBox()
  await me.touchscreen.tap(b.x + b.width / 2, b.y + b.height * 0.4)
  await me.waitForTimeout(500)
  await me.keyboard.press('Control+End')
  await me.keyboard.type(t, { delay: 40 })
  await me.waitForTimeout(1200)
}

if (PART === '1') {
  const frame = async (p) => (await p.locator('iframe[title="함께 쓰는 엑셀"]').elementHandle()).contentFrame()
  const run = async (p, id, q = {}) => (await frame(p)).evaluate(([id, q]) => window.gridcraft.execute(id, q), [id, q])
  const csv = async (p) => (await frame(p)).evaluate(async () => { const r = await window.gridcraft.execute('file.saveBytes', { format: 'csv', drafts: 'leave' }); return new TextDecoder().decode(Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))) })
  await start(path.join(process.env.EXCEL, '물품 대장.xlsx'))
  const { ai, text } = await call()
  ok('부르는 말에 번호와 할 일', /\d{3} \d{3} \d{3}/.test(text) && text.includes('대화'))
  await ai.locator('iframe[title="함께 쓰는 엑셀"]').waitFor({ timeout: 30000 })
  await ai.locator('.cover').waitFor({ state: 'detached', timeout: 40000 })
  await talk(me, 'E4를 2424로 고쳐 주세요')
  ok('내 말이 피클에게', await seen(ai.locator('.talk p', { hasText: 'E4를 2424로' })))
  await run(ai, 'selection.set', { range: 'E4' })
  await (await frame(ai)).evaluate(() => document.querySelector('canvas').focus())
  await ai.keyboard.type('2424', { delay: 20 })
  await ai.keyboard.press('Enter')
  ok('문서 탭에 고친 표시', await seen(me.locator('.phone-tabs .stir')))
  await talk(ai, 'E4를 2424로 바꿨습니다')
  ok('피클의 말이 대화에', await seen(me.locator('.talk p', { hasText: 'E4를 2424로' })))
  await shot(me, '1_talk')
  await tab('문서', me).click()
  ok('문서를 보면 표시가 지워짐', await until(async () => !await me.locator('.phone-tabs .stir').count()))
  ok('고친 것이 휴대폰 문서에', (await csv(me)).includes('2424'))
  await me.waitForTimeout(1200)
  await shot(me, '1_doc')
  await talk(ai, '더 고칠 것이 있나요?')
  ok('대화 탭에 새 글 수', await seen(me.locator('.phone-tabs .fresh', { hasText: '1' })))
  ok('단추가 모두 화면 안에 듦', await noScroll(me))
  // 손가락으로 칸을 두 번 눌러 직접 고치기
  const b = await me.locator('iframe[title="함께 쓰는 엑셀"]').boundingBox()
  const [x, y] = [b.x + 150, b.y + 330]
  await me.touchscreen.tap(x, y)
  await me.waitForTimeout(60)
  await me.touchscreen.tap(x, y)
  await me.waitForTimeout(400)
  await me.keyboard.type('직접 씀')
  await me.keyboard.press('Enter')
  ok('휴대폰에서 직접 쓴 것이 피클 화면에', await until(async () => (await csv(ai)).includes('직접 씀')))
  await shot(me, '1_typed')
  const f = await save()
  ok('내보낸 파일이 엑셀', f.name === '물품 대장.xlsx' && f.bytes[0] === 0x50 && f.bytes.length > 2000, f.name + ' ' + f.bytes.length)
  await btn('목록', me).click()
  ok('목록에 그 문서', await seen(me.locator('.phone-list b', { hasText: '물품 대장' })))
  await shot(me, '1_list')
  await btn('끝내기', me).click()
  ok('끝낸 뒤 첫 화면', await seen(btn('문서 고르기', me)) && await until(async () => !await me.locator('.phone-list').count()))
  ok('내보낸 뒤라 경고 없음', sures.some((t) => t.includes('끝낼까요') && !t.includes('내보내지 않은')), sures.at(-1))
  ok('피클은 문서에서 나감', await until(async () => !await ai.locator('.room .say').count()))
}

if (PART === '2') {
  const file = '난방유 구입 2.hwpx'
  await start(path.join(process.env.FAKE, file))
  const { ai } = await call()
  const hwp = (p) => p.locator('.editor iframe')
  await ai.locator('.bar .ttl').waitFor({ timeout: 30000 })
  await until(async () => await ai.locator('.editor:not([inert])').count() === 1, 40000)
  const r = await hwp(ai).boundingBox()
  await ai.mouse.click(r.x + r.width / 2, r.y + r.height / 2)
  await ai.keyboard.type('pickle', { delay: 40 })
  ok('문서 탭에 고친 표시', await seen(me.locator('.phone-tabs .stir')))
  await tab('문서', me).click()
  await me.waitForTimeout(1500)
  await shot(me, '2_doc')
  ok('단추가 모두 화면 안에 듦', await noScroll(me))
  const wide = await Promise.all(me.frames().map((f) => f.evaluate(() => { const c = document.querySelector('#scroll-container'); return c ? c.scrollWidth - c.clientWidth : 0 }).catch(() => 0)))
  ok('쪽이 너비에 맞아 옆으로 밀리지 않음', wide.every((n) => n <= 0), wide.join(' '))
  const size = async () => (await Promise.all(me.frames().map((f) => f.evaluate(() => document.querySelector('#scroll-content canvas')?.getBoundingClientRect().width || 0).catch(() => 0)))).find(Boolean)
  const was = await size()
  await pinch(200, 400, 120, 240)
  await shot(me, '2_big')
  ok('두 배로 벌리면 문서가 두 배로', Math.abs(await size() / was - 2) < 0.1, await size() / was)
  ok('화면은 커지지 않음', await me.evaluate(() => visualViewport.scale) === 1)
  await write('.editor iframe', 'finger')
  await shot(me, '2_typed')
  const f = await save()
  const body = textOf(f.bytes, /section\d+\.xml$/)
  ok('내보낸 한글에 둘이 쓴 글', f.name === file && body.includes('pickle') && body.includes('finger'), f.name)
  await talk(ai, '고쳤습니다')
  yes = false
  await tab('대화', me).click()
  await ai.mouse.click(r.x + r.width / 2, r.y + r.height / 2)
  await ai.keyboard.type('more', { delay: 40 })
  ok('내보낸 뒤에 고친 것도 표시', await seen(me.locator('.phone-tabs .stir')))
  await btn('목록', me).click()
  await btn('끝내기', me).click()
  ok('내보내지 않은 것이 있으면 알림', await until(async () => sures.at(-1)?.includes('내보내지 않은')), sures.at(-1))
  ok('취소하면 그대로', await me.locator('.phone-list b').count() === 1)
}

if (PART === '3') {
  ok('첫 화면에 두 단추', await seen(btn('문서 고르기', me)) && await btn('초대 번호 입력', me).count() === 1)
  await me.waitForTimeout(600)
  await shot(me, '3_first')
  ok('단추가 모두 화면 안에 듦', await noScroll(me))
  const toast = (t) => seen(me.locator('.toast', { hasText: t }), 15000)
  await choose({ name: '사진.png', mimeType: 'image/png', buffer: Buffer.from('x') })
  ok('다른 형식은 알림', await toast('문서를 골라 주세요'))
  await choose(path.join(process.env.EXCEL, '암호.xlsx'))
  ok('암호 걸린 엑셀', await toast('암호를 풀고'))
  await choose(path.join(process.env.EXCEL, '깨진 엑셀.xlsx'))
  ok('깨진 엑셀', await toast('PC에서 열리는지') || await toast('암호를 풀고'))
  await btn('초대 번호 입력', me).click()
  await seen(me.locator('.dlg'))
  await shot(me, '3_enter')
  ok('입장 창이 화면 안에 듦', await noScroll(me))
  await btn('취소', me).click()
  await start(path.join(process.env.EXCEL, '견적 가나상사.xlsx'))
  await btn('닫기', me).click()
  await talk(me, '잘 있나요')
  await seen(me.locator('.talk .me p'))
  await me.getByLabel('메시지 입력').fill('쓰다 만 말')
  await me.reload() // 피클 앱에 다녀오는 사이 브라우저가 화면을 비운 것과 같다
  ok('다시 열면 그 문서로', await seen(me.locator('.phone-head h1', { hasText: '견적 가나상사' })))
  ok('대화와 쓰던 말이 남음', await seen(me.locator('.talk .me p', { hasText: '잘 있나요' })) && await me.getByLabel('메시지 입력').inputValue() === '쓰다 만 말')
  await me.goBack()
  ok('휴대폰의 뒤로 가기는 목록으로', await seen(me.locator('.phone-list')))
  await me.locator('.phone-list .go').click()
  ok('목록에서 다시 열기', await seen(me.locator('.phone-tabs')))
  await me.evaluate(() => { location.hash = 'in=123456789&name=%ED%94%BC%ED%81%B4' })
  ok('열어 둔 창에서 초대 주소를 눌러도', await seen(me.locator('.dlg h2', { hasText: '초대 번호로' })) && await me.evaluate(() => !location.hash))
}

if (PART === '4') {
  await start(path.join(process.env.WORD, '공문.docx'))
  const { ai } = await call()
  const open = (p) => until(async () => await p.locator('.sheet-view:not(.off):not([inert]) iframe[title="함께 쓰는 워드"]').count() === 1, 45000)
  ok('피클 화면에 워드가 열림', await open(ai))
  const r = await ai.locator('iframe[title="함께 쓰는 워드"]').boundingBox()
  await ai.mouse.click(r.x + r.width / 2, r.y + 300)
  await ai.keyboard.type('pickle', { delay: 40 })
  ok('문서 탭에 고친 표시', await seen(me.locator('.phone-tabs .stir')))
  await tab('문서', me).click()
  await me.waitForTimeout(1500)
  await shot(me, '4_doc')
  ok('단추가 모두 화면 안에 듦', await noScroll(me))
  await write('iframe[title="함께 쓰는 워드"]', 'finger')
  await shot(me, '4_typed')
  const f = await save()
  const body = textOf(f.bytes, /^word\/document\.xml$/)
  ok('내보낸 워드에 둘이 쓴 글', f.name === '공문.docx' && body.includes('pickle') && body.includes('finger'), f.name)
}

if (PART === '5') {
  await start(path.join(process.env.EXCEL, '물품 대장.xlsx'))
  const no = (await me.locator('.dlg p.num').innerText()).replace(/\D/g, '')
  const { ai } = await call()
  await ai.setViewportSize({ width: 1280, height: 800 }) // AI 의 브라우저가 흔히 쓰는 크기
  await ai.locator('iframe[title="함께 쓰는 엑셀"]').waitFor({ timeout: 30000 })
  await ai.locator('.cover').waitFor({ state: 'detached', timeout: 40000 })
  await ai.waitForTimeout(1000)
  await shot(ai, '5_ai')
  const you = await other(PHONE)
  await onSure(() => true, you)
  await btn('초대 번호 입력', you).click()
  await you.locator('.dlg input').first().fill(no)
  await you.locator('.dlg').getByLabel('내 이름').fill('나래')
  await btn('들어가기', you).click()
  await seen(me.locator('.knock', { hasText: '나래' }))
  await btn('허락', me.locator('.knock')).click()
  ok('휴대폰 손님이 들어옴', await seen(you.locator('.phone-tabs')))
  ok('손님에게는 [피클 부르기]가 없음', await btn('피클 부르기', you).count() === 0)
  await talk(you, '안녕하세요')
  ok('손님의 말이 닿음', await seen(me.locator('.talk p', { hasText: '안녕하세요' })))
  await btn('피클 부르기', me).click()
  await shot(me, '5_people')
  await btn('피클 빼기', me).click()
  ok('피클을 뺄 수 있음', await until(async () => await me.locator('.who b').count() === 2) && await until(async () => !await ai.locator('.room .say').count()))
  await btn('닫기', me).click()
  await btn('목록', you).click()
  await btn('나가기', you).click()
  ok('손님이 나감', await seen(btn('문서 고르기', you)) && await until(async () => await me.locator('.who b').count() === 1))
}
await finish()
