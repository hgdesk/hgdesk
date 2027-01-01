// 화면 시험(엑셀 공유): 두 브라우저로 초대부터 함께 쓰기, 끝내기까지. EXCEL = tests/excel/make_view.py 가 만든 폴더. npm run build 뒤에
import fs from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { editable, errors, finish, ok, onSure, other, page, shot, W } from './helper.mjs'

const PART = process.argv[2] || '1'
const FILE = process.env.NAME || '물품 대장.xlsx'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const bar = (name, p = page) => p.locator('.bar').getByRole('button', { name, exact: true })
// [끝내기]. 메일첨부 창은 열지 않는다
const quit = async () => {
  await tab('공동작업')
  await btn('끝내기').click()
  await page.locator('.dlg').getByRole('checkbox').setChecked(false)
  await btn('저장하고 끝내기').click()
}
const seen = (l, timeout = 15000) => l.first().waitFor({ timeout }).then(() => true, () => false)
const calm = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 40000 }); await p.waitForTimeout(300) }
const band = (t, p = page) => seen(p.locator('.band', { hasText: t }))
// 함께 쓰는 사람의 이름표가 켜짐(탈이 났다는 띠도 없음), 나 혼자임
const mate = (p = page) => p.waitForFunction(() => !document.querySelector('.band') && document.querySelectorAll('.room .who b.on').length > 1, null, { timeout: 15000 }).then(() => true, () => false)
const alone = (p = page) => p.waitForFunction(() => document.querySelectorAll('.room .who b.on').length === 1 && document.querySelector('.room .who b.on').textContent.endsWith('(나)'), null, { timeout: 15000 }).then(() => true, () => false)
const tab = (name, p = page) => p.getByRole('tab', { name }).click()
const toast = (t, p = page) => seen(p.locator('.toast', { hasText: t }))
const snap = (p, n) => p.screenshot({ path: `tests/out/${W}_${n}.png` })
const sures = []
const yes = (t) => { sures.push(t); return true }
const frame = async (p = page) => (await p.locator('iframe[title="함께 쓰는 엑셀"]').elementHandle()).contentFrame()
const run = async (p, id, q = {}) => (await frame(p)).evaluate(([id, q]) => window.gridcraft.execute(id, q), [id, q])
const focus = async (p) => (await frame(p)).evaluate(() => document.querySelector('canvas').focus())
const csv = async (p) => (await frame(p)).evaluate(async () => {
  const r = await window.gridcraft.execute('file.saveBytes', { format: 'csv', drafts: 'leave' })
  return new TextDecoder().decode(Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0)))
})
const type = async (p, cell, t) => { await run(p, 'selection.set', { range: cell }); await focus(p); await p.keyboard.type(t, { delay: 20 }) }
const enter = async (p, cell, t) => { await type(p, cell, t); await p.keyboard.press('Enter'); await p.waitForTimeout(100) }
// 두 화면이 같고 그 글들이 다 들 때까지. 늦어도 15초
const same = async (words, ...ps) => {
  let all = []
  for (const end = Date.now() + 15000; Date.now() < end;) {
    all = await Promise.all(ps.map(csv))
    if (all.every((t) => t === all[0] && words.every((w) => t.includes(w)))) return true
    await page.waitForTimeout(200)
  }
  console.log('다름', all.map((t) => words.map((w) => w + ' ' + t.includes(w)).join(', ')).join(' | '), '\n' + all.map((t) => t.slice(0, 900)).join('\n---\n'))
  return false
}
// 내 폴더의 그 파일
const mine = async (name = FILE) => {
  const b = await page.evaluate(async (name) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('엑셀')
    const h = await d.getFileHandle(name).catch(() => null)
    return h && [...new Uint8Array(await (await h.getFile()).arrayBuffer())]
  }, name)
  return b && Object.fromEntries(Object.entries(unzipSync(new Uint8Array(b))).map(([k, v]) => [k, strFromU8(v)]))
}
const words = (z) => Object.entries(z).filter(([k]) => /sharedStrings|worksheets\/sheet/.test(k)).map(([, v]) => v).join('')
const pick = async (name = FILE) => { await page.locator('.dirs .n', { hasText: '엑셀' }).first().click(); await page.locator('.list .open', { hasText: name }).first().click(); await editable(); await calm() }
const start = async (name = '김민준') => {
  await bar('공동작업 시작').click()
  await page.locator('.dlg').getByLabel('할 일').fill('물품 수량 확인')
  await page.locator('.dlg').getByLabel('내 이름').fill(name)
  await btn('시작').click()
  await page.locator('.invite b').waitFor({ timeout: 20000 })
  const no = await page.locator('.invite b').innerText()
  await btn('닫기', page.locator('.dlg')).click()
  return no
}
const join = async (no, name, opt) => {
  const p = await other(opt)
  await onSure(yes, p)
  await btn('초대 번호 입력', p).click()
  await p.locator('.dlg input').first().fill(no)
  await p.locator('.dlg input').nth(1).fill(name)
  await btn('들어가기', p).click()
  await page.locator('.knock', { hasText: name }).waitFor({ timeout: 15000 })
  await page.locator('.knock').getByRole('button', { name: '허락' }).click()
  await mate(p)
  await calm(p)
  return p
}
const pair = async (name = '이지은', opt = undefined) => {
  const no = await start()
  await alone()
  await calm()
  return { no, p: await join(no, name, opt) }
}
const openShared = async (p = page) => {
  await tab('공동작업', p)
  await btn('문서 열기', p).click()
}

