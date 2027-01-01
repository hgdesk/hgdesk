// 화면 시험(워드 고치기): 자판으로 쳐서 저장한 파일을 꺼내 고친 것이 들었는지, 고치지 않은 것이 그대로인지, 바꾸기 전 것이 이력에 남는지, 남의 것을 덮지 않는지를 본다
// 먼저 npm run build 와 tools/put-word.mjs. FAKE = 가짜 한글 폴더, WORD = tests/word/make.py 로 만든 폴더, PART = 1 ~ 7
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { strFromU8, strToU8, unzipSync } from 'fflate'
import { linesWord } from '../src/읽기/word.js'
import { allow, editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const PART = process.env.PART || process.argv[2] || '1'
const D = process.env.WORD
if (!D) { console.log('WORD 폴더를 정해 주세요'); process.exit(1) }
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const put = (at, bytes) => page.evaluate(async ([at, b64]) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const p = at.split('/')
  for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n, { create: true })
  const w = await (await d.getFileHandle(p.at(-1), { create: true })).createWritable()
  await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  await w.close()
}, [at, Buffer.from(bytes).toString('base64')])
for (const n of fs.readdirSync(D)) if (/\.docx?$/.test(n) && !/^~|깨진|긴/.test(n)) await put('워드/' + n, fs.readFileSync(path.join(D, n)))
// 폴더 속 모든 파일 { 자리: 지문 }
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
const file = async (f) => new Uint8Array(Buffer.from(await page.evaluate(async (f) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const p = f.split('/')
  for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n)
  const b = new Uint8Array(await (await (await d.getFileHandle(p.at(-1))).getFile()).arrayBuffer())
  let s = ''
  for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000))
  return btoa(s)
}, f), 'base64'))
const words = (b) => linesWord(b).join('|')
const H = '한결데스크 이력/'
const hist = (d, f) => Object.entries(d).filter(([k]) => k.startsWith(H + f + '/')).map(([, v]) => v)
const added = (a, b) => Object.keys(b).filter((k) => !(k in a) && !k.startsWith(H))
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ edit: !!d.edit, dirty: d.dirty, size: d.bytes.length, lost: (d.lost || []).map((x) => x.what) }))) } }
}))
const toast = () => page.locator('.toast').innerText().catch(() => '')
const ready = async (p = page) => { await p.waitForTimeout(150); await p.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await p.waitForTimeout(150) }
const pick = async (name, p = page) => {
  await p.locator('.dirs .n', { hasText: '워드' }).first().click()
  await p.locator('.list').getByText(name, { exact: true }).first().click()
  await ready(p)
}
const start = async (p = page) => { await editable(p); await ready(p) }
// 고치는 편집기. 보기 창이 따로 있어 마지막 것이 아니라 보이는 창에서 찾는다
const word = async (p = page) => {
  const outer = await (await p.locator('.sheet-view:not(.off) .sheet iframe').elementHandle()).contentFrame()
  return outer.childFrames().flatMap((f) => [f, ...f.childFrames()]).find((f) => f.name() === 'frameEditor')
}
const body = async (p = page) => (await word(p)).evaluate(() => window.Asc.editor.private_GetLogicDocument().GetAllParagraphs({ All: true }).map((q) => q.GetText({ ParaEndToSpace: false })).join('|'))
// 손으로 치는 것처럼. 커서만 명령으로 그 글 끝에 놓고(누른 것처럼 편집기로 들어가고) 글은 자판으로 친다
const caret = async (s) => {
  const w = await word()
  await w.evaluate((s) => {
    const d = window.Asc.editor.private_GetLogicDocument()
    const q = d.GetAllParagraphs({ All: true }).find((x) => x.GetText({ ParaEndToSpace: false }).includes(s))
    if (!q) throw new Error('없음: ' + s)
    d.RemoveSelection()
    q.Document_SetThisElementCurrent(true)
    q.MoveCursorToEndPos()
    d.Document_UpdateSelectionState?.()
    window.focus()
    window.Asc.editor.asc_enableKeyEvents(true)
  }, s)
}
const type = async (s, t) => {
  await caret(s)
  await page.keyboard.type(t, { delay: 25 })
  await page.waitForTimeout(150)
}
const kept = () => page.waitForTimeout(2600) // 저절로 보관할 때까지
const saved = async () => { await page.waitForTimeout(150); await editable(); await page.waitForTimeout(600) }
const save = async () => { await btn('저장').click(); await saved() }
// 인쇄 창으로 넘긴 PDF 의 [쪽 수, 글]
await page.addInitScript(() => {
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { return this.className === 'paper' ? { print: () => { window.__out = this.src } } : real.call(this) } })
})
const printed = async (how = () => btn('인쇄').click()) => {
  await page.evaluate(() => { window.__out = '' })
  await how()
  await page.waitForFunction(() => window.__out, null, { timeout: 30000 })
  const b = await page.evaluate(async () => { const b = new Uint8Array(await (await fetch(window.__out)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(s) })
  const f = `tests/out/wordEdit_${process.pid}.pdf`
  fs.writeFileSync(f, Buffer.from(b, 'base64'))
  try { return JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-W', 'ignore', '-c', 'import fitz,json,sys; d=fitz.open(sys.argv[1]); print(json.dumps([len(d), "".join("".join(p.get_text().split()) for p in d)]))', f], { encoding: 'utf8', maxBuffer: 1e8 })) } finally { fs.unlinkSync(f) }
}
const seen = []
let yes = true
page.on('dialog', (d) => { seen.push(d.type() + ':' + d.message()); if (yes) d.accept(); else d.dismiss() })
await onSure((m) => { seen.push(m); return yes })
await allow('local-fonts')
await page.reload()
const setup = async (p = page) => {
  await p.locator('.app').waitFor({ timeout: 40000 })
  await p.locator('.reading').waitFor({ state: 'detached', timeout: 60000 })
}
await btn('내 폴더 열기').click()
await setup()
const A = '워드/공문.docx'
const B = '워드/보고서.docx'
const d0 = await disk()
const first = '우리 동네 가짜 기관'
const long = '이 문서는 시험용으로 만든'

if (PART === '1') {
  await pick('공문.docx')
  ok('워드는 이력·인쇄·저장', (await Promise.all(['이력', '인쇄', '더 보기', '저장'].map((n) => btn(n).count()))).join('') === '1101', (await text('.bar')).replace(/\n/g, ' | '))
  let t = Date.now()
  await start()
  console.log(`      고치기 여는 데 ${Date.now() - t}ms`)
  await page.waitForTimeout(700)
  await shot('we1_고치기')
  ok('고치기 전에는 [취소]가 없음', await btn('취소').count() === 0)
  await page.waitForTimeout(2000)
  ok('열기만 하면 보관도 고침 표시도 없음', (await drafts()).every((d) => !d.dirty), JSON.stringify(await drafts()))
  // 여러 번 눌러만 보기
  const w = await page.locator('.sheet-view:not(.off) .sheet iframe').boundingBox()
  await page.mouse.click(w.x + w.width / 2, w.y + 420)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(1800)
  ok('누르고 움직이기만 해도 그대로', (await drafts()).every((d) => !d.dirty))
  await type(first, ' 자판으로 친 글')
  ok('친 글이 문서에', (await body()).includes('자판으로 친 글'))
  await kept()
  ok('저절로 보관함', (await drafts()).some((d) => d.dirty && d.edit), JSON.stringify(await drafts()))
  ok('[취소]와 「수정 중」', await btn('취소').count() === 1 && await page.locator('.list .tag', { hasText: '수정 중' }).count() === 1)
  ok('아직 파일은 그대로', same(await disk(), d0))
  t = Date.now()
  await btn('저장').click()
  await saved()
  console.log(`      저장하는 데 ${Date.now() - t - 600}ms`)
  const d1 = await disk()
  ok('그 파일만 바뀌고 바꾸기 전 것이 이력에', d1[A] !== d0[A] && hist(d1, A).length === 1 && hist(d1, A)[0] === d0[A] && !added(d0, d1).length, await toast())
  const f1 = await file(A)
  ok('저장한 파일에 친 글이 있음', words(f1).includes('자판으로 친 글'))
  fs.writeFileSync('tests/out/워드저장1.docx', f1)
  // 고치지 않은 부품은 한 바이트도 안 달라진다
  const [x, y] = [unzipSync(fs.readFileSync(path.join(D, '공문.docx'))), unzipSync(f1)]
  const diff = Object.keys({ ...x, ...y }).filter((k) => !x[k] || !y[k] || Buffer.compare(Buffer.from(x[k]), Buffer.from(y[k])))
  ok('본문 말고는 그대로', diff.join() === 'word/document.xml', diff.join())
  const [p, q] = [x, y].map((z) => strFromU8(z['word/document.xml']).split('</w:p>'))
  ok('본문에서도 그 문단만', p.length === q.length && p.filter((s, i) => s !== q[i]).length === 1, `${p.length} ${q.length}`)

  // 이어서 또 고쳐 Ctrl+S, 문서 안에서
  await type('자판으로 친 글', '!둘째')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(2500)
  const d2 = await disk()
  ok('문서 안에서 Ctrl+S 로도 저장', d2[A] !== d1[A] && words(await file(A)).includes('자판으로 친 글!둘째'), words(await file(A)).slice(0, 60))
  ok('이력 둘', hist(d2, A).length === 2 && hist(d2, A).includes(d1[A]))
  await btn('저장').click()
  await page.waitForTimeout(1500)
  ok('고친 것 없이 또 눌러도 같은 파일', (await disk())[A] === d2[A] && hist(await disk(), A).length === 2, await toast())

  // 이력과 되돌리기
  await btn('이력').click()
  await page.waitForTimeout(1000)
  await shot('we1_이력목록')
  await page.locator('.ver').nth(2).waitFor()
  await page.waitForTimeout(1200)
  const list = await page.locator('.ver').allInnerTexts()
  ok('이력 세 줄에 바뀐 글', list.length === 3 && /둘째/.test(list[0]) && /자판으로 친 글/.test(list[1]) && /처음/.test(list[2]), JSON.stringify(list))
  await page.locator('.ver').nth(2).click()
  await ready()
  await page.waitForTimeout(700)
  await shot('we1_이력')
  await btn('이때로 되돌리기').click()
  await page.waitForTimeout(2500)
  const d3 = await disk()
  ok('되돌림', d3[A] === d0[A] && hist(d3, A).includes(d2[A]), await toast())
  await ready()
  await page.waitForTimeout(500)
  ok('되돌린 것이 다시 열림', !(await body()).includes('자판으로'), (await body()).slice(0, 60))
}

if (PART === '2') {
  // 껐다 켜도 이어 쓰고, 버리면 그대로
  await pick('공문.docx')
  await start()
  await type(first, ' 쓰다만글')
  await kept()
  await page.reload()
  await setup()
  await shot('we2_다시켬')
  await btn('이어 쓰기').click()
  await start()
  ok('껐다 켜도 이어 씀', (await body()).includes('쓰다만글'), seen.join(' '))
  await type('쓰다만글', '이어서')
  await btn('취소').click()
  await page.waitForTimeout(1200)
  await ready()
  ok('버리면 파일 그대로', same(await disk(), d0) && (await drafts()).every((d) => !d.dirty), seen.at(-1))
  await start()
  ok('버린 뒤에는 처음 글', !(await body()).includes('쓰다만글'))

  // 치자마자 한글 문서로 갔다 온다
  await type(first, ' 치자마자')
  await page.locator('.dirs .n', { hasText: '회의 휴가' }).first().click()
  await page.locator('.list .row:not(:has(.ing)) .open').first().click()
  await ready()
  await page.waitForTimeout(500)
  ok('한글로 옮겨도 보관함', (await drafts()).filter((d) => d.dirty).length === 1, JSON.stringify(await drafts()))
  await page.locator('.dirs .n', { hasText: '워드' }).first().click()
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await start()
  ok('돌아오면 그 글이 있음', (await body()).includes('치자마자'))
  // 치자마자 다른 워드 문서로
  await type('치자마자', '또')
  await pick('양식.docx')
  await start()
  ok('다른 워드 문서가 열림', /물품/.test(await body()) && !(await body()).includes('치자마자'))
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await start()
  ok('돌아오면 마지막 글자까지', (await body()).includes('치자마자또'))

  // 그 사이 다른 프로그램이 바꿨으면 덮지 않는다
  await put(A, strToU8('남이 쓴 것'))
  const d1 = await disk()
  await btn('저장').click()
  await saved()
  const d2 = await disk()
  ok('남이 바꾼 것은 그대로, 내 것은 (2)로', d2[A] === d1[A] && added(d1, d2).join() === '워드/공문 (2).docx' && words(await file('워드/공문 (2).docx')).includes('치자마자또'), await toast())
}

if (PART === '3') {
  // 보고서: 편집기가 버리는 것이 남는다
  await pick('보고서.docx')
  await start()
  await type(long, ' 보고서에 더한 글')
  await save()
  const d1 = await disk()
  ok('보고서도 그 파일에', d1[B] !== d0[B] && hist(d1, B)[0] === d0[B] && !added(d0, d1).length, await toast())
  const [x, y] = [fs.readFileSync(path.join(D, '보고서.docx')), await file(B)].map((b) => strFromU8(unzipSync(b)['word/document.xml']))
  const n = (s, k) => s.split('<' + k).length
  ok('줄 격자·글자 단위 줄바꿈 그대로', ['w:docGrid', 'w:wordWrap', 'w:sdt', 'w:fldChar', 'w:footnoteReference'].every((k) => n(x, k) === n(y, k)), ['w:docGrid', 'w:wordWrap', 'w:sdt', 'w:fldChar', 'w:footnoteReference'].map((k) => `${k} ${n(x, k)}→${n(y, k)}`).join(' '))
  let r = await printed()
  ok('고치는 문서 인쇄에 친 글', r[1].includes('보고서에더한글'), r[0] + '쪽')
  await type('보고서에 더한 글', '인쇄전')
  r = await printed(() => page.keyboard.press('Control+p'))
  ok('문서 안에서 Ctrl+P, 방금 친 글까지', r[1].includes('보고서에더한글인쇄전'), r[0] + '쪽')

  // 원본에 넣을 수 없어 통째로 저장해야 하면, 사라질 것을 보여 주고 새 파일로만
  await page.evaluate(() => {
    const real = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (m, ...r) { if (m?.op === 'settleWord' || m?.job === 'settleWord' || JSON.stringify(Object.values(m || {}).filter((v) => typeof v === 'string')).includes('settleWord')) { const q = Object.values(m).find((v) => v && typeof v === 'object' && 'o' in v); if (q) q.all = true; else m.all = true } return real.call(this, m, ...r) }
  })
  await type('보고서에 더한 글', '통째')
  const o2 = await disk()
  await btn('저장').click()
  const say = page.locator('.dlg .risk')
  await say.waitFor()
  await shot('we3_달라지는것')
  const told = (await say.innerText().catch(() => '')).replace(/\n/g, ' | ')
  ok('달라지는 것을 보여 줌', /줄 격자/.test(told), told)
  ok('보여 주는 동안 파일은 그대로', same(await disk(), o2))
  await page.locator('.dlg .primary').click()
  await saved()
  const o3 = await disk()
  ok('새 파일로 저장, 원래 파일은 그대로', o3[B] === o2[B] && added(o2, o3).length === 1 && words(await file(added(o2, o3)[0])).includes('통째'), added(o2, o3).join())
}

if (PART === '4') {
  // 이력을 못 남기면 저장하지 않는다
  await pick('공문.docx')
  await start()
  await type(first, ' 이력못남김')
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.getDirectoryHandle
    window.__fix = () => { FileSystemDirectoryHandle.prototype.getDirectoryHandle = real }
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) { return o?.create ? Promise.reject(new DOMException('x', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await btn('저장').click()
  await page.waitForTimeout(2000)
  ok('이력을 못 남기면 파일을 안 바꿈', same(await disk(), d0), await toast())
  await page.evaluate(() => window.__fix())
  // 쓰다 끊기면
  await page.evaluate(() => {
    const real = FileSystemWritableFileStream.prototype.close
    window.__fix = () => { FileSystemWritableFileStream.prototype.close = real }
    FileSystemWritableFileStream.prototype.close = function () { return this.abort().then(() => { throw new DOMException('x', 'QuotaExceededError') }) }
  })
  await btn('저장').click()
  await page.waitForTimeout(2000)
  ok('쓰다 끊겨도 원래 파일은 그대로', (await disk())[A] === d0[A], await toast())
  await page.evaluate(() => window.__fix())

  // 다른 탭
  const two = await page.context().newPage()
  await two.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서') })
  await two.goto(page.url())
  await setup(two)
  await two.locator('.dirs .n', { hasText: '워드' }).first().click()
  await two.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await two.waitForTimeout(2500)
  ok('다른 탭에서는 열리지 않음', /다른 탭에서/.test(await two.locator('.work .cover:visible').innerText().catch(() => '')), await two.locator('.work .cover:visible').innerText().catch(() => ''))
  await two.close()
  await save()
  const d1 = await disk()
  ok('다시 누르면 저장', d1[A] !== d0[A] && hist(d1, A).includes(d0[A]) && words(await file(A)).includes('이력못남김'), await toast())

  // 편집기가 내용을 못 돌려주면 옮기지 않고 알린다
  await type('이력못남김', '못꺼낸글')
  const w = await word()
  await w.evaluate(() => { const a = window.Asc.editor; const real = a.asc_nativeGetFile2 || a.asc_nativeGetFile; window.__real = real; for (const k of ['asc_nativeGetFile2', 'asc_nativeGetFile', 'asc_nativeGetFile3']) if (a[k]) { const r = a[k]; a[k] = () => { throw new Error('x') }; (window.__back ||= []).push(() => { a[k] = r }) } })
  await kept()
  await page.locator('.list').getByText('양식.docx', { exact: true }).first().click()
  await page.waitForTimeout(2000)
  await shot('we4_못꺼냄')
  ok('다른 문서를 보러 가면 보관하지 못했다고 알림', /보관하지 못/.test(await toast() + await page.locator('.work .cover:visible').allInnerTexts().then((l) => l.join())), await toast())
  await w.evaluate(() => window.__back.forEach((f) => f()))
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await start()
  await save()
  ok('돌아와 저장하면 그 글이 들어감', words(await file(A)).includes('못꺼낸글'), await toast())
}

if (PART === '5') {
  // 옛 워드는 보기로 열리고, docx 로 바꿔 고친다
  await pick('옛 보고서.doc')
  ok('.doc 는 보기만', await btn('저장').count() === 0 && await btn('docx로 바꿔 수정').count() === 1, (await text('.bar')).replace(/\n/g, ' | '))
  const n0 = (await printed())[0]
  await btn('docx로 바꿔 수정').click()
  await start()
  await page.waitForTimeout(500)
  await shot('we5_바꿔수정')
  await type(long, ' 옛글에더함')
  ok('저장 전에는 새 파일 없음', same(await disk(), d0))
  await btn('저장').click()
  await page.waitForTimeout(800)
  if (await page.locator('.dlg').count()) { await shot('we5_이름'); await page.locator('.dlg .primary').click() }
  await saved()
  const d1 = await disk()
  ok('docx 가 새로 생기고 .doc 는 그대로', added(d0, d1).join() === '워드/옛 보고서.docx' && d1['워드/옛 보고서.doc'] === d0['워드/옛 보고서.doc'], added(d0, d1).join())
  const f = await file('워드/옛 보고서.docx')
  fs.writeFileSync('tests/out/워드옛것.docx', f)
  ok('바꾼 파일에 친 글', words(f).includes('옛글에더함'))
  const r = await printed()
  ok('쪽 수는 그대로', r[0] === n0 && r[1].includes('옛글에더함'), `${n0} → ${r[0]}`)
  // 이어서 또 고쳐 같은 파일에
  await type('옛글에더함', '둘')
  await save()
  const d2 = await disk()
  ok('또 저장하면 그 docx 에', !added(d1, d2).length && d2['워드/옛 보고서.docx'] !== d1['워드/옛 보고서.docx'] && words(await file('워드/옛 보고서.docx')).includes('옛글에더함둘'), added(d1, d2).join())

  // 표 칸
  await pick('양식.docx')
  await start()
  await type('가나팀', '둘')
  await save()
  ok('양식 칸에 친 글', words(await file('워드/양식.docx')).includes('가나팀둘'), await toast())
}

if (PART === '6') {
  // 한글을 조합하는 도중에 보관하고 저장해도 글이 그대로
  await pick('공문.docx')
  await start()
  const f = await page.context().newCDPSession(page)
  const make = async (...steps) => { for (const t of steps) { await f.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await page.waitForTimeout(60) } }
  const done = async (t) => { await f.send('Input.insertText', { text: t }); await page.waitForTimeout(60) }
  const at = async (w) => (await body()).split('|').find((x) => x.includes(w)).trim()
  await caret(first)
  await make('ㅎ', '하', '한')
  await done('한')
  await make('ㄱ', '그', '글')
  await page.waitForTimeout(3500) // 조합하다 멈춘 사이 저절로 보관한다
  await shot('we6_조합중')
  const d = (await drafts()).filter((x) => x.dirty).length
  await make('글')
  await done('글')
  await make('ㅊ', '치', '칠')
  await done('칠')
  await page.keyboard.press('Backspace')
  ok('조합하는 사이 보관해도 글이 그대로', await at(first) === first + '한글', `${await at(first)} (보관 ${d})`)
  await make('ㄲ', '끄', '끝')
  await done('끝')
  await btn('저장').click()
  await saved()
  ok('저장한 파일에도', words(await file(A)).includes(first + '한글끝'), words(await file(A)).split('|')[1])
  // 조합하다 말고 [저장]
  await caret(first)
  await make('ㅁ', '마', '말')
  await btn('저장').click()
  await saved()
  console.log('      조합하다 [저장]:', words(await file(A)).split('|')[1], '/', await at(first))
  await caret(first)
  await page.waitForTimeout(300)
  await make('ㅂ', '바', '밖')
  await done('밖')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(2000)
  ok('이어서 치고 Ctrl+S', words(await file(A)).split('|')[1] === await at(first) && /밖$/.test(await at(first)), await at(first))
  // Enter, Tab, Delete, 되돌리기 단추
  await page.keyboard.press('Enter')
  await page.keyboard.type('new line', { delay: 20 })
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+y')
  ok('Enter·되돌리기·다시', (await body()).includes('|new line') || (await body()).includes('|New line'), (await body()).slice(0, 80))
}

if (PART === '7') {
  // 빈 워드 문서
  const make = async () => { await btn('새 문서').click(); await btn('워드 문서(docx)').click(); await start() }
  await page.locator('.dirs .n', { hasText: '워드' }).first().click()
  await make()
  await page.waitForTimeout(2000)
  await shot('we9_새워드')
  ok('쓰기 전에는 보관하지 않음', (await drafts()).length === 0 && await page.locator('.list .ing').count() === 1, JSON.stringify(await drafts()))
  await btn('취소').click()
  await page.waitForTimeout(800)
  ok('쓰지 않았으면 [취소]가 묻지 않음', !seen.length && await page.locator('.list .ing').count() === 0, seen.join())
  await make()
  await page.keyboard.type('New text 2027', { delay: 30 })
  await kept()
  ok('열자마자 칠 수 있고 저절로 보관됨', (await body()).includes('New text 2027') && (await drafts()).some((d) => d.dirty), await body())
  await btn('저장').click()
  ok('달라지는 것 없음', await page.locator('.dlg .risk').count() === 0)
  await page.locator('.dlg input').fill('새 안내문')
  await page.locator('.dlg .primary').evaluate((b) => { b.click(); b.click() })
  await page.locator('.dlg').waitFor({ state: 'detached', timeout: 30000 })
  await page.waitForTimeout(800)
  const d1 = await disk()
  ok('두 번 눌러도 새 파일 하나', added(d0, d1).join() === '워드/새 안내문.docx' && Object.keys(d0).every((k) => d0[k] === d1[k]), added(d0, d1).join() + ' ' + await toast())
  const f = await file('워드/새 안내문.docx')
  ok('저장한 파일에 친 글이 있음', words(f).includes('New text 2027'), words(f))
  fs.writeFileSync('tests/out/새워드.docx', f)
  // 이어서 고쳐 저장하고, 다시 연다. 제목 모양과 표까지
  await type('New text', ' more')
  await (await word()).evaluate(() => { window.Asc.editor.put_Style('Heading 1') })
  await page.keyboard.press('Enter')
  await (await word()).evaluate(() => { window.Asc.editor.put_Table(2, 2) })
  await kept()
  await save()
  await pick('공문.docx')
  await start()
  await pick('새 안내문.docx')
  await start()
  ok('이어 고친 것까지 다시 열림', (await body()).includes('New text 2027 more'), await body())
  const z = unzipSync(await file('워드/새 안내문.docx'))
  const [doc, css] = ['document', 'styles'].map((n) => strFromU8(z[`word/${n}.xml`]))
  const id = doc.match(/<w:pStyle w:val="([^"]+)"/)?.[1]
  ok('제목 모양과 표가 파일에', css.includes(`w:styleId="${id}"`) && /<w:tbl>/.test(doc), id)
  fs.writeFileSync('tests/out/새워드.docx', await file('워드/새 안내문.docx'))
}

await finish()
