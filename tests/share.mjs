// 화면 시험(공동작업): 두 브라우저로 초대부터 함께 쓰기, 끝내기까지. 공유 서버와 함께 쓰는 편집기도 이 PC 의 것이다
import fs from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { editable, errors, finish, ok, onSure, other, page, shot, W } from './helper.mjs'

const PART = process.argv[2] || '1'
const FILE = '난방유 구입 2.hwpx'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const bar = (name, p = page) => p.locator('.bar').getByRole('button', { name, exact: true })
const calm = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 30000 }); await p.waitForTimeout(300) }
const band = (t, p = page) => p.locator('.band', { hasText: t }).waitFor({ timeout: 15000 }).then(() => true, () => false)
// 함께 쓰는 사람의 이름표가 켜짐(탈이 났다는 띠도 없음), 나 혼자임
const mate = (t = '', p = page) => p.waitForFunction((t) => !document.querySelector('.band') && [...document.querySelectorAll('.room .who b.on')].slice(1).some((b) => b.textContent.includes(t)), t, { timeout: 15000 }).then(() => true, () => false)
const alone = (p = page) => p.waitForFunction(() => document.querySelectorAll('.room .who b.on').length === 1 && document.querySelector('.room .who b.on').textContent.endsWith('(나)'), null, { timeout: 15000 }).then(() => true, () => false)
const tab = (name, p = page) => p.getByRole('tab', { name }).click()
const toast = (t, p = page) => p.locator('.toast', { hasText: t }).waitFor({ timeout: 15000 }).then(() => true, () => false)
const type = async (t, p = page) => {
  const b = await p.locator('.editor').boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await p.keyboard.press('Control+End')
  await p.keyboard.type(t)
  await p.waitForTimeout(300)
}
const textOf = (bytes) => Object.entries(unzipSync(new Uint8Array(bytes))).filter(([k]) => /section\d+\.xml$/.test(k)).map(([, v]) => strFromU8(v).replace(/<[^>]+>/g, '')).join('')
// 내 폴더의 그 파일에 든 글
const mine = async (name = FILE) => textOf(await page.evaluate(async (name) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const f = await (await (await (await root.getDirectoryHandle('총무')).getDirectoryHandle('2026년')).getFileHandle(name)).getFile()
  return [...new Uint8Array(await f.arrayBuffer())]
}, name))
// 초대받은 사람이 [내 컴퓨터에 받기]로 받은 글
const taken = async (p) => {
  const [d] = await Promise.all([p.waitForEvent('download'), bar('내 컴퓨터에 받기', p).click()])
  return { name: d.suggestedFilename(), text: textOf(fs.readFileSync(await d.path())) }
}
const pick = async () => { await page.locator('.list .open', { hasText: FILE }).first().click(); await editable(); await calm() }
const TASK = '난방유 견적 확인'
const start = async (name = '김민준', task = TASK) => {
  await bar('공동작업 시작').click()
  await page.locator('.dlg').getByLabel('할 일').fill(task)
  await page.locator('.dlg').getByLabel('내 이름').fill(name)
  await btn('시작').click()
  await page.locator('.invite b').waitFor({ timeout: 20000 })
  return page.locator('.invite b').innerText()
}
const enter = async (p, no, name) => {
  await btn('초대 번호 입력', p).click()
  await p.locator('.dlg input').first().fill(no)
  await p.locator('.dlg input').nth(1).fill(name)
  await btn('들어가기', p).click()
  await p.locator('.dlg h2', { hasText: '허락을 기다리는 중' }).waitFor()
}
const admit = async (name) => {
  await page.locator('.knock', { hasText: name }).waitFor({ timeout: 15000 })
  await page.locator('.knock').getByRole('button', { name: '허락' }).click()
}
// [끝내기]. post = 메일첨부 창까지
const quit = async (post = false) => {
  await btn('끝내기').click()
  await page.locator('.dlg').getByRole('checkbox').setChecked(post)
  await btn('저장하고 끝내기').click()
}
const snap = (p, n) => p.screenshot({ path: `tests/out/${W}_${n}.png` })
const sures = []
const yes = (t) => { sures.push(t); return true }

await onSure(yes)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await pick()

// 지금 화면의 문서에 든 글. 초대받은 사람은 [내 컴퓨터에 받기], 공유한 사람은 [저장]한 내 폴더의 파일로 본다
const shown = async (p) => {
  if (p !== page) return (await taken(p)).text
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
  await bar('저장').click()
  await toast('저장했습니다')
  return mine()
}
// 두 화면에 그 글들이 다 들 때까지. 늦어도 15초
const same = async (words, ...ps) => {
  let all = []
  for (const end = Date.now() + 15000; Date.now() < end;) {
    all = []
    for (const p of ps) all.push(await shown(p))
    if (all.every((t) => t === all[0] && words.every((w) => t.includes(w)))) return true
    await page.waitForTimeout(400)
  }
  console.log('다름', all.map((t) => words.map((w) => w + ' ' + t.includes(w)).join(', ') + ' 길이 ' + t.length).join(' | '))
  return false
}
// 초대까지 마친 두 사람
async function pair(name = '이지은', opt = undefined) {
  const no = await start()
  await btn('닫기', page.locator('.dlg')).click()
  const p = await other(opt)
  await onSure(yes, p)
  await enter(p, no, name)
  await admit(name)
  await mate('', p)
  await mate()
  await calm(p)
  return { no, p }
}
const openShared = async (p = page) => {
  await tab('공동작업', p)
  await btn('문서 열기', p).click()
}

