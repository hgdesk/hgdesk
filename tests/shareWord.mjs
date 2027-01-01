// 화면 시험(워드 공동작업): 두 브라우저로 초대부터 함께 쓰기, 끝내기까지. WORD = tests/word/make.py 로 만든 폴더. npm run build 와 tools/put-word.mjs 뒤에
import fs from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { linesWord } from '../src/읽기/word.js'
import { editable, errors, finish, ok, onSure, other, page, shot, W } from './helper.mjs'

const PART = process.argv[2] || '1'
const D = process.env.WORD
if (!D) { console.log('WORD 폴더를 정해 주세요'); process.exit(1) }
const FILE = PART === '5' ? '양식.docx' : '공문.docx'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const bar = (name, p = page) => p.locator('.bar').getByRole('button', { name, exact: true })
const tab = (name, p = page) => p.getByRole('tab', { name }).click()
// [끝내기]. 메일첨부 창은 열지 않는다
const quit = async () => {
  await tab('공동작업')
  await btn('끝내기').click()
  await page.locator('.dlg').getByRole('checkbox').setChecked(false)
  await btn('저장하고 끝내기').click()
}
const seen = (l, timeout = 15000) => l.first().waitFor({ timeout }).then(() => true, () => false)
const calm = async (p = page) => { await p.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await p.waitForTimeout(300) }
const band = (t, p = page) => seen(p.locator('.band', { hasText: t }))
// 함께 쓰는 사람의 이름표가 켜짐(탈이 났다는 띠도 없음), 나 혼자임
const mate = (p = page) => p.waitForFunction(() => !document.querySelector('.band') && document.querySelectorAll('.room .who b.on').length > 1, null, { timeout: 15000 }).then(() => true, () => false)
const alone = (p = page) => p.waitForFunction(() => document.querySelectorAll('.room .who b.on').length === 1 && document.querySelector('.room .who b.on').textContent.endsWith('(나)'), null, { timeout: 15000 }).then(() => true, () => false)
const toast = (t, p = page) => seen(p.locator('.toast', { hasText: t }))
const hush = (p = page) => p.locator('.toast').waitFor({ state: 'hidden', timeout: 15000 })
const snap = (p, n) => p.screenshot({ path: `tests/out/${W}_${n}.png` })
const sures = []
const yes = (t) => { sures.push(t); return true }

