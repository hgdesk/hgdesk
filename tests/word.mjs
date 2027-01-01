// 화면 시험(워드): 목록·찾기·보기·인쇄·되살리기. 고치기는 wordEdit.mjs. 저장하지 않으므로 폴더 속 파일이 그대로인지도 본다
// 먼저 npm run build 와 tools/put-word.mjs. FAKE = 가짜 한글 폴더, WORD = tests/word/make.py 로 만든 폴더, PART = 1(이 PC 글꼴로) 2(글꼴을 못 보게 했을 때) 3(워드 화면을 못 받을 때·긴 문서)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { WORD } from './editor.mjs'
import { allow, finish, ok, onSure, page, shot } from './helper.mjs'

const PART = process.env.PART || process.argv[2] || '1'
const D = process.env.WORD
if (!D) { console.log('WORD 폴더를 정해 주세요'); process.exit(1) }
const btn = (name) => page.getByRole('button', { name, exact: true })
const names = fs.readdirSync(D).filter((n) => n !== '긴 문서.docx' || PART === '3')
const put = (name, from = name) => page.evaluate(async ([name, b64]) => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('워드', { create: true })
  const w = await (await d.getFileHandle(name, { create: true })).createWritable()
  await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  await w.close()
}, [name, fs.readFileSync(path.join(D, from)).toString('base64')])
for (const n of names) await put(n)
const disk = () => page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('워드')
  const out = {}
  for await (const c of d.values()) out[c.name] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.getFile()).arrayBuffer()))].join()
  return JSON.stringify(Object.entries(out).sort())
})
const before = await disk()