if (PART === '1') { // 처음부터 끝까지
  const went = [] // 서버로 간 것
  let lined = 0 // 그중 이어 둔 줄로 간 것
  const watch = (p) => {
    p.on('request', (r) => { if (r.url().includes('/api/')) went.push(Buffer.concat([Buffer.from(r.url()), r.postDataBuffer() || Buffer.alloc(0)])) })
    p.on('websocket', (w) => { if (w.url().includes('/api/')) w.on('framesent', (f) => { lined++; went.push(Buffer.from(f.payload)) }) })
  }
  watch(page)
  await page.reload() // 이어 두는 줄도 지켜보게
  await page.locator('.app').waitFor({ timeout: 40000 })
  await pick()
  await type('가나다')
  await bar('공동작업 시작').click()
  ok('저장하지 않았으면 먼저 저장하라고', await page.locator('.bar .tip', { hasText: '저장한 뒤 눌러 주세요' }).waitFor().then(() => true, () => false))
  await shot('share_tip')
  await bar('저장').click()
  await toast('저장했습니다')
  await page.locator('.bar .tip').waitFor({ state: 'detached' })
  ok('저장하면 말풍선이 사라짐', true)
  await bar('공동작업 시작').click()
  await btn('시작').click()
  ok('할 일이 비면 말풍선', await page.locator('.dlg .tip', { hasText: '할 일을 입력해 주세요' }).isVisible())
  await shot('share_begin')
  await page.locator('.dlg').getByLabel('할 일').fill(TASK)
  ok('이름이 비면 말풍선', await page.locator('.dlg .tip', { hasText: '이름을 입력해 주세요' }).isVisible())
  await btn('취소').click()
  const no = await start()
  ok('초대 번호 아홉 자리', /^\d{3} \d{3} \d{3}$/.test(no), no)
  await shot('share_panel')
  await btn('닫기', page.locator('.dlg')).click()
  ok('아직 혼자', await alone())

  const p = await other()
  watch(p)
  await onSure(yes, p)
  await snap(p, 'share_start')
  await btn('초대 번호 입력', p).click()
  await btn('들어가기', p).click()
  ok('번호가 모자라면 말풍선', await p.locator('.dlg .tip', { hasText: '시작한 사람이 알려 준 9자리 번호를 입력해 주세요' }).isVisible())
  await p.locator('.dlg input').first().fill('100000001')
  await p.locator('.dlg input').nth(1).fill('이지은')
  await btn('들어가기', p).click()
  ok('없는 번호면 말풍선', await p.locator('.dlg .tip', { hasText: '없거나 끝난 번호입니다' }).waitFor().then(() => true, () => false))
  await snap(p, 'share_enter')
  await btn('취소', p).click()
  await enter(p, no, '이지은')
  await snap(p, 'share_wait')
  await page.locator('.knock', { hasText: '이지은님이 들어오려고 합니다' }).waitFor()
  await shot('share_knock')
  await admit('이지은')
  ok('허락하면 저절로 열리고 상대 이름이 보임', await mate('김민준', p))
  ok('내게도 상대 이름이 보임', await mate('이지은'))
  await calm(p)
  const got = await taken(p)
  ok('받은 파일 이름과 내용', got.name === FILE && got.text.includes('가나다'), got.name)

  await Promise.all([type('라마바라마바라마바', page), type('사아자사아자사아자', p)])
  ok('함께 친 글이 두 화면에 똑같이', await same(['라', '마', '바', '사', '아', '자'], page, p))
  await shot('share_owner')
  await snap(p, 'share_guest')
  await type('차카타', p)
  ok('이어서 친 것도 상대에게', await same(['차카타'], page, p))
  ok('탈이 없으면 띠가 없음', await page.locator('.band').count() === 0 && await p.locator('.band').count() === 0)

  await btn('초대').click()
  await shot('share_panel2')
  await btn('닫기', page.locator('.dlg')).click()
  await btn('끝내기').click()
  const asked = await page.locator('.dlg').innerText()
  ok('끝내기 앞에 저장할 곳과 보고 있는 사람을 알림', asked.includes(`업무 문서 / 총무 / 2026년 / ${FILE}`) && asked.includes('이지은님이 아직 보고 있습니다. 대화는 지워지고 되살릴 수 없습니다'), asked)
  await shot('share_end')
  await page.locator('.dlg').getByRole('checkbox').uncheck()
  await btn('저장하고 끝내기').click()
  ok('끝냈다고 알림', await toast('공동작업을 끝냈습니다'))
  const last = await mine()
  ok('끝낼 때 내 폴더에 모두 저장됨', ['가나다', '차카타'].every((t) => last.includes(t)))
  ok('상대에게 끝났다고 알림', await toast(`「${TASK}」 공동작업이 끝났습니다`, p))
  ok('상대 화면은 첫 화면으로', await btn('내 폴더 열기', p).waitFor().then(() => true, () => false))
  await editable()
  await calm()
  ok('끝낸 뒤 하던 대로 고침', await page.locator('.band').count() === 0 && await bar('이력').count() === 1)
  ok('없는 번호가 됨', (await fetch(new URL('/api/rooms/' + no.replace(/ /g, ''), page.url()))).status === 404)
  // hwpx 는 압축 파일이라 잠그지 않으면 속의 파일 이름(section0.xml)이 그대로 보인다
  const size = went.reduce((n, b) => n + b.length, 0)
  ok('서버로 간 것에 이름, 할 일, 파일 이름, 문서, 친 글이 그대로 보이지 않음', size > 10000 && lined > 5 && !['김민준', '이지은', '난방유', 'section0.xml', 'mimetype', '"who"', '차카타', '라마바', '견적 확인'].some((t) => went.some((b) => b.includes(t))), `${went.length}번(줄로 ${lined}번) ${size}바이트`)
}