// 편집기 안. 한 창에 편집기는 하나다
const outer = async (p = page) => (await p.locator('iframe[title="함께 쓰는 워드"]').elementHandle()).contentFrame()
const inner = async (p = page) => { await (await outer(p)).waitForSelector('iframe[name=frameEditor]'); return (await (await outer(p)).$('iframe[name=frameEditor]')).contentFrame() }
const js = async (p, f, a) => (await inner(p)).evaluate(f, a)
const lines = (p) => js(p, () => Asc.editor.WordControl.m_oLogicDocument.GetAllParagraphs({ All: true }).map((x) => x.GetText().replace(/[\r\n]+$/, '')).join('\n'))
// 그 글이 든 문단의 끝(head 면 처음)에 커서를 두고 자판을 준다
const at = async (p, word, head) => {
  const hit = await js(p, ([word, head]) => {
    const d = Asc.editor.WordControl.m_oLogicDocument
    const x = d.GetAllParagraphs({ All: true }).find((x) => x.GetText().includes(word))
    if (!x) return false
    d.RemoveSelection()
    if (head) x.MoveCursorToStartPos(false)
    else x.MoveCursorToEndPos(false)
    x.Document_SetThisElementCurrent(true)
    return true
  }, [word, head])
  if (!hit) throw new Error('문단이 없음: ' + word)
  await (await outer(p)).locator('iframe[name=frameEditor]').evaluate((f) => f.contentWindow.focus())
  await js(p, () => Asc.editor.asc_enableKeyEvents(true))
}
const where = async (p) => JSON.stringify([await p.evaluate(() => document.activeElement.title || document.activeElement.outerHTML.slice(0, 90)), await (await outer(p)).evaluate(() => [document.hasFocus(), document.activeElement.name || document.activeElement.tagName]), await js(p, () => [document.hasFocus(), document.activeElement.id || document.activeElement.tagName])])
const type = async (p, t) => { if (process.env.V) console.log('   ', p === page ? '주인' : '손님', t.slice(0, 12), await where(p)); await p.keyboard.type(t, { delay: 25 }) }
// 편집기 안의 함께 쓰기가 어떤 상태인지(틀렸을 때 보려고)
const look = (p) => p.evaluate(() => new Promise((ok) => {
  const f = document.querySelector('iframe[title="함께 쓰는 워드"]')
  addEventListener('message', (e) => { if (e.data.id === 'look') ok(JSON.stringify(e.data.r || e.data.err)) })
  f.contentWindow.postMessage({ id: 'look', do: 'live', method: 'look' }, '*')
}))
const add = async (p, word, t) => { await at(p, word); await p.keyboard.press('Enter'); await type(p, t) }
// 두 화면이 같고 그 글들이 다 들 때까지. 늦어도 20초
const same = async (words, ...ps) => {
  let all = []
  for (const end = Date.now() + 20000; Date.now() < end;) {
    all = await Promise.all(ps.map((p) => lines(p).catch((e) => e.message)))
    if (all.every((t) => t === all[0] && words.every((w) => t.includes(w)))) return true
    await page.waitForTimeout(200)
  }
  console.log('다름', all.map((t) => words.map((w) => w + ' ' + t.includes(w)).join(', ')).join(' | '), '\n' + all.map((t) => t.slice(0, 700)).join('\n---\n'))
  return false
}
// 내 폴더의 그 파일
const mine = async (name = FILE) => {
  const b = await page.evaluate(async (name) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('워드')
    const h = await d.getFileHandle(name).catch(() => null)
    return h && [...new Uint8Array(await (await h.getFile()).arrayBuffer())]
  }, name)
  return b && { bytes: new Uint8Array(b), zip: unzipSync(new Uint8Array(b)) }
}
const textOf = (b) => linesWord(b).join('\n')
const put = (name) => page.evaluate(async ([name, b64]) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('워드', { create: true })
  const w = await (await d.getFileHandle(name, { create: true })).createWritable()
  await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  await w.close()
}, [name, fs.readFileSync(`${D}/${name}`).toString('base64')])
const pick = async (name = FILE) => { await page.locator('.dirs .n', { hasText: '워드' }).first().click(); await page.locator('.list .open', { hasText: name }).first().click(); await editable(); await calm() }
const start = async (name = '김민준') => {
  await bar('공동작업 시작').click()
  await page.locator('.dlg').getByLabel('할 일').fill('공문 검토')
  await page.locator('.dlg').getByLabel('내 이름').fill(name)
  await btn('시작').click()
  await page.locator('.invite b').waitFor({ timeout: 20000 })
  const no = await page.locator('.invite b').innerText()
  await btn('닫기', page.locator('.dlg')).click()
  return no
}
const why = (x, p) => p.on('console', (m) => { if (m.text().includes('편집기 멈춤')) console.log('   ', x, m.text().slice(0, 400)) }) // 스스로 되살린 까닭
why('주인', page)
const join = async (no, name, opt) => {
  const p = await other(opt)
  why(name, p)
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
// 이 컴퓨터에 든 바탕
const base = (no) => page.evaluate(async (no) => {
  const db = await new Promise((ok) => { const r = indexedDB.open('hgdesk'); r.onsuccess = () => ok(r.result) })
  const v = await new Promise((ok) => { const r = db.transaction('live').objectStore('live').get(no.replace(/ /g, '') + '/base'); r.onsuccess = () => ok(r.result) })
  db.close()
  return v
}, no)

await put('공문.docx')
await put('양식.docx')
await put('보고서.docx')
await onSure(yes)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await pick()
const LINES = (await js2(page)).split('\n').filter((t) => t.trim().length > 3)
// 초대받은 사람이 [내 컴퓨터에 받기]로 받은 것
const taken = async (p) => {
  const [d] = await Promise.all([p.waitForEvent('download'), bar('내 컴퓨터에 받기', p).click()])
  return { name: d.suggestedFilename(), bytes: new Uint8Array(fs.readFileSync(await d.path())) }
}
// 인쇄 창은 뜬 것만 센다
const paper = (p) => p.evaluate(() => { window.printed = 0; const f = HTMLIFrameElement.prototype; const d = Object.getOwnPropertyDescriptor(f, 'contentWindow'); Object.defineProperty(f, 'contentWindow', { ...d, get() { const w = d.get.call(this); try { if (w && !w.hgp) { w.hgp = 1; w.print = () => { window.printed++ } } } catch { /* 다른 주소 */ } return w } }) })
const printed = async (p) => {
  const n = await p.evaluate(() => window.printed)
  await bar('인쇄', p).click()
  return p.waitForFunction((n) => window.printed > n, n, { timeout: 30000 }).then(() => true, () => false)
}
// 아직 혼자 고치는 화면의 글
async function js2(p) {
  const f = await (await p.locator('iframe[title="워드 고치기"]').elementHandle()).contentFrame()
  return (await (await f.$('iframe[name=frameEditor]')).contentFrame()).evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetAllParagraphs({ All: true }).map((x) => x.GetText().trim()).join('\n'))
}
const [A, B, C] = [LINES[0], LINES[Math.floor(LINES.length / 2)], LINES.at(-1)].map((t) => t.slice(0, 20)) // 저마다 쓸 자리