if (PART === '5') { // 엑셀 프로그램이 모르는 꾸밈을 넣어 둔다. 줄이 밀리면 옛 자리에 둘 수 없어 빠진다
  const z = unzipSync(new Uint8Array(fs.readFileSync(`${process.env.EXCEL}/${FILE}`)))
  const s = 'xl/worksheets/sheet1.xml'
  z[s] = strToU8(strFromU8(z[s]).replace('</worksheet>', '<extLst><ext uri="{0A0A0A0A-0000-4000-8000-00000000000A}"><hg:memo xmlns:hg="urn:hg">A5</hg:memo></ext></extLst></worksheet>'))
  z['xl/other.bin'] = strToU8('프로그램이 모르는 것')
  await page.evaluate(async ([name, b]) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('엑셀')
    const w = await (await d.getFileHandle(name)).createWritable()
    await w.write(new Uint8Array(b))
    await w.close()
  }, [FILE, [...zipSync(z)]])
}

await onSure(yes)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await pick()

if (PART === '1') { // 처음부터 끝까지
  const before = await mine()
  const { p } = await pair()
  await enter(page, 'H20', '가나다')
  await enter(p, 'I20', '라마바')
  ok('서로 쓴 것이 두 화면에', await same(['가나다', '라마바'], page, p))
  await type(page, 'H22', '치는')
  await run(p, 'home.insertRows', { rows: '3:4' })
  await page.waitForTimeout(900)
  await focus(page)
  await page.keyboard.type('중에', { delay: 20 })
  await shot('xl_owner')
  await snap(p, 'xl_guest')
  await page.keyboard.press('Enter')
  ok('치는 중에 남이 줄을 넣어도 이어짐', await same(['치는중에'], page, p) && (await csv(p)).split('\n')[23].includes('치는중에'))
  await type(page, 'H26', '저장직전')
  await page.keyboard.press('Control+s')
  ok('Ctrl+S 로 내 폴더에 저장', await toast('저장했습니다'))
  const saved = await mine()
  ok('치던 칸까지 저장됨', ['가나다', '라마바', '치는중에', '저장직전'].every((t) => words(saved).includes(t)))
  const parts = (z) => Object.keys(z).filter((k) => !k.endsWith('calcChain.xml')).sort().join() // 계산 차례는 엑셀이 다시 만든다
  ok('원래 파일의 부품이 그대로', parts(before) === parts(saved), Object.keys(before).filter((k) => !(k in saved)).join())
  const [d] = await Promise.all([p.waitForEvent('download'), bar('내 컴퓨터에 받기', p).click()])
  ok('초대받은 사람이 받은 파일', d.suggestedFilename() === FILE && words(Object.fromEntries(Object.entries(unzipSync(new Uint8Array(fs.readFileSync(await d.path())))).map(([k, v]) => [k, strFromU8(v)]))).includes('저장직전'), d.suggestedFilename())
  await enter(p, 'I30', '마지막')
  await quit()
  ok('끝냈다고 알림', await toast('공동작업을 끝냈습니다'))
  ok('끝낼 때 모두 저장됨', words(await mine()).includes('마지막'))
  ok('상대에게 끝났다고 알림', await toast('공동작업이 끝났습니다', p))
  await editable()
  await calm()
  ok('끝낸 뒤 하던 대로 고침', await page.locator('.band').count() === 0 && await bar('이력').count() === 1 && await page.locator('iframe[title="함께 쓰는 엑셀"]').count() === 0)
}