if (PART === '2') { // 인터넷이 끊긴 동안 저마다 쓰고, 이어지면 합쳐진다. 끊긴 채 창을 닫아도 남는다
  let { p } = await pair()
  await p.context().setOffline(true)
  ok('끊겼다고 알림', await band('인터넷 연결이 끊겼습니다', p))
  await type('끊긴글', p)
  await type('이쪽글')
  await snap(p, 'share_off')
  ok('나간 사람은 이름표가 꺼짐', await alone())
  await p.context().setOffline(false)
  ok('이어지면 함께 쓰는 중으로', await mate('', p))
  ok('끊긴 동안 쓴 글이 합쳐짐', await same(['끊긴글', '이쪽글'], page, p))
  // 끊긴 채 쓰고 창을 닫았다가, 이어진 뒤 다시 연다
  await p.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다', p)
  await type('닫기전글', p)
  await p.waitForTimeout(1500)
  const c = p.context()
  await p.close()
  await type('그사이글')
  await c.setOffline(false)
  p = await c.newPage()
  p.setDefaultTimeout(8000)
  await p.goto(page.url())
  await onSure(yes, p)
  await openShared(p)
  await mate('', p)
  await calm(p)
  ok('다시 열면 닫기 전에 쓴 글이 올라감', await same(['닫기전글', '그사이글', '끊긴글'], page, p))
  // 잠깐 끊긴 것은 알리지 않는다
  await p.context().setOffline(true)
  await p.waitForTimeout(700)
  await p.context().setOffline(false)
  let blink = false
  for (let i = 0; i < 20; i++) { blink ||= await p.locator('.band').count() > 0; await p.waitForTimeout(100) }
  ok('잠깐 끊긴 것은 알리지 않음', !blink)
}

if (PART === '3') { // 사람: 거절, 빼기, 나가기, 공유 중인 파일 지우기, 새로고침
  const { no, p } = await pair()
  const q = await other()
  await onSure(yes, q)
  await enter(q, no, '박서연')
  await page.locator('.knock', { hasText: '박서연' }).waitFor()
  await page.locator('.knock').getByRole('button', { name: '거절' }).click()
  ok('거절하면 알림', await toast('시작한 사람이 허락하지 않았습니다', q))
  await enter(q, no, '박서연')
  await page.reload()
  await page.locator('.knock', { hasText: '박서연' }).waitFor({ timeout: 20000 })
  ok('새로고침해도 신청이 보임', (await page.locator('.knock').innerText()).includes(`「${TASK}」 공동작업에`))
  await admit('박서연')
  await mate('이지은', q)
  await page.locator('.app').waitFor()
  await openShared()
  ok('셋이 함께', await mate('이지은') && await mate('박서연') && await mate('박서연', p))
  await calm()
  await calm(q)
  await Promise.all([type('하나하나', page), type('두리두리', p), type('세찌세찌', q)])
  ok('셋이 친 글이 똑같이', await same(['하', '두', '세', '찌'], page, p, q))
  await btn('초대').click()
  await shot('share_panel3')
  await btn('이지은 빼기').click()
  ok('빼면 알림', await toast('공동작업에서 빠졌습니다', p))
  ok('빠진 사람은 첫 화면으로', await btn('내 폴더 열기', p).waitFor().then(() => true, () => false))
  ok('명단에서 빠짐', await page.locator('.people li', { hasText: '이지은' }).waitFor({ state: 'detached' }).then(() => true, () => false))
  await btn('닫기', page.locator('.dlg')).click()
  await type('네찌', q)
  ok('남은 사람은 이어 씀', await same(['네찌'], page, q))
  await btn('초대', q).click()
  await snap(q, 'share_guest_panel')
  await btn('닫기', q.locator('.dlg')).click()
  await btn('나가기', q).click()
  ok('나가면 첫 화면', await btn('내 폴더 열기', q).waitFor().then(() => true, () => false))
  ok('다시 혼자', await alone())
  await tab('폴더')
  await page.locator('.dirs .n', { hasText: '모든 폴더' }).click()
  await page.locator('.list .open', { hasText: '난방유 구입 1.hwpx' }).first().click()
  await editable()
  await calm()
  ok('다른 문서에는 띠가 없음', await page.locator('.band').count() === 0)
  const row = page.locator('.list .open', { hasText: FILE }).first()
  await row.click()
  ok('폴더에서 눌러도 공동작업으로 열림', await alone())
  await calm()
  ok('쓰던 글이 그대로', await same(['네찌'], page))
  await tab('폴더')
  await row.click({ button: 'right' })
  await page.locator('.menu').getByRole('menuitem', { name: '이름 바꾸기' }).or(page.locator('.menu button', { hasText: '이름 바꾸기' })).first().click()
  ok('공동작업에서 쓰는 동안 이름을 못 바꿈', await toast('공동작업을 끝낸 뒤 다시 눌러 주세요'))
  await page.locator('.list .row.on .del').click()
  ok('공동작업에서 쓰는 동안 못 지움', await toast('공동작업을 끝낸 뒤 다시 눌러 주세요') && !sures.some((t) => t.includes('삭제')))
}