if (PART === '1') { // 처음부터 끝까지
  const before = await mine()
  const { p } = await pair()
  await add(page, A, '가나다 첫 글')
  await add(p, C, '라마바 둘째 글')
  ok('서로 쓴 것이 두 화면에', await same(['가나다 첫 글', '라마바 둘째 글'], page, p))
  await Promise.all([type(page, ' 동시에 치는 왼쪽 글입니다'), type(p, ' 동시에 치는 오른쪽 글입니다')])
  ok('동시에 쳐도 그대로', await same(['가나다 첫 글 동시에 치는 왼쪽 글입니다', '라마바 둘째 글 동시에 치는 오른쪽 글입니다'], page, p))
  await type(p, '.')
  const tag = await js(page, async () => { for (let i = 0; i < 40; i++) { const t = document.querySelector('.username-tip'); if (t) return [t.textContent, t.style.backgroundColor]; await new Promise((ok) => { setTimeout(ok, 50) }) } return null })
  const own = await page.evaluate(() => getComputedStyle([...document.querySelectorAll('.room .who b.on')].at(-1)).backgroundColor)
  ok('남의 커서에 이름과 색', tag?.[0] === '이지은' && (tag[1] === own || !/\d{2}/.test(own)), JSON.stringify([tag, own]))
  await shot('word_owner')
  await snap(p, 'word_guest')
  if (process.env.V) console.log(await where(page), await js(page, () => [AscCommon.CollaborativeEditing.CanUndo(), AscCommon.History.Can_Undo(), Asc.editor.canSave, AscCommon.CollaborativeEditing.Get_GlobalLock()].join()))
  await page.keyboard.press('Control+z')
  for (let i = 0; i < 50 && (await lines(p)).includes('왼쪽 글입니다'); i++) await page.waitForTimeout(100)
  ok('되돌리기는 내가 쓴 것만', await same(['동시에 치는 오른쪽 글입니다.'], page, p) && !(await lines(p)).includes('왼쪽 글입니다'), await look(page))
  await at(page, '가나다 첫 글')
  await type(page, ' 저장직전')
  await page.keyboard.press('Control+s')
  ok('Ctrl+S 로 내 폴더에 저장', await toast('저장했습니다'), await page.locator('.toast').innerText().catch(() => ''))
  const saved = await mine()
  ok('친 것까지 저장됨', ['가나다 첫 글', '오른쪽 글입니다.', '저장직전'].every((t) => textOf(saved.bytes).includes(t)))
  const parts = (z) => Object.keys(z).sort().join()
  ok('원래 파일의 부품이 그대로', parts(before.zip) === parts(saved.zip), parts(saved.zip))
  const kept = Object.keys(before.zip).filter((k) => Buffer.compare(Buffer.from(before.zip[k]), Buffer.from(saved.zip[k] || [])) === 0)
  ok('고치지 않은 부품은 한 글자도', Object.keys(before.zip).every((k) => kept.includes(k) || k === 'word/document.xml'), Object.keys(before.zip).filter((k) => !kept.includes(k)).join())
  const xml = (z) => strFromU8(z['word/document.xml'])
  const paras = xml(before.zip).match(/<w:p[ >][^]*?<\/w:p>/g)
  ok('고치지 않은 문단도 한 글자도', paras.filter((t) => !xml(saved.zip).includes(t)).length <= 2, paras.filter((t) => !xml(saved.zip).includes(t)).length + '/' + paras.length)
  const [d] = await Promise.all([p.waitForEvent('download'), bar('내 컴퓨터에 받기', p).click()])
  ok('초대받은 사람이 받은 파일', d.suggestedFilename() === FILE && textOf(new Uint8Array(fs.readFileSync(await d.path()))).includes('저장직전'), d.suggestedFilename())
  await at(p, '라마바 둘째 글')
  await type(p, ' 마지막')
  await quit()
  ok('끝냈다고 알림', await toast('공동작업을 끝냈습니다'))
  ok('끝낼 때 모두 저장됨', textOf((await mine()).bytes).includes('마지막'))
  ok('상대에게 끝났다고 알림', await toast('공동작업이 끝났습니다', p))
  await editable()
  await calm()
  ok('끝낸 뒤 하던 대로 고침', await page.locator('.band').count() === 0 && await bar('이력').count() === 1 && await page.locator('iframe[title="함께 쓰는 워드"]').count() === 0)
}