if (PART === '2') { // 끊긴 동안 저마다 쓰고, 이어지면 합쳐진다. 끊긴 채 창을 닫아도 남는다
  let { p } = await pair()
  await p.context().setOffline(true)
  ok('끊겼다고 알림', await band('인터넷 연결이 끊겼습니다', p))
  await enter(p, 'H20', '끊긴글')
  await run(p, 'home.insertRows', { rows: '10:10' })
  await enter(page, 'I20', '이쪽글')
  await run(page, 'home.deleteRows', { rows: '5:5' })
  await p.context().setOffline(false)
  ok('이어지면 함께 쓰는 중으로', await mate(p))
  ok('끊긴 동안 쓴 것이 합쳐짐', await same(['끊긴글', '이쪽글'], page, p))
  await p.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다', p)
  await enter(p, 'H24', '닫기전글')
  await type(p, 'H25', '치다가')
  await p.waitForTimeout(500)
  const c = p.context()
  await p.close()
  await enter(page, 'I24', '그사이글')
  await run(page, 'home.insertRows', { rows: '2:2' })
  await c.setOffline(false)
  p = await c.newPage()
  p.setDefaultTimeout(8000)
  await p.goto(page.url())
  await onSure(yes, p)
  ok('공동작업에 올리지 못한 글이 있다고', await tab('공동작업', p).then(() => seen(p.locator('.room .tag', { hasText: '올리지 못한 글' }))))
  await openShared(p)
  await mate(p)
  await calm(p)
  await focus(p)
  await p.keyboard.type('이어서', { delay: 20 })
  await p.keyboard.press('Enter')
  ok('다시 열면 치던 칸까지 이어 씀', await same(['닫기전글', '그사이글', '치다가이어서'], page, p))
}

if (PART === '3') { // 새로고침, 다른 문서에 다녀오기, 셋이 함께, 편집기가 멈춤
  const { no, p } = await pair()
  await enter(p, 'H20', '첫글')
  await type(p, 'H21', '새로고침')
  await p.waitForTimeout(300)
  await p.reload()
  await openShared(p)
  await mate(p)
  await calm(p)
  await p.waitForTimeout(500)
  await snap(p, 'xl_reload')
  await focus(p)
  await p.keyboard.press('Enter')
  ok('새로고침해도 치던 칸까지', await same(['첫글', '새로고침'], page, p))
  await type(page, 'H23', '옮겨가기')
  await tab('폴더')
  await page.locator('.list .open', { hasText: '견적 가나상사' }).first().click()
  await editable()
  await calm()
  ok('다른 엑셀에는 띠가 없음', await page.locator('.band').count() === 0)
  ok('떠날 때 치던 칸이 올라감', await same(['옮겨가기'], p) && await alone(p))
  await tab('폴더')
  await page.locator('.list .open', { hasText: FILE }).first().click()
  await mate()
  await calm()
  ok('돌아오면 그대로', await same(['옮겨가기'], page, p))
  const q = await join(no, '박서연')
  await calm()
  await Promise.all([page, p, q].map(async (x, i) => { for (let k = 0; k < 6; k++) { await run(x, 'cell.set', { cell: `${'HIJ'[i]}${30 + k}`, input: `${'갑을병'[i]}${k}` }); if (k === 3) await run(x, 'home.insertRows', { rows: `${12 + i}:${12 + i}` }) } }))
  ok('셋이 함께 쳐도 똑같이', await same(['갑0', '을5', '병5'], page, p, q))
  await run(p, 'selection.set', { range: 'B6:C8' })
  await run(q, 'selection.set', { range: 'D10' })
  await page.waitForTimeout(700)
  await shot('xl_three')
  // 엑셀 프로그램이 멈춘다
  await type(p, 'H40', '멈추기전')
  await p.waitForTimeout(300)
  await (await frame(p)).evaluate(() => { parent.postMessage({ type: 'gridcraft:live', say: { k: 'dead', why: '시험', kept: '' } }, location.origin) })
  ok('멈추면 새로 띄움', await seen(p.locator('.cover')) && await p.locator('.cover').waitFor({ state: 'detached', timeout: 40000 }).then(() => true, () => false) && await mate(p))
  await enter(p, 'H41', '멈춘뒤')
  ok('멈춘 뒤에도 써짐', await same(['멈춘뒤', '갑0'], page, p, q))
}