if (PART === '4') { // 끊긴 사람이 있는 채로 공유를 끝냄, [닫기]하면 내 폴더에 저장, 빠진 사람의 못 올린 글
  const { p } = await pair()
  await type('하나둘')
  await btn('닫기', page.locator('.bar')).click()
  await page.locator('.home').waitFor({ timeout: 15000 })
  ok('[닫기]하면 내 폴더에도 저장됨', (await mine()).includes('하나둘'))
  ok('상대에게는 혼자라고', await alone(p))
  await type('혼자씀', p)
  await openShared()
  await mate()
  await calm()
  ok('다시 열면 그사이 상대가 쓴 것이 있음', await same(['하나둘', '혼자씀'], page, p))
  await p.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다', p)
  await type('못올린글', p)
  await quit()
  ok('끝냄', await toast('공동작업을 끝냈습니다'))
  await p.context().setOffline(false)
  ok('못 올린 글이 있으면 남기고 따로 저장하라고', await band('공동작업이 끝났습니다. 올리지 못한 글은 따로 저장해 주세요', p))
  await snap(p, 'share_ended')
  const [d] = await Promise.all([p.waitForEvent('download'), btn('따로 저장', p).click()])
  const t = textOf(fs.readFileSync(await d.path()))
  ok('따로 저장한 파일에 다 있음', ['하나둘', '혼자씀', '못올린글'].every((w) => t.includes(w)), d.suggestedFilename())
  ok('지우기 앞에 물음', sures.some((x) => x.includes('여기 남은 내용을 지울까요?')))
  ok('마치면 첫 화면', await btn('내 폴더 열기', p).waitFor().then(() => true, () => false))
  ok('내 파일에는 올라온 것까지만', (await mine()).includes('혼자씀') && !(await mine()).includes('못올린글'))
}

if (PART === '5') { // 이어 두는 줄(웹소켓)을 막는 인터넷
  const no = await start()
  await btn('닫기', page.locator('.dlg')).click()
  const p = await other()
  await onSure(yes, p)
  await p.addInitScript(() => { const W = window.WebSocket; window.WebSocket = function (u, x) { return u.includes('/api/') ? new W('ws://127.0.0.1:1/', x) : new W(u, x) }; Object.assign(window.WebSocket, W) })
  await p.reload()
  await enter(p, no, '이지은')
  await admit('이지은')
  ok('못 쓴다고 알림', await p.locator('.cover, .band', { hasText: /이 인터넷에서는/ }).first().waitFor({ timeout: 40000 }).then(() => true, () => false))
  await snap(p, 'share_barred')
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('WebSocket')))
}

if (PART === '6') { // 편집기가 멈추면 새로 띄워 되살린다
  const { p } = await pair()
  await type('멈추기전', p)
  await same(['멈추기전'], page, p)
  await p.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다', p)
  await type('안보낸글', p)
  await p.waitForTimeout(400)
  const studio = () => p.frames().find((f) => f.url().includes('/studio/'))
  const kill = () => studio().evaluate(() => { window.dispatchEvent(new ErrorEvent('error', { error: new WebAssembly.RuntimeError('unreachable') })) })
  await p.context().setOffline(false)
  await kill()
  await p.locator('.cover').waitFor({ timeout: 10000 })
  ok('편집기를 새로 띄우고 이어 씀', await p.locator('.cover').waitFor({ state: 'detached', timeout: 40000 }).then(() => true, () => false) && await mate('', p))
  ok('쓰던 글이 남음', await same(['멈추기전', '안보낸글'], page, p))
  await type('멈춘뒤', p)
  ok('멈춘 뒤에도 써짐', await same(['멈춘뒤'], page, p))
  const at = Date.now()
  for (let i = 0; i < 4 && Date.now() - at < 30000; i++) {
    await kill().catch(() => {})
    await p.waitForTimeout(600)
    if (await p.locator('.cover', { hasText: '새로고침해 주세요' }).count()) break
    await p.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  }
  ok('같은 자리에서 자꾸 멈추면 그만두고 알림', await p.locator('.cover', { hasText: '편집기가 멈췄습니다. 쓰던 글은 남아 있으니 새로고침해 주세요' }).waitFor({ timeout: 8000 }).then(() => true, () => false))
  await snap(p, 'share_dead')
}

if (PART === '7') { // 같은 사람의 탭 두 개, 지워지기 전 알림, 새로고침
  const { p } = await pair()
  await type('앞글', p)
  await same(['앞글'], page, p)
  const t2 = await p.context().newPage()
  await t2.goto(page.url())
  await openShared(t2)
  ok('다른 탭에서는 그 탭에서 쓰라고', await t2.locator('.cover', { hasText: '다른 탭에서 쓰고 있는 문서입니다' }).waitFor({ timeout: 20000 }).then(() => true, () => false))
  ok('쓰던 탭은 그대로', await mate('', p))
  await t2.close()
  await type('빨리친글', p)
  await p.reload() // 막 친 채로 새로고침
  await openShared(p)
  await mate('', p)
  await calm(p)
  ok('새로고침해도 이어 씀', await same(['앞글', '빨리친글'], page, p))
  await type('늦은글', p)
  await p.waitForTimeout(1500)
  await page.addInitScript(() => { if (window.top !== window) return; const real = Date.now; Date.now = () => real() + 9 * 86400e3 })
  await page.reload()
  await page.locator('.knock', { hasText: '지워집니다' }).waitFor({ timeout: 20000 })
  await shot('share_soon')
  ok('지워지기 전에 알림', /공동작업이 \d+월 \d+일\([월화수목금토일]\)에 지워집니다/.test(await page.locator('.knock').innerText()), (await page.locator('.knock p').innerText()))
  await btn('내 폴더에 저장').click()
  ok('내 폴더에 저장됨', await toast('저장했습니다') && (await mine()).includes('늦은글'))
  ok('알림이 사라짐', await page.locator('.knock').waitFor({ state: 'detached' }).then(() => true, () => false))
}