if (PART === '2') { // 끊긴 동안 저마다 쓰고, 이어지면 합쳐진다. 끊긴 채 창을 닫아도 남는다
  let { p } = await pair()
  await p.context().setOffline(true)
  ok('끊겼다고 알림', await band('인터넷 연결이 끊겼습니다', p))
  await add(p, B, '끊긴 동안 쓴 긴 글입니다')
  await p.keyboard.press('Enter')
  await type(p, '둘째 문단도 씁니다')
  await add(page, B, '같은 자리에 이쪽 글')
  await add(page, A, '다른 자리에 이쪽 글')
  await p.context().setOffline(false)
  ok('이어지면 함께 쓰는 중으로', await mate(p))
  ok('끊긴 동안 쓴 것이 합쳐짐', await same(['끊긴 동안 쓴 긴 글입니다', '둘째 문단도 씁니다', '같은 자리에 이쪽 글', '다른 자리에 이쪽 글'], page, p))
  await p.context().setOffline(true)
  await band('인터넷 연결이 끊겼습니다', p)
  await add(p, C, '닫기 전 글')
  await p.waitForTimeout(500)
  const c = p.context()
  await p.close()
  await add(page, A, '그사이 글')
  await c.setOffline(false)
  p = await c.newPage()
  p.setDefaultTimeout(8000)
  await p.goto(page.url())
  await onSure(yes, p)
  ok('공동작업에 올리지 못한 글이 있다고', await tab('공동작업', p).then(() => seen(p.locator('.room .tag', { hasText: '올리지 못한 글' }))))
  await openShared(p)
  await mate(p)
  await calm(p)
  ok('다시 열면 쓰던 것까지', await same(['닫기 전 글', '그사이 글'], page, p))
  await at(p, '닫기 전 글')
  await type(p, ' 이어서')
  ok('이어서 써짐', await same(['닫기 전 글 이어서'], page, p))
}