if (PART === '4') { // 바탕을 새로 간다: 많이 고친 뒤 혼자 열면 새 바탕이 올라가고, 다음 사람은 거기서 연다. 원래 꾸밈은 내 폴더에 그대로
  const before = await mine()
  const { no, p } = await pair()
  const base = () => page.evaluate(async (no) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('hgdesk'); r.onsuccess = () => ok(r.result) })
    const v = await new Promise((ok) => { const r = db.transaction('live').objectStore('live').get(no.replace(/ /g, '') + '/base'); r.onsuccess = () => ok(r.result) })
    db.close()
    return v
  }, no)
  for (let k = 0; k < 56; k++) {
    await Promise.all([run(page, 'cell.set', { cell: `H${20 + k}`, input: `가${k}` }), run(p, 'cell.set', { cell: `I${20 + k}`, input: `나${k}` })])
    await page.waitForTimeout(430)
  }
  ok('많이 고쳐도 똑같이', await same(['가55', '나55'], page, p))
  ok('쓰는 동안은 처음 바탕', (await base()).ver === 1)
  await btn('닫기', p.locator('.bar')).click()
  await alone()
  await tab('폴더')
  await page.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  await page.locator('.list .open', { hasText: '견적 가나상사' }).first().click()
  await calm()
  await openShared()
  await calm()
  ok('혼자 다시 열면 새 바탕', (await base()).ver === 2, JSON.stringify({ n: (await base()).n }))
  await openShared(p)
  await calm(p)
  ok('다음 사람은 새 바탕에서', await same(['가0', '가55', '나0', '나55'], page, p))
  await Promise.all([enter(page, 'H80', '새 바탕 위 하나'), enter(p, 'I80', '새 바탕 위 둘')])
  await run(p, 'home.bold', {})
  ok('새 바탕 위에서도 서로', await same(['새 바탕 위 하나', '새 바탕 위 둘'], page, p))
  await page.keyboard.press('Control+s')
  ok('저장', await toast('저장했습니다'), await page.locator('.toast').allInnerTexts().then((l) => l.join(' / ')))
  const saved = await mine()
  const parts = (z) => Object.keys(z).filter((k) => !k.endsWith('calcChain.xml')).sort().join() // 계산 차례는 엑셀이 다시 만든다
  ok('원래 파일의 부품이 그대로', parts(before) === parts(saved), Object.keys(before).filter((k) => !(k in saved)).join() + ' + ' + Object.keys(saved).filter((k) => !(k in before)).join())
  const kept = Object.keys(before).filter((k) => saved[k] === before[k])
  ok('고치지 않은 부품은 한 글자도', kept.length > Object.keys(before).length / 2, `바뀐 것: ${Object.keys(before).filter((k) => !kept.includes(k)).join(', ')}`)
  ok('새로 쓴 것이 파일에', ['가55', '나55', '새 바탕 위 둘'].every((w) => words(saved).includes(w)))
  await snap(page, 'xl_base')
}

if (PART === '5') { // 꾸밈이 빠질 수밖에 없으면 원래 파일은 두고 따로 저장한다
  const before = JSON.stringify(await mine())
  const { p } = await pair()
  await enter(p, 'H20', '밀기 전')
  ok('넣은 글이 보임', await same(['밀기 전'], page, p))
  await page.keyboard.press('Control+s')
  ok('칸만 고치면 그 파일에', await toast(`「${FILE}」 저장했습니다`))
  const one = await mine()
  ok('모르는 꾸밈도 그대로', one['xl/worksheets/sheet1.xml'].includes('hg:memo') && !!one['xl/other.bin'] && JSON.stringify(one) !== before)
  await run(p, 'home.insertRows', { rows: '2:3' })
  await enter(p, 'H30', '민 뒤')
  ok('줄이 밀림', await same(['민 뒤'], page, p))
  await page.locator('.toast').waitFor({ state: 'hidden', timeout: 15000 })
  await page.keyboard.press('Control+s')
  ok('따로 저장했다고 알림', await toast('따로 저장했습니다'), await page.locator('.toast').innerText())
  await snap(page, 'xl_apart')
  const two = (await page.locator('.toast').innerText()).match(/「(.+?)」/)[1]
  ok('원래 파일은 그대로', JSON.stringify(await mine()) === JSON.stringify(one))
  ok('새 파일에 최신 글', words(await mine(two)).includes('민 뒤'), two)
  await enter(page, 'H40', '한 번 더')
  await page.locator('.toast').waitFor({ state: 'hidden', timeout: 15000 })
  await page.keyboard.press('Control+s')
  ok('다음부터는 그 새 파일에', await toast(`「${two}」 저장했습니다`) && words(await mine(two)).includes('한 번 더'))
  await quit()
  ok('끝내면 새 파일이 열림', await toast('공동작업을 끝냈습니다') && (await page.locator('.bar').innerText()).includes(two), await page.locator('.bar').innerText())
}

if (errors.length) errors.splice(0, errors.length, ...errors.filter((e) => !/WebSocket|ERR_INTERNET|powerPreference/.test(e)))
await finish()