if (PART === '8') { // 옛 형식(hwp), 공유 중 다른 프로그램이 그 파일을 고침
  const read = (name) => page.evaluate(async (name) => {
    const walk = async (d) => { for await (const c of d.values()) { if (c.kind === 'file' && c.name === name) return c; if (c.kind === 'directory' && !c.name.startsWith('한결')) { const r = await walk(c); if (r) return r } } return null }
    const h = await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'))
    return h && [...new Uint8Array(await (await h.getFile()).arrayBuffer())]
  }, name)
  const HWP = '회의 4.hwp'
  await page.locator('.list .open', { hasText: HWP }).first().click()
  await editable()
  await calm()
  const was = await read(HWP)
  const { p } = await pair()
  await type('옛형식', p)
  await p.waitForTimeout(1500)
  // 다른 프로그램이 내 폴더의 파일을 고침
  await page.evaluate(async (b) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    const w = await (await (await root.getDirectoryHandle('회의 휴가')).getFileHandle('회의 4.hwp')).createWritable()
    await w.write(new Uint8Array(b))
    await w.close()
  }, await read('회의 2.hwp'))
  await quit()
  await toast('공동작업을 끝냈습니다')
  const two = await read('회의 4 (2).hwp')
  ok('남이 고친 내 파일은 덮지 않음', JSON.stringify(await read(HWP)) === JSON.stringify(await read('회의 2.hwp')))
  ok('공유한 것은 새 이름으로, 옛 형식 그대로', two?.[0] === 0xD0 && two?.[1] === 0xCF && JSON.stringify(two) !== JSON.stringify(was), two?.length + '바이트')
  await editable()
  ok('새 이름의 파일이 열림', (await page.locator('.ttl').getAttribute('title')).endsWith('회의 4 (2).hwp'))
}

if (PART === '9') { // 메일에 붙는 것은 공유 최신본
  await page.evaluate(() => { // 가짜 확장 프로그램
    window.__sent = []
    window.addEventListener('message', async ({ data: m }) => {
      if (m?.from !== 'hgdesk-mail') return
      if (m.type === 'open') window.__sent.push(await Promise.all(m.files.map(async (f) => ({ name: f.name, bytes: [...new Uint8Array(await f.arrayBuffer())] }))))
      window.postMessage({ from: 'hgdesk-mail-ext', id: m.id, ok: true }, location.origin)
    })
  })
  const { p } = await pair()
  const guest = async (t) => { await type(t, p); await same([t], p); await page.waitForTimeout(700) }
  const send = async () => {
    const dlg = page.locator('.dlg', { hasText: '메일첨부' })
    await dlg.getByRole('button', { name: '메일 열기', exact: true }).click()
    await dlg.waitFor({ state: 'detached' })
    const s = await page.evaluate(() => window.__sent.pop())
    return s.map((f) => ({ name: f.name, text: textOf(f.bytes) }))
  }
  const row = (name = FILE) => page.locator('.list .open', { hasText: name }).first()
  const menu = async (name) => { await row(name).click({ button: 'right' }); await page.locator('.menu button', { hasText: '메일로 보내기' }).click() }
  await guest('첫째메일')
  await tab('폴더')
  await menu()
  let s = await send()
  ok('목록의 [메일로 보내기]도 최신본', s.length === 1 && s[0].name === FILE && s[0].text.includes('첫째메일'), s.map((f) => f.name).join())
  // 다른 프로그램이 내 폴더의 파일을 고쳤으면 공유한 것은 새 이름으로 저장되고, 그 파일이 붙는다
  const spoil = (name) => page.evaluate(async (name) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    const at = await (await root.getDirectoryHandle('총무')).getDirectoryHandle('2026년')
    const b = await (await (await at.getFileHandle('난방유 구입 1.hwpx')).getFile()).arrayBuffer()
    const w = await (await at.getFileHandle(name)).createWritable()
    await w.write(b)
    await w.close()
  }, name)
  await guest('둘째메일')
  await spoil(FILE)
  await bar('메일첨부').click()
  s = await send()
  const TWO = FILE.replace('.hwpx', ' (2).hwpx')
  ok('[메일첨부]는 새 이름으로 저장한 공유 문서를 붙임', s.length === 1 && s[0].name === TWO && s[0].text.includes('둘째메일'), s.map((f) => f.name).join())
  await guest('셋째메일')
  await spoil(TWO)
  await menu(TWO)
  s = await send()
  ok('목록에서도 새 이름의 것', s.length === 1 && s[0].name === FILE.replace('.hwpx', ' (3).hwpx') && s[0].text.includes('셋째메일'), s.map((f) => f.name).join())
  // 공유하지 않은 파일은 하던 대로
  await menu('난방유 구입 1.hwpx')
  s = await send()
  ok('공유하지 않은 파일은 그대로', s.length === 1 && s[0].name === '난방유 구입 1.hwpx', s.map((f) => f.name).join())
  // 끊겨서 최신본인지 알 수 없으면 붙이지 않고 알린다
  await page.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다')
  await menu(FILE.replace('.hwpx', ' (3).hwpx'))
  ok('끊기면 알리고 붙이지 않음', await toast('인터넷 연결을 확인하고 다시 눌러 주세요') && await page.locator('.dlg').count() === 0)
  await page.context().setOffline(false)
}

if (PART === '10') { // 느린 인터넷(가고 오는 데 저마다 0.3~1초)
  const lag = () => 300 + Math.random() * 700
  const { p } = await pair()
  await p.routeWebSocket(/\/api\//, (w) => {
    const s = w.connectToServer()
    const line = (to) => { let last = Promise.resolve(); return (m) => { const t = new Promise((r) => { setTimeout(r, lag()) }); last = last.then(() => t).then(() => { try { to.send(m) } catch { /* 닫혔다 */ } }) } }
    w.onMessage(line(s))
    s.onMessage(line(w))
  })
  await p.reload()
  await openShared(p)
  await mate('', p)
  await calm(p)
  await Promise.all([type('가나다라마바사아자차카타파하'.repeat(3), page), type('하파타카차자아사바마라다나가'.repeat(3), p)])
  ok('느려도 같은 글', await same(['가', '하'], page, p))
  await type('느린데서친글', p)
  ok('느린 쪽이 친 글도 상대에게', await same(['느린데서친글'], page, p))
}