if (PART === '3') { // 새로고침, 다른 문서에 다녀오기, 셋이 함께, 편집기가 멈춤, 문서가 어긋남
  const { no, p } = await pair()
  await add(p, B, '새로고침 직전')
  await p.waitForTimeout(300)
  await p.reload()
  await openShared(p)
  await mate(p)
  await calm(p)
  ok('새로고침해도 그대로', await same(['새로고침 직전'], page, p))
  await add(page, A, '옮겨가기')
  await tab('폴더')
  await page.locator('.list .open', { hasText: '보고서' }).first().click()
  await editable()
  await calm()
  ok('다른 워드에는 띠가 없음', await page.locator('.band').count() === 0)
  ok('떠날 때 쓴 것이 올라감', await same(['옮겨가기'], p) && await alone(p))
  await add(p, C, '혼자 쓰기') // 떠난 사람이 차례를 갖고 가지 않았다
  await tab('폴더')
  await page.locator('.list .open', { hasText: FILE }).first().click()
  await mate()
  await calm()
  ok('돌아오면 그대로', await same(['옮겨가기', '혼자 쓰기'], page, p))
  const q = await join(no, '박서연')
  await calm()
  await add(page, A, '갑')
  await add(p, B, '을')
  await add(q, C, '병')
  await Promise.all([[page, '갑'], [p, '을'], [q, '병']].map(async ([x, w]) => { for (let k = 0; k < 5; k++) { await type(x, ` ${w}${k}번째`); if (k === 2) await x.keyboard.press('Enter') } }))
  ok('셋이 함께 쳐도 똑같이', await same(['갑4번째', '을4번째', '병4번째'], page, p, q))
  await page.waitForTimeout(700)
  await shot('word_three')
  // 편집기가 멈춘다
  await type(p, ' 멈추기전')
  await p.waitForTimeout(400)
  await js(p, () => { Asc.editor.WordControl.m_oLogicDocument.Continue_FastCollaborativeEditing = () => { throw new Error('시험') } })
  await type(page, ' 저쪽')
  ok('멈추면 새로 띄움', await seen(p.locator('.work .cover:visible')) && await calm(p).then(() => true, () => false) && await mate(p))
  await add(p, B, '멈춘뒤')
  ok('멈춘 뒤에도 써짐', await same(['멈추기전', '저쪽', '멈춘뒤', '갑0번째'], page, p, q))
  // 한 사람의 문서만 어긋나 있다
  await js(q, () => { const d = Asc.editor.WordControl.m_oLogicDocument; AscCommon.History.TurnOff(); d.GetAllParagraphs({ All: true })[0].AddText?.('어긋난글') ?? d.Content[0].Content[0].AddText('어긋난글'); AscCommon.History.TurnOn() })
  ok('어긋나게 만듦', (await lines(q)).includes('어긋난글') && !(await lines(p)).includes('어긋난글'))
  await type(p, '!')
  ok('어긋난 사람만 새로 열려 다시 같아짐', await q.waitForFunction(() => [...document.querySelectorAll('.work .cover')].some((x) => x.checkVisibility()), null, { timeout: 15000 }).then(() => true, () => false) && await calm(q).then(() => true) && await same(['멈춘뒤!'], page, p, q) && !(await lines(q)).includes('어긋난글'))
}