// 인쇄 창으로 넘긴 PDF 를 받아 둔다
await page.evaluate(() => {
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { return this.className === 'paper' ? { print: () => { window.__out = this.src } } : real.call(this) } })
})
const printed = async (how = () => btn('인쇄').click()) => {
  await page.evaluate(() => { window.__out = '' })
  await how()
  await page.waitForFunction(() => window.__out, null, { timeout: 30000 })
  const b = await page.evaluate(async () => { const b = new Uint8Array(await (await fetch(window.__out)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(s) })
  const f = `tests/out/word_${process.pid}.pdf`
  fs.writeFileSync(f, Buffer.from(b, 'base64'))
  try { return JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-W', 'ignore', '-c', 'import fitz,json,sys; d=fitz.open(sys.argv[1]); print(json.dumps([len(d), "".join("".join(p.get_text().split()) for p in d), sorted({f[3].split("+")[-1] for p in d for f in p.get_fonts()})]))', f], { encoding: 'utf8', maxBuffer: 1e8 })) } finally { fs.unlinkSync(f) }
}
// '/ 이름' 인 줄을 누른다
const press = (n) => page.locator('.list').getByText(n.slice(2), { exact: true }).first().click()
const cover = page.locator('.work .cover:visible')
const ready = async () => { const t = Date.now(); await page.waitForTimeout(100); await cover.first().waitFor({ state: 'detached', timeout: 40000 }); return Date.now() - t }
const said = (re) => cover.filter({ hasText: re }).waitFor({ timeout: 30000 }).then(() => true, () => false)
const find = async (t) => { await page.getByRole('searchbox').fill(t); await page.waitForTimeout(500) }
const list = () => page.locator('.list .row:not(:has(.ing))').count()

if (PART !== '2') await allow('local-fonts')
if (PART === '3') await page.route(`https://${WORD}/**`, (r) => r.abort())
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 60000 })
await page.locator('.dirs .n', { hasText: '워드' }).click()
await page.waitForTimeout(300)

if (PART === '1') {
  const all = names.filter((n) => !/^~|암호|깨진/.test(n)).length
  ok('워드 파일이 모두 목록에', await list() === all, `${await list()} / ${all}`)
  ok('목록 그림은 워드', await page.locator('.list .row [alt=워드], .list .row [aria-label=워드]').count() === all)
  await shot('word_list')
  await find('난방유 가나다')
  ok('글로 찾기: 새 형식과 옛 형식', await list() === 2, await page.locator('.list').innerText())
  await find('출처는 가짜 자료집')
  ok('각주로 찾기', await list() === 2, await page.locator('.list').innerText())
  await find('')
  await btn('못 읽은 파일 2개').click()
  const bad = await page.locator('.folds').innerText()
  ok('암호와 깨진 파일은 못 읽은 파일에', /암호 공문\.docx\s*암호 걸림/.test(bad) && /깨진 문서\.docx\s*파일 깨짐/.test(bad) && !bad.includes('~$'), bad.replace(/\n/g, ' ').slice(-90))
  await btn('못 읽은 파일 2개').click()
  await press('/ 공문.docx')
  console.log(`      처음 열기 ${await ready()}ms`)
  await page.waitForTimeout(700)
  await shot('word_1')
  let r = await printed()
  ok('공문 인쇄', r[0] === 1 && /복사용지A4.*1,607,000/.test(r[1]) && r[2].some((f) => /Batang/.test(f)) && r[2].some((f) => /Malgun/.test(f)), r[0] + '쪽 ' + r[2])
  // 문서를 누른 채 Ctrl+P. 키를 누르는 동안 브라우저의 것은 뜨지 않아야 한다
  const at = await page.locator('.work').boundingBox()
  await page.mouse.click(at.x + at.width / 2, at.y + 300)
  r = await printed(() => page.keyboard.press('Control+p'))
  ok('문서 안에서 Ctrl+P', r[0] === 1 && /복사용지A4/.test(r[1]))
  await press('/ 옛 보고서.doc')
  console.log(`      옛 형식 열기 ${await ready()}ms`)
  await page.mouse.click(at.x + at.width / 2, at.y + 300)
  await page.keyboard.press('Control+s')
  await page.keyboard.type('가나abc')
  await page.waitForTimeout(300)
  r = await printed()
  ok('보기에서는 쳐지지 않음', !/abc/.test(r[1]) && await btn('저장').count() === 0)
  r = await printed()
  ok('옛 보고서 인쇄', r[0] === 4 && /각주시험입니다/.test(r[1]), r[0] + '쪽')
  await shot('word_old')
  // 여는 동안 찾기 칸에 치는 글을 문서가 가져가지 않는다
  await press('/ 보고서.docx')
  await page.getByRole('searchbox').click()
  for (const c of '보고서 가짜 자료집') { await page.keyboard.type(c); await page.waitForTimeout(120) }
  await ready()
  await page.waitForTimeout(500)
  await page.keyboard.type('!')
  ok('찾기 칸의 글 그대로', await page.getByRole('searchbox').inputValue() === '보고서 가짜 자료집!', await page.getByRole('searchbox').inputValue())
  await find('')
  // 빨리 바꿔 누르기: 마지막에 누른 것만
  for (const n of ['/ 보고서.docx', '/ 옛 공문.doc', '/ 영문.docx', '/ 양식.docx']) await press(n)
  await ready()
  r = await printed()
  ok('빨리 바꿔 눌러도 마지막 것', /물품구입신청서/.test(r[1]) && !/Quarterly/.test(r[1]), r[1].slice(0, 20))
  await shot('word_form')
  // 목록을 읽은 뒤에 바깥에서 바뀌어 못 열게 된 것과 그다음
  const last = await page.evaluate(() => window.__out)
  await put('옛 양식.doc', '암호 공문.docx')
  await press('/ 옛 양식.doc')
  ok('암호', await said(/^암호가 걸린 문서입니다$/), (await cover.allInnerTexts()).join())
  await btn('인쇄').click()
  await page.waitForTimeout(600)
  await shot('word_locked')
  ok('못 연 문서는 인쇄하지 않음', /다시 누른 뒤 인쇄해/.test(await page.locator('.toast').innerText().catch(() => '')) && last === await page.evaluate(() => window.__out), await page.locator('.toast').innerText().catch(() => '알림 없음'))
  await put('옛 공문.doc', '깨진 문서.docx')
  await press('/ 옛 공문.doc')
  ok('깨진 파일', await said(/^워드 파일을 열지 못했습니다$/), (await cover.allInnerTexts()).join())
  await put('옛 양식.doc')
  await put('옛 공문.doc')
  await press('/ 영문.docx')
  await ready()
  r = await printed()
  ok('못 연 다음에도 열림', r[0] === 2 && /QuarterlySupplyPlan/.test(r[1]), r[0] + '쪽 ' + r[2])
  // 다른 종류로 갔다가 돌아오기(보기)
  await press('/ 옛 보고서.doc')
  await ready()
  await page.locator('.dirs .n', { hasText: '총무' }).first().click()
  await page.locator('.list .row:not(:has(.ing)) .open').first().click()
  await ready()
  ok('한글로 바꾸면 워드는 감춤', await page.locator('.sheet-view:not(.off) iframe').count() === 0)
  await page.locator('.dirs .n', { hasText: '워드' }).click()
  await press('/ 옛 보고서.doc')
  const ms = await ready()
  ok('돌아오면 바로', ms < 600, ms + 'ms')
  ok('폴더 속 파일 그대로', before === await disk())
}
if (PART === '2') {
  await press('/ 공문.docx')
  console.log(`      처음 열기 ${await ready()}ms`)
  await page.waitForTimeout(700)
  await shot('word_nofont')
  let r = await printed()
  ok('글꼴을 못 봐도 열고 인쇄', r[0] === 1 && /복사용지A4/.test(r[1]) && r[2].some((f) => /Nanum/.test(f)), r[0] + '쪽 ' + r[2])
  // 삭제하고 되살리기
  await onSure(() => true)
  await press('/ 양식.docx')
  await ready()
  await page.locator('.list .row.on .del').click()
  await page.waitForFunction(() => /휴지통으로 옮겼습니다/.test(document.querySelector('.toast')?.textContent), null, { timeout: 10000 })
  ok('삭제하면 닫힘', await page.locator('.sheet-view:not(.off)').count() === 0 || !(await page.locator('.ttl').getAttribute('title')).includes('/ 양식.docx'))
  await page.locator('.dirs .n', { hasText: '휴지통' }).click()
  await page.locator('.dlg').waitFor()
  await shot('word_bin')
  await page.locator('.dlg').getByRole('button', { name: '되살리기' }).first().click()
  await page.waitForTimeout(3000) // 뒤에서 다음 문서가 다 열릴 때까지
  await page.keyboard.press('Escape')
  ok('되살린 뒤 Esc 로 휴지통이 닫힘', !await page.locator('.dlg').count())
  ok('되살리면 그대로', before === await disk())
  await page.locator('.dirs .n', { hasText: '워드' }).click()
  await press('/ 양식.docx')
  await ready()
  r = await printed()
  ok('되살린 것도 열림', /물품구입신청서/.test(r[1]))
}
if (PART === '3') {
  await press('/ 공문.docx')
  ok('워드 화면을 못 받음', await said(/^워드 화면을 불러오지 못했습니다/), await cover.first().innerText().catch(() => ''))
  await page.unroute(`https://${WORD}/**`)
  await page.locator('.list .row.on .open').click()
  ok('다시 누르면 열림', await ready() < 30000 && (await printed())[0] === 1)
  await press('/ 긴 문서.docx')
  console.log(`      긴 문서 열기 ${await ready()}ms`)
  const r = await printed()
  ok('긴 문서를 끝까지 인쇄', r[0] === 60 && /제60장긴문서시험/.test(r[1]), r[0] + '쪽')
  ok('폴더 속 파일 그대로', before === await disk())
}
await finish()