// 쉬지 않고 친다. 친 글자 수를 돌려준다
const busyType = async (p, c, ms) => {
  await type(c, p)
  let n = 1
  for (const end = Date.now() + ms; Date.now() < end; n++) { await p.keyboard.type(c); await p.waitForTimeout(60) }
  return n
}
const count = (t, c) => t.split(c).length - 1
if (PART === '11') { // 고친 것이 많이 쌓인 문서를 혼자 열면 새 바탕을 올린다
  const { p } = await pair()
  const [a, b] = await Promise.all([busyType(page, '갸', 24000), busyType(p, '뎌', 24000)])
  const all = await same(['갸', '뎌'], page, p)
  const text = await shown(p)
  ok('둘이 24초 동안 쉬지 않고 쳐도 빠진 글자 없이 같음', all && count(text, '갸') === a && count(text, '뎌') === b, `${count(text, '갸')}/${a}, ${count(text, '뎌')}/${b}`)
  await p.context().close()
  await alone()
  let vers = 0
  page.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/doc')) vers++ })
  await btn('닫기', page.locator('.bar')).click()
  await page.locator('.home').waitFor({ timeout: 15000 })
  await openShared()
  await alone()
  await calm()
  ok('새 바탕을 올림', vers === 1, vers + '번')
  await type('바탕뒤글')
  const last = await same(['바탕뒤글'], page) && await mine()
  ok('바탕이 바뀐 뒤에도 그대로 이어 씀', count(last || '', '갸') === a && count(last || '', '뎌') === b)
}
if (PART === '12') { // 둘이 쓰는 중에 바탕이 자꾸 바뀐다. 2000개마다 바꾸는 것을 12개마다로 줄여서 본다
  let cut = 0
  const less = (p) => p.route(/localhost:\d+\/assets\/index-[^/]+\.js$/, async (r) => {
    const res = await r.fetch()
    const body = (await res.text()).replace(/=2e3(?=,\w+=31457280)/, () => { cut++; return '=12' })
    await r.fulfill({ response: res, body })
  })
  await less(page)
  await page.reload()
  await page.locator('.app').waitFor({ timeout: 40000 })
  await pick()
  const { no, p } = await pair()
  await less(p)
  await p.reload()
  await openShared(p)
  await mate('', p)
  await calm(p)
  if (cut !== 2) throw new Error('줄인 것 ' + cut)
  let vers = 0
  let late = 0 // 그 사이 남이 쳐서 서버가 새 바탕을 받지 않음(409). 다음에 다시 바꾼다
  for (const x of [page, p]) {
    x.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/doc')) vers++ })
    x.on('response', (r) => { if (r.request().method() === 'PUT' && r.url().endsWith('/doc') && r.status() === 409) late++ })
  }
  // 바탕은 손을 멈춘 사이에 바뀐다. 치다 쉬다 한다
  const go = async (x, c) => {
    await type(c, x)
    let n = 1
    for (let i = 0; i < 7; i++) {
      for (let k = 0; k < 22; k++) { await x.keyboard.type(c); n++; await x.waitForTimeout(50) }
      await x.waitForTimeout(1300 + Math.random() * 1200)
    }
    return n
  }
  const [a, b] = await Promise.all([go(page, '갸'), go(p, '뎌')])
  const all = await same(['갸', '뎌'], page, p)
  const text = await shown(p)
  ok('바탕이 바뀜', vers > late, `${vers}번, 받지 않은 것 ${late}번 ${no}`)
  for (; late; late--) { const i = errors.findIndex((e) => e.includes('409')); if (i >= 0) errors.splice(i, 1) } // 위에서 센 것만 뺀다
  ok('바탕이 바뀌는 동안 친 글자도 빠짐없이 같음', all && count(text, '갸') === a && count(text, '뎌') === b, `${count(text, '갸')}/${a}, ${count(text, '뎌')}/${b}`)
}
if (PART === '13') { // 다 저장됐으면 닫을 때 묻지 않고, 편집기가 함께 쓰는 문서를 따로 남기지 않는다
  const { p } = await pair()
  await type('가온', page)
  await type('나래', p)
  await same(['가온', '나래'], page, p)
  // 편집기는 10초 쉬면 복구용으로 저장한다
  await page.waitForTimeout(12000)
  const left = (x) => x.frames().find((f) => f.url().includes('hangyeol-desk-editor')).evaluate(async () => {
    if (!(await indexedDB.databases()).some((d) => d.name === 'rhwpStudioAutosave')) return 0
    const db = await new Promise((ok, no) => { const r = indexedDB.open('rhwpStudioAutosave'); r.onsuccess = () => ok(r.result); r.onerror = no })
    let n = 0
    for (const s of db.objectStoreNames) n += await new Promise((ok) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => ok(r.result) })
    db.close()
    return n
  })
  const n = [await left(page), await left(p)]
  ok('편집기가 따로 남긴 것 없음', n.every((x) => x === 0), n.join(', '))
  let asked = 0
  p.on('dialog', async (d) => { asked++; await d.dismiss() })
  await p.context().setOffline(true)
  await type('못보낸글', p)
  await p.close({ runBeforeUnload: true })
  await page.waitForTimeout(1500)
  ok('못 보낸 글이 있으면 닫기 전에 물음', asked === 1 && !p.isClosed(), asked + '번')
  await p.context().setOffline(false)
  await same(['못보낸글'], page, p)
  await page.waitForTimeout(1500)
  asked = 0
  await p.close({ runBeforeUnload: true })
  await page.waitForTimeout(1500)
  ok('다 올라갔으면 묻지 않고 닫힘', asked === 0 && p.isClosed(), asked + '번')
}
// 대화 칸에 보이는 것들. 말은 「글」, 알림은 그대로
const talk = (p = page) => p.locator('.talk li').evaluateAll((l) => l.map((x) => (x.className === 'sys' ? x.textContent : `${x.querySelector('b')?.textContent || ''}「${x.querySelector('p').textContent}」${x.querySelector('time')?.textContent || ''}`)))
const say = async (t, p = page) => { await p.getByPlaceholder('메시지 입력').fill(t); await p.getByPlaceholder('메시지 입력').press('Enter') }
const heard = (t, p = page) => p.locator('.talk li:not(.out) p', { hasText: t }).waitFor({ timeout: 15000 }).then(() => true, () => false)
if (PART === '14') { // 대화
  const went = []
  const { no, p } = await pair()
  for (const x of [page, p]) x.on('request', (r) => { if (r.url().includes('/api/')) went.push(r.postData() || '') })
  await say('구청에서 온 서식입니다')
  ok('보낸 말이 상대에게', await heard('구청에서', p))
  await say('네, 넣을게요', p)
  await say('오늘까지요?', p)
  ok('상대 말이 내게', await heard('오늘까지요?'))
  const [a, b] = [await talk(), await talk(p)]
  const TIME = /오[전후] \d+:\d\d/g
  ok('날짜, 들어온 사람, 이름과 시각', /^\d+월 \d+일\([월화수목금토일]\)$/.test(a[0]) && a[1] === '이지은님이 들어왔습니다' && a.slice(2).map((x) => x.replace(TIME, '')).join() === '「구청에서 온 서식입니다」,이지은「네, 넣을게요」,「오늘까지요?」' && TIME.test(a.at(-1)), a.join(' / '))
  ok('상대 화면에도 같은 차례', b.slice(2).map((x) => x.replace(TIME, '')).join() === '김민준「구청에서 온 서식입니다」,「네, 넣을게요」,「오늘까지요?」', b.join(' / '))
  const input = page.getByPlaceholder('메시지 입력')
  await input.fill('첫 줄')
  await input.press('Shift+Enter')
  await page.keyboard.type('둘째 줄')
  ok('Shift+Enter 는 줄바꿈', await input.inputValue() === '첫 줄\n둘째 줄')
  await btn('보내기').click()
  ok('[보내기]로도 보냄', await heard('둘째 줄', p) && await input.inputValue() === '')
  await btn('보내기').click()
  await shot('room_talk')
  await snap(p, 'room_talk_guest')
  // 폴더 탭에 있으면 새 메시지 수가 보인다
  await tab('폴더')
  await say('표 한 줄 더 넣었어요', p)
  ok('폴더 탭에 있으면 새 메시지 수', await page.locator('.sides .fresh', { hasText: '1' }).waitFor({ timeout: 8000 }).then(() => true, () => false))
  await shot('room_fresh')
  await tab('공동작업')
  ok('공동작업 탭을 열면 사라짐', await page.locator('.sides .fresh').waitFor({ state: 'detached' }).then(() => true, () => false) && await heard('한 줄 더'))
  // 끊긴 채 보내고 창을 닫았다 열어도 한 번만 간다
  await p.context().setOffline(true)
  await say('끊겼을 때 쓴 말', p)
  ok('끊기면 연결되면 보낸다고', await p.locator('.talk .out time', { hasText: '연결되면 보냅니다' }).waitFor({ timeout: 15000 }).then(() => true, () => false))
  await p.getByPlaceholder('메시지 입력').fill('쓰다 만 말')
  const c = p.context()
  await p.close()
  await c.setOffline(false)
  const p2 = await c.newPage()
  p2.setDefaultTimeout(8000)
  await p2.goto(page.url())
  ok('다시 열면 못 보낸 말이 감', await heard('끊겼을 때 쓴 말'))
  await tab('공동작업', p2)
  ok('쓰다 만 말도 남음', await p2.getByPlaceholder('메시지 입력').inputValue() === '쓰다 만 말')
  ok('말은 한 번씩만', (await talk()).filter((x) => x.includes('끊겼을 때')).length === 1 && (await talk(p2)).length === (await talk()).length, (await talk(p2)).join(' / '))
  // 문서를 닫아도 대화는 이어진다. 나중에 들어온 사람도 앞의 말을 본다
  await btn('닫기', page.locator('.bar')).click()
  await page.locator('.home').waitFor()
  await say('문서 닫고 쓴 말', p2)
  ok('문서를 닫아도 대화가 옴', await heard('문서 닫고 쓴 말') && await btn('문서 열기').isVisible())
  const q = await other()
  await enter(q, no, '박서연')
  await admit('박서연')
  ok('나중에 들어온 사람도 앞의 말을 봄', await heard('구청에서', q) && await heard('문서 닫고', q))
  ok('누가 들어왔는지 알림', await page.locator('.talk .sys', { hasText: '박서연님이 들어왔습니다' }).waitFor().then(() => true, () => false))
  await onSure(yes, q)
  await btn('나가기', q).click()
  ok('나가도 알림', await page.locator('.talk .sys', { hasText: '박서연님이 나갔습니다' }).waitFor().then(() => true, () => false))
  ok('서버로 간 것에 대화가 그대로 보이지 않음', went.length > 4 && !went.some((x) => /구청|한 줄/.test(x)))
  await quit(true)
  ok('끝내고 메일첨부 창까지', await page.locator('.dlg', { hasText: '메일첨부' }).filter({ hasText: FILE }).waitFor({ timeout: 20000 }).then(() => true, () => false))
  await shot('room_end_mail')
}
if (PART === '15') { // 마감
  await bar('공동작업 시작').click()
  const box = page.locator('.dlg select')
  await box.waitFor()
  const list = await box.locator('option').allTextContents()
  ok('마감은 오늘부터 이레 뒤까지', list.length === 8 && list.every((t) => /^\d+월 \d+일\([월화수목금토일]\)$/.test(t)), list.join(' '))
  ok('처음 고른 마감은 평일', !/[토일]\)$/.test(await box.locator('option:checked').textContent()), await box.locator('option:checked').textContent())
  const soon = String(Date.now() + 22000)
  await box.locator('option').first().evaluate((o, v) => { o.value = v }, soon)
  await box.selectOption(soon)
  await page.locator('.dlg').getByLabel('할 일').fill(TASK)
  await page.locator('.dlg').getByLabel('내 이름').fill('김민준')
  await btn('시작').click()
  const no = await page.locator('.invite b').innerText()
  await btn('닫기', page.locator('.dlg')).click()
  const p = await other()
  await enter(p, no, '이지은')
  await admit('이지은')
  await mate('', p)
  await calm(p)
  await type('마감전글', p)
  ok('마감 앞에는 함께 씀', await same(['마감전글'], page, p))
  ok('마감이 지나면 볼 수만 있다고', await page.locator('.band', { hasText: '마감이 지났습니다. [끝내기]를 누르면 내 폴더에 저장됩니다' }).waitFor({ timeout: 25000 }).then(() => true, () => false) && await band('마감이 지나 볼 수만 있습니다', p))
  await p.waitForTimeout(7000)
  await calm(p)
  await calm()
  await type('마감뒤글', p)
  await shot('room_late')
  await snap(p, 'room_late_guest')
  const t = await taken(p)
  ok('마감 뒤에 친 것은 들어가지 않음', t.text.includes('마감전글') && !t.text.includes('마감뒤글'))
  await say('마감 뒤에도 말은 돼요', p)
  ok('대화는 됨', await heard('마감 뒤에도') && await page.locator('.room .tag', { hasText: '마감 지남' }).isVisible())
  await p.reload()
  await openShared(p)
  ok('다시 열어도 보기로 열림', await band('마감이 지나 볼 수만 있습니다', p))
  await calm(p)
  ok('다시 연 것도 같은 글', (await taken(p)).text === t.text)
  await quit()
  ok('끝내면 내 폴더에 저장됨', await toast('공동작업을 끝냈습니다') && (await mine()).includes('마감전글') && !(await mine()).includes('마감뒤글'))
  await editable()
  ok('끝낸 뒤 다시 고침', await page.locator('.band').count() === 0 && await bar('이력').count() === 1)
}
if (PART === '16') { // 앱을 새로 올린 뒤, 새로고침하지 않은 사람과 새 판을 연 사람이 한 방에 있다
  // 그 사람의 앱이 새 판인 것처럼 판 번호만 올려 보낸다
  const newer = (p) => p.routeWebSocket(/\/api\/rooms\//, (w) => {
    const s = w.connectToServer()
    w.onMessage((m) => s.send(typeof m === 'string' ? m.replace(/^(\{"k":"join".*"v":)(\d+)\}$/, (_, a, v) => `${a}${+v + 1}}`) : m))
  })
  const { no, p } = await pair()
  await type('둘다옛판', p)
  ok('판이 같으면 함께 씀', await same(['둘다옛판'], page, p))
  await newer(p)
  await p.reload()
  await openShared(p)
  await calm(p)
  ok('옛 판에 새로고침하라는 띠', await band('한결데스크가 업데이트됐습니다'))
  await shot('share_old')
  ok('새 판에는 띠가 없음', await p.locator('.band').count() === 0)
  await type('옛판에서쓴글')
  await type('새판에서쓴글', p)
  await page.waitForTimeout(1500)
  ok('새로고침 전에는 섞이지 않음', !(await taken(p)).text.includes('옛판에서쓴글'))
  await btn('끝내기').click()
  await page.locator('.dlg').getByRole('checkbox').setChecked(false)
  await btn('저장하고 끝내기').click()
  ok('새로고침 전에는 끝내지 못함', await toast('새로고침한 뒤 다시 눌러 주세요'))
  await btn('취소').click()
  let asked = 0
  page.on('dialog', async (d) => { asked++; await d.accept() })
  await newer(page)
  await page.locator('.band').getByRole('button', { name: '새로고침' }).click()
  await page.locator('.app').waitFor({ timeout: 40000 })
  await tab('공동작업')
  await btn('문서 열기').click({ timeout: 3000 }).catch(() => {}) // helper 가 맨 위 문서를 먼저 눌렀으면 벌써 열려 있다
  await calm()
  ok('닫을지 묻지 않고 새로고침됨', asked === 0, asked + '번')
  ok('새로고침하면 쓰던 글까지 합쳐짐', await same(['둘다옛판', '옛판에서쓴글', '새판에서쓴글'], page, p), no)
  ok('띠가 사라짐', await page.locator('.band').count() === 0)
}
if (/2|4|6|9|13|14/.test(PART)) errors.splice(0, errors.length, ...errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))) // 일부러 끊어서 난 것
if (errors.length) console.log(errors.join('\n'))
await finish()