if (PART === '4') { // 바탕을 새로 간다: 많이 고친 뒤 혼자 열면 새 바탕이 올라가고, 다음 사람은 거기서 연다. 그림도 따라간다
  const before = await mine()
  const { no, p } = await pair()
  // 그림을 붙인다
  await at(p, A)
  await p.keyboard.press('Enter')
  const pngs = (x) => js(x, () => Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects().length)
  const had = await pngs(page)
  await js(p, async () => {
    const c = new OffscreenCanvas(120, 60)
    const g = c.getContext('2d')
    g.fillStyle = '#2f6f9f'
    g.fillRect(0, 0, 120, 60)
    const f = new File([await c.convertToBlob()], '그림.png', { type: 'image/png' })
    const t = new DataTransfer()
    t.items.add(f)
    document.querySelector('#area_id').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true }))
  })
  ok('붙인 그림이 두 화면에', await page.waitForTimeout(2500).then(async () => await pngs(p) === had + 1 && await pngs(page) === had + 1), [had, await pngs(p), await pngs(page)].join())
  await add(page, B, '가')
  await add(p, C, '나')
  for (let k = 0; k < 32; k++) await Promise.all([type(page, `${k}가`), type(p, `${k}나`), page.waitForTimeout(430)])
  ok('많이 고쳐도 똑같이', await same(['31가', '31나'], page, p))
  ok('쓰는 동안은 처음 바탕', (await base(no)).ver === 1)
  await shot('word_pic')
  await btn('닫기', p.locator('.bar')).click()
  await alone()
  await tab('폴더')
  await page.locator('.list .open', { hasText: '보고서' }).first().click()
  await calm()
  await openShared()
  await calm()
  ok('혼자 다시 열면 새 바탕', (await base(no)).ver === 2, JSON.stringify({ n: (await base(no)).n, size: (await base(no)).bytes.length }))
  await openShared(p)
  await calm(p)
  ok('다음 사람은 새 바탕에서', await same(['0가', '31가', '0나', '31나'], page, p) && await pngs(p) === had + 1)
  await Promise.all([add(page, B, '새 바탕 위 하나'), add(p, C, '새 바탕 위 둘')])
  ok('새 바탕 위에서도 서로', await same(['새 바탕 위 하나', '새 바탕 위 둘'], page, p))
  await page.keyboard.press('Control+s')
  ok('저장', await toast(`「${FILE}」 저장했습니다`), await page.locator('.toast').innerText().catch(() => ''))
  const saved = await mine()
  ok('원래 파일의 부품이 모두 있음', Object.keys(before.zip).every((k) => k in saved.zip), Object.keys(before.zip).filter((k) => !(k in saved.zip)).join())
  ok('새로 쓴 것과 그림이 파일에', ['31가', '31나', '새 바탕 위 둘'].every((w) => textOf(saved.bytes).includes(w)) && Object.keys(saved.zip).filter((k) => k.startsWith('word/media/')).length === Object.keys(before.zip).filter((k) => k.startsWith('word/media/')).length + 1, Object.keys(saved.zip).filter((k) => k.startsWith('word/media/')).join())
  await snap(page, 'word_base')
}

if (PART === '5') { // 표를 둘이 고치고, 인쇄, 마감이 지나면 보기로
  const { p } = await pair()
  const rows = (x) => js(x, () => Asc.editor.WordControl.m_oLogicDocument.GetAllTables()[0].Content.length).catch(() => 0) // 다시 여는 중이면 0
  const cell = (x, r) => js(x, (r) => { const d = Asc.editor.WordControl.m_oLogicDocument; d.RemoveSelection(); const c = d.GetAllTables()[0].Content[r].Content[0].Content; c.Content[0].MoveCursorToEndPos(false); c.Content[0].Document_SetThisElementCurrent(true); Asc.editor.asc_enableKeyEvents(true) }, r)
  const n = await rows(page)
  await cell(page, 0)
  await cell(p, n - 1)
  await Promise.all([js(page, () => Asc.editor.addRowBelow()), js(p, () => Asc.editor.addRowBelow())])
  for (let i = 0; i < 80 && !(await rows(page) === n + 2 && await rows(p) === n + 2); i++) await page.waitForTimeout(100)
  ok('둘이 표에 줄을 넣음', await rows(page) === n + 2 && await rows(p) === n + 2, [n, await rows(page), await rows(p)].join())
  await cell(page, 1)
  await cell(p, 1)
  await Promise.all([js(page, () => Asc.editor.remRow()), js(p, () => Asc.editor.remRow())]) // 같은 줄을 둘이 지운다
  await page.waitForTimeout(2500)
  await calm()
  await calm(p)
  ok('같은 줄을 둘이 지워도 똑같이', await rows(page) === await rows(p) && await same([], page, p), [await rows(page), await rows(p)].join())
  await paper(page)
  ok('인쇄 창이 뜸', await printed(page))
  await page.keyboard.press('Control+s')
  ok('저장', await toast('저장했습니다'), await page.locator('.toast').innerText().catch(() => ''))
}

if (PART === '6') { // 큰 그림, 초대받은 사람의 인쇄
  const { p } = await pair()
  await at(p, C)
  await js(p, async () => { // 줄지 않는 그림 약 11MB
    const d = new ImageData(1900, 1900)
    for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(d.data.subarray(i, i + 65536))
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255
    const c = new OffscreenCanvas(1900, 1900)
    c.getContext('2d').putImageData(d, 0, 0)
    const t = new DataTransfer()
    t.items.add(new File([await c.convertToBlob()], '큰그림.png', { type: 'image/png' }))
    document.querySelector('#area_id').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true }))
  })
  const pic = (x) => js(x, () => { const d = Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects().at(-1); const url = d && AscCommon.g_oDocumentUrls.getImageUrl(d.GraphicObj.blipFill.RasterImageId); return url ? fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b).then((m) => [b.size, m.width])) : [0, 0] }).catch(() => [0, 0])
  let big = []
  for (let i = 0; i < 60 && !big[1]; i++) { await page.waitForTimeout(200); big = await pic(page) }
  ok('너무 큰 그림은 줄여서 넣음', big[0] > 1e5 && big[0] <= 8 * 1024 * 1024 && (await pic(p))[0] === big[0], big.join())
  await snap(p, 'word_big')
  await add(p, C, '마감전글')
  ok('그 뒤에도 함께 씀', await same(['마감전글'], page, p))
  await paper(p)
  ok('초대받은 사람도 인쇄', await printed(p))
}

if (PART === '7') { // 마감이 지나면 보기로
  await bar('공동작업 시작').click()
  const box = page.locator('.dlg select')
  await box.waitFor()
  const soon = String(Date.now() + 28000)
  await box.locator('option').first().evaluate((o, v) => { o.value = v }, soon)
  await box.selectOption(soon)
  await page.locator('.dlg').getByLabel('할 일').fill('공문 검토')
  await page.locator('.dlg').getByLabel('내 이름').fill('김민준')
  await btn('시작').click()
  const no = await page.locator('.invite b').innerText()
  await btn('닫기', page.locator('.dlg')).click()
  await calm()
  const p = await join(no, '이지은')
  await add(p, C, '마감전글')
  ok('마감 앞에는 함께 씀', await same(['마감전글'], page, p))
  ok('마감이 지나면 볼 수만 있다고', await seen(page.locator('.band', { hasText: '마감이 지났습니다. [끝내기]를 누르면 내 폴더에 저장됩니다' }), 40000) && await seen(p.locator('.band', { hasText: '마감이 지나 볼 수만 있습니다' }), 30000))
  const view = (x) => x.waitForFunction(() => !document.querySelector('iframe[title="함께 쓰는 워드"]') && document.querySelector('.work iframe') && ![...document.querySelectorAll('.work .cover')].some((c) => c.offsetParent), null, { timeout: 30000 }).then(() => true, () => false)
  ok('보기로 바뀜', await view(page) && await view(p))
  await shot('word_late')
  await snap(p, 'word_late_guest')
  await paper(page)
  await paper(p)
  ok('마감 뒤에도 인쇄', await printed(page) && await printed(p))
  const t = await taken(p)
  ok('마감 뒤에 받은 파일에 친 글이 있음', textOf(t.bytes).includes('마감전글'), t.name)
  await quit()
  ok('끝내면 내 폴더에 저장됨', await toast('공동작업을 끝냈습니다') && textOf((await mine()).bytes).includes('마감전글'))
}

if (errors.length) errors.splice(0, errors.length, ...errors.filter((e) => !/WebSocket|ERR_INTERNET|powerPreference|unload|409/.test(e)))
await finish()
