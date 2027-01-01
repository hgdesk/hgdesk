// 화면 시험(엑셀 고치기·새로 쓰기): 저장한 파일을 꺼내 고친 것이 들었는지, 바꾸기 전 것이 이력에 남는지, 남의 것을 덮지 않는지를 본다
// 먼저 npm run build. FAKE = 가짜 한글 폴더, EXCEL = tests/excel/make_gate.py 로 만든 폴더, PART = 1 ~ 5
// PART = 6 은 매크로가 든 엑셀: EXCEL = tests/excel/make_macro.py 로 만든 폴더. PART = 7 은 칸 글꼴과 한글 첫 글자(1 ~ 5 와 같은 폴더)
import fs from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { sheetsOf } from '../src/읽기/excel.js'
import { editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const ready = async (p = page) => { await p.waitForTimeout(200); await p.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await p.waitForTimeout(300) }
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
const file = async (f) => Buffer.from(await page.evaluate(async (f) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const p = f.split('/')
  for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n)
  const b = new Uint8Array(await (await (await d.getFileHandle(p.at(-1))).getFile()).arrayBuffer())
  let s = ''
  for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000))
  return btoa(s)
}, f), 'base64')
const words = (b) => sheetsOf(new Uint8Array(b)).flatMap((s) => s.rows.flat().map((c) => c.t)).join('|')
const H = '한결데스크 이력/'
const hist = (d, f) => Object.entries(d).filter(([k]) => k.startsWith(H + f + '/')).map(([, v]) => v)
const added = (a, b) => Object.keys(b).filter((k) => !(k in a) && !k.startsWith(H))
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ edit: !!d.edit, dirty: d.dirty, size: d.bytes.length, lost: (d.lost || []).map((x) => x.what) }))) } }
}))
const toast = () => page.locator('.toast').innerText().catch(() => '')
const pick = async (name, p = page) => {
  await p.getByRole('searchbox').fill('')
  await p.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  const rows = p.locator('.list .row:not(:has(.ing)):has(img.sheet) .open')
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).click()
    if ((await p.locator('.ttl').getAttribute('title')).endsWith(name)) return ready(p)
  }
  throw new Error(name + ' 없음: ' + await p.locator('.list').innerText())
}
const seen = []
let yes = true // 확인 창에 할 답
page.on('dialog', (d) => { seen.push(d.type() + ':' + d.message()); if (yes) d.accept(); else d.dismiss() })
await onSure((m) => { seen.push(m); return yes })
const setup = async (p = page) => {
  await p.locator('.app').waitFor({ timeout: 40000 })
  await p.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
}
const start = async (p = page) => { await editable(p); await ready(p) }
// 고치는 화면에서 프로그램 명령을 부른다
const grid = (p = page) => p.frames().filter((f) => f.url().includes('/gridcraft/') && !f.url().includes('readonly')).at(-1)
const run = (id, q = {}, p = page) => grid(p).evaluate(([id, q]) => window.gridcraft.execute(id, q), [id, q])
const cell = async (a) => JSON.stringify(await run('cell.get', { cell: a }))
// 손으로 치는 것처럼. 칸은 명령으로 고르고 글은 자판으로 친다
const type = async (a, t, end = 'Enter') => {
  await run('selection.set', { range: a }).catch((e) => console.log('      고르기', String(e)))
  await grid().evaluate(() => document.querySelector('canvas').focus())
  await page.waitForTimeout(150)
  await page.keyboard.type(t, { delay: 40 })
  if (end) await page.keyboard.press(end)
  await page.waitForTimeout(150)
}
const kept = () => page.waitForTimeout(3500) // 저절로 보관할 때까지

await btn('내 폴더 열기').click()
await setup()
const PART = process.env.PART || process.argv[2] || '12345'
const A = '엑셀/01 지출결의서.xlsx'
const C = '엑셀/04 실적 차트.xlsx'
const d0 = await disk()

if (PART.includes('1')) {
  await pick('01 지출결의서.xlsx')
  ok('엑셀은 이력·인쇄·저장', (await Promise.all(['이력', '인쇄', '페이지 골라 새 파일로', '저장'].map((n) => btn(n).count()))).join('') === '1101', (await text('.bar')).replace(/\n/g, ' | '))
  let t = Date.now()
  await start()
  console.log(`      고치기 여는 데 ${Date.now() - t}ms`)
  await page.waitForTimeout(800)
  await shot('g1_고치기')
  ok('고치기 전에는 [취소]가 없음', await btn('취소').count() === 0)
  await page.waitForTimeout(2500)
  ok('열기만 하면 보관도 고침 표시도 없음', (await drafts()).every((d) => !d.dirty), JSON.stringify(await drafts()))
  await pick('03 비품 대장.xlsx')
  await page.waitForTimeout(1000)
  ok('고치지 않고 나가면 남는 것 없음', (await drafts()).length === 0 && JSON.stringify(await disk()) === JSON.stringify(d0), JSON.stringify(await drafts()))

  await pick('01 지출결의서.xlsx')
  await start()
  await type('B7', '자판으로친글')
  ok('친 글이 칸에 들어감', (await cell('B7')).includes('자판으로친글'), (await cell('B7')).slice(0, 120))
  await kept()
  ok('저절로 보관함', (await drafts()).some((d) => d.dirty && d.edit), JSON.stringify(await drafts()))
  ok('[취소]와 「수정 중」', await btn('취소').count() === 1 && await page.locator('.list .tag', { hasText: '수정 중' }).count() === 1)
  ok('아직 파일은 그대로', JSON.stringify(await disk()) === JSON.stringify(d0))
  t = Date.now()
  await btn('저장').click()
  await page.locator('.toast').waitFor()
  console.log(`      저장하는 데 ${Date.now() - t}ms`)
  await page.waitForTimeout(1000)
  const d1 = await disk()
  ok('그 파일만 바뀌고 바꾸기 전 것이 이력에', d1[A] !== d0[A] && hist(d1, A).length === 1 && hist(d1, A)[0] === d0[A] && !added(d0, d1).length, await toast())
  const f1 = await file(A)
  ok('저장한 파일에 친 글이 있음', words(f1).includes('자판으로친글'))
  fs.writeFileSync('tests/out/저장1.xlsx', f1)

  // 이어서 또 고쳐 Ctrl+S, 입력하던 칸도 들어간다
  await type('F8', '입력하던칸', '')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(3000)
  const d2 = await disk()
  ok('Ctrl+S 로도 저장, 입력하던 칸까지', d2[A] !== d1[A] && words(await file(A)).includes('입력하던칸') && words(await file(A)).includes('자판으로친글'), await toast())
  ok('이력 둘', hist(d2, A).length === 2 && hist(d2, A).includes(d1[A]))
  await btn('저장').click()
  await page.waitForTimeout(2000)
  ok('고친 것 없이 또 눌러도 같은 파일', (await disk())[A] === d2[A] && hist(await disk(), A).length === 2, await toast())

  // 이력과 되돌리기
  await btn('이력').click()
  await page.locator('.ver').nth(2).waitFor()
  await page.waitForTimeout(1500)
  const list = await page.locator('.ver').allInnerTexts()
  ok('이력 세 줄에 바뀐 글', list.length === 3 && /입력하던칸/.test(list[0]) && /자판으로친글/.test(list[1]) && /처음/.test(list[2]), JSON.stringify(list))
  await shot('g2_이력')
  await page.locator('.ver').nth(2).click()
  await ready()
  await page.waitForTimeout(800)
  await shot('g3_이력처음')
  await btn('이때로 되돌리기').click()
  await page.waitForTimeout(3000)
  const d3 = await disk()
  ok('되돌림', d3[A] === d0[A] && hist(d3, A).includes(d2[A]), await toast())
}

if (PART.includes('2')) {
  // 껐다 켜도 이어 쓰고, 버리면 그대로
  await pick('01 지출결의서.xlsx')
  await start()
  await type('B7', '쓰다만글')
  await kept()
  await page.reload()
  await setup()
  await btn('이어 쓰기').click()
  await btn('저장').waitFor()
  await ready()
  ok('껐다 켜도 이어 씀', (await cell('B7')).includes('쓰다만글'), seen.join(' '))
  await btn('취소').click()
  await page.waitForTimeout(1500)
  await ready()
  ok('버리면 파일 그대로', JSON.stringify(await disk()) === JSON.stringify(d0) && (await drafts()).length === 0, seen.at(-1))

  // 치자마자 한글 문서로 갔다 온다
  await start()
  await type('B7', '치자마자', '')
  await page.locator('.dirs .n', { hasText: '회의 휴가' }).first().click()
  await page.locator('.list .row:not(:has(.ing)) .open').first().click()
  await ready()
  await page.waitForTimeout(800)
  ok('한글로 옮겨도 보관함', (await drafts()).filter((d) => d.dirty).length === 1, JSON.stringify(await drafts()))
  await page.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await ready()
  ok('돌아오면 입력하던 칸도 있음', (await cell('B7')).includes('치자마자'), (await cell('B7')).slice(0, 100))

  // 그 사이 다른 프로그램이 바꿨으면 덮지 않는다
  await page.evaluate(async (f) => {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    const p = f.split('/')
    for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n)
    const w = await (await d.getFileHandle(p.at(-1))).createWritable()
    await w.write('남이 쓴 것')
    await w.close()
  }, A)
  const d1 = await disk()
  await btn('저장').click()
  await page.waitForTimeout(3000)
  const d2 = await disk()
  ok('남이 바꾼 것은 그대로, 내 것은 (2)로', d2[A] === d1[A] && added(d1, d2).join() === '엑셀/01 지출결의서 (2).xlsx' && words(await file('엑셀/01 지출결의서 (2).xlsx')).includes('치자마자'), await toast())
}

if (PART.includes('3')) {
  // 통째로 저장해야 해도 달라지는 것이 없으면 그 파일에
  const row = async () => {
    await pick('04 실적 차트.xlsx')
    await start()
    await run('home.insertRows', { rows: '6:6' })
    await type('A6', '새달')
    await kept()
    await btn('저장').click()
    await page.waitForTimeout(3000)
  }
  const say = page.locator('.dlg .risk')
  await row()
  const d1 = await disk()
  ok('달라지는 것이 없으면 그 파일에 저장', d1[C] !== d0[C] && hist(d1, C)[0] === d0[C] && await say.count() === 0, await toast())
  fs.writeFileSync('tests/out/저장3.xlsx', await file(C))

  // 프로그램이 모르는 것이 든 파일이면, 사라질 것을 보여 주고 새 파일로만
  const odd = unzipSync(new Uint8Array(await file(C)))
  odd['xl/모르는것.bin'] = odd['xl/slicers/slicer1.xml'] = strToU8('<a/>')
  await page.evaluate(async (b) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('엑셀')
    const w = await (await d.getFileHandle('04 실적 차트.xlsx')).createWritable()
    await w.write(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)))
    await w.close()
  }, Buffer.from(zipSync(odd)).toString('base64'))
  await pick('03 비품 대장.xlsx')
  await pick('04 실적 차트.xlsx')
  await start()
  ok('밖에서 바뀐 파일은 새로 읽어 엶', await btn('저장').isEnabled() && !(await drafts()).length)
  await pick('03 비품 대장.xlsx')
  const o2 = await disk()
  await row()
  await shot('g4_달라지는것')
  const told = (await say.innerText().catch(() => '')).replace(/\n/g, ' | ')
  ok('달라지는 것을 보여 줌', /슬라이서/.test(told) && /그 밖의 내용/.test(told), told)
  ok('보여 주는 동안 파일은 그대로', JSON.stringify(await disk()) === JSON.stringify(o2))
  await page.locator('.dlg .primary').click()
  await page.waitForTimeout(3000)
  const o3 = await disk()
  ok('새 파일로 저장, 원래 파일은 그대로', o3[C] === o2[C] && added(o2, o3).length === 1 && words(await file(added(o2, o3)[0])).includes('새달'), added(o2, o3).join())

  // 빈 엑셀 문서
  await btn('새 문서').click()
  await btn('엑셀 문서').click()
  await start()
  await type('B7', '새로쓴글')
  await btn('저장').click()
  await shot('g5_새로쓰기저장')
  ok('모아 둔 파일 고르기는 없음', await page.locator('.dlg .way').count() === 0)
  await page.locator('.dlg input').fill('새 결의서')
  const before = await disk()
  await page.locator('.dlg .primary').evaluate((b) => { b.click(); b.click() })
  await page.waitForTimeout(3500)
  const d2 = await disk()
  ok('두 번 눌러도 새 파일 하나', added(before, d2).join() === '엑셀/새 결의서.xlsx' && d2[A] === d0[A] && words(await file('엑셀/새 결의서.xlsx')).includes('새로쓴글'), added(before, d2).join() + ' ' + await toast())
  await page.getByRole('searchbox').fill('새로쓴글')
  await page.waitForTimeout(1500)
  ok('찾기에도 나옴', await page.locator('.list .row').count() === 1)
}

if (PART.includes('4')) {
  // 이력을 못 남기면 저장하지 않는다
  await pick('01 지출결의서.xlsx')
  await start()
  await type('B7', '이력못남김')
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.getDirectoryHandle
    window.__fix = () => { FileSystemDirectoryHandle.prototype.getDirectoryHandle = real }
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) { return o?.create ? Promise.reject(new DOMException('x', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await btn('저장').click()
  await page.waitForTimeout(2500)
  ok('이력을 못 남기면 파일을 안 바꿈', JSON.stringify(await disk()) === JSON.stringify(d0), await toast())
  await page.evaluate(() => window.__fix())

  // 다른 탭
  const two = await page.context().newPage()
  await two.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서') })
  await two.goto(page.url())
  await setup(two)
  await two.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  await two.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await two.waitForTimeout(3000)
  ok('다른 탭에서는 열리지 않음', /다른 탭에서/.test(await two.locator('.work .cover:visible').innerText().catch(() => '')), await two.locator('.work .cover:visible').innerText().catch(() => ''))
  await two.close()
  await btn('저장').click()
  await page.waitForTimeout(3000)
  const d1 = await disk()
  ok('다시 누르면 저장', d1[A] !== d0[A] && hist(d1, A)[0] === d0[A] && words(await file(A)).includes('이력못남김'), await toast())

  // 프로그램이 내용을 못 돌려주면 옮기지 않고 알린다
  await type('B8', '못꺼낸글')
  await grid().evaluate(() => {
    const g = window.gridcraft
    const real = g.execute
    window.__fix = () => { g.execute = real }
    g.execute = (id, q) => (id === 'file.saveBytes' ? Promise.reject(new Error('x')) : real.call(g, id, q))
  }).catch((e) => console.log('      막기', String(e)))
  await kept()
  await page.locator('.list .row:not(:has(.ing)):has(img.sheet) .open').nth(1).click()
  await page.waitForTimeout(2000)
  await shot('g6_못꺼냄')
  ok('다른 문서를 보러 가면 보관하지 못했다고 알림', /보관하지 못했습니다/.test(await toast()), await toast())
  ok('고치던 엑셀도 엑셀 그림', await page.locator('.list .row:has(.ing) img.sheet').count() === 1)
  await grid().evaluate(() => window.__fix())
  await page.locator('.dirs .n', { hasText: '엑셀' }).first().click()
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await ready()
  await btn('저장').click()
  await page.waitForTimeout(3000)
  ok('돌아와 저장하면 그 글이 들어감', words(await file(A)).includes('못꺼낸글'), await toast())
}

if (PART.includes('5')) {
  // 형식마다 할 수 있는 것
  await pick('매크로.xlsm')
  ok('.xlsm 도 바로 고침', await btn('저장').isEnabled(), (await text('.bar')).replace(/\n/g, ' | '))
  await pick('옛 대장.xls')
  ok('.xls 는 보기만', await btn('저장').count() === 0)

  // [인쇄]를 누르면 엑셀 화면이 인쇄할 PDF 를 만들어 인쇄 창으로 넘긴다. 화면 없는 크롬은 거기서 죽으므로 넘기기 직전까지만 본다
  const paper = async () => {
    const g = page.frames().filter((f) => f.url().includes('/gridcraft/'))
    for (const f of g) await f.evaluate(() => { const real = Node.prototype.appendChild; window.__pdf = 0; Node.prototype.appendChild = function (n) { if (n.tagName !== 'IFRAME') return real.call(this, n); window.__pdf++; return n } })
    await btn('인쇄').click()
    await page.waitForTimeout(1500)
    return (await Promise.all(g.map((f) => f.evaluate(() => window.__pdf)))).join('') + (await toast())
  }
  await pick('01 지출결의서.xlsx')
  const seen1 = await paper()
  ok('보는 엑셀 인쇄', /^0*10*$/.test(seen1), seen1)

  // 메뉴와 알림이 한국어인지, 다른 파일을 열 수 없는지
  await pick('05 확인서 그림.xlsx')
  await start()
  await shot('g7_그림')
  const seen2 = await paper()
  ok('고치는 엑셀 인쇄', /^0*10*$/.test(seen2), seen2)
  const first = await run('cell.get', { cell: 'B4' }).then(JSON.stringify, String)
  const box = await page.locator('.sheet-view:not(.off) iframe').boundingBox()
  await page.mouse.click(box.x + 300, box.y + 300)
  await page.keyboard.press('Control+o')
  await page.keyboard.press('Control+n')
  await page.waitForTimeout(800)
  await shot('g8_단축키')
  ok('Ctrl+O, Ctrl+N 을 눌러도 다른 문서로 바뀌지 않음', first === await run('cell.get', { cell: 'B4' }).then(JSON.stringify, String), first.slice(0, 80))
  await page.mouse.click(box.x + 300, box.y + 300, { button: 'right' })
  await page.waitForTimeout(500)
  await shot('g9_오른쪽메뉴')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(2000)
  ok('눌러만 보면 고친 것이 없음', (await drafts()).every((d) => !d.dirty), JSON.stringify(await drafts()))
  // 되살리기(Ctrl+Z)로 원래대로면
  await type('B4', '바꿈')
  await page.keyboard.press('Control+z')
  await kept()
  await shot('g10_되살림')
  ok('Ctrl+Z 로 되돌림', !JSON.stringify(await run('cell.get', { cell: 'B4' })).includes('바꿈'), JSON.stringify(await drafts()))
}

if (PART.includes('6')) {
  // 매크로가 든 엑셀: 매크로, 시트에 단 이름표, 버튼에 연결한 매크로가 그대로 남아야 한다
  const M = '엑셀/매크로 버튼.xlsm'
  const parts = async (f) => {
    const z = unzipSync(new Uint8Array(await file(f)))
    const all = Object.fromEntries(Object.entries(z).map(([n, b]) => [n, strFromU8(b)]))
    const codes = Object.entries(all).filter(([n]) => /^xl\/(workbook|worksheets\/[^/]+)\.xml$/.test(n)).map(([, t]) => t.match(/<(?:workbookPr|sheetPr)\b[^>]*codeName="([^"]*)"/)?.[1]).filter(Boolean).sort().join()
    return { vba: Buffer.from(z['xl/vbaProject.bin'] || []).toString('base64'), codes, push: (Object.values(all).join('').match(/say_hello/g) || []).length, type: all['[Content_Types].xml'].includes('macroEnabled.main+xml'), rel: all['xl/_rels/workbook.xml.rels'].includes('vbaProject.bin') }
  }
  const p0 = await parts(M)
  const good = (p, codes = 'Sheet1,Sheet2,ThisWorkbook') => p.vba === p0.vba && p.vba.length > 9000 && p.codes === codes && p.push === p0.push && p.type && p.rel
  const brief = (p) => JSON.stringify({ ...p, vba: p.vba.length })
  ok('견본에 매크로가 있음', good(p0), brief(p0))
  const say = page.locator('.dlg .risk')
  const go = async () => { await kept(); await btn('저장').click(); await page.waitForTimeout(3000) }
  const d0 = await disk()
  await pick('매크로 버튼.xlsm')
  await start()
  await run('sheet.activate', { sheet: '대장' })
  await page.waitForTimeout(600)
  await shot('g11_매크로')
  await type('B3', '고친품목')
  await go()
  const d1 = await disk()
  ok('칸을 고쳐 저장', d1[M] !== d0[M] && words(await file(M)).includes('고친품목') && hist(d1, M)[0] === d0[M], await toast())
  ok('칸을 고쳐도 매크로 그대로', good(await parts(M)), brief(await parts(M)))
  await run('home.insertRows', { rows: '5:5' })
  await type('B5', '넣은줄')
  await go()
  ok('줄을 넣어도 매크로 그대로', words(await file(M)).includes('넣은줄') && good(await parts(M)) && await say.count() === 0, brief(await parts(M)) + await toast())
  await run('sheet.rename', { sheet: '설정', name: '새 설정' })
  await go()
  ok('시트 이름을 바꿔도 매크로 그대로', sheetsOf(new Uint8Array(await file(M))).some((s) => s.name === '새 설정') && good(await parts(M)) && await say.count() === 0, brief(await parts(M)) + await toast())
  fs.writeFileSync('tests/out/매크로저장.xlsm', await file(M))

  // 매크로가 달린 시트를 지우면 알려 주고 새 파일로만
  const d2 = await disk()
  await run('home.deleteSheet', { sheet: '새 설정' })
  await go()
  await shot('g12_매크로시트지움')
  ok('매크로가 달린 시트를 지우면 알림', /시트에 연결된 매크로/.test(await say.innerText().catch(() => '')) && (await disk())[M] === d2[M], await say.innerText().catch(() => ''))
  await page.locator('.dlg .primary').click()
  await page.waitForTimeout(3000)
  const d3 = await disk()
  const n3 = added(d2, d3)
  ok('원래 파일은 두고 새 .xlsm 으로', d3[M] === d2[M] && n3.length === 1 && n3[0].endsWith('.xlsm') && good(await parts(n3[0]), 'Sheet1,ThisWorkbook'), n3.join())
  fs.writeFileSync('tests/out/매크로시트지움.xlsm', await file(n3[0]))
}

if (PART.includes('7')) {
  await pick('01 지출결의서.xlsx')
  await start()
  await run('home.insertSheet')
  await page.waitForTimeout(800)
  const box = await (await grid().frameElement()).boundingBox()
  const cells = () => page.screenshot({ clip: { x: box.x, y: box.y + 200, width: 700, height: 300 } }).then((b) => b.toString('base64')) // 메뉴 아래 칸들만
  const cdp = await page.context().newCDPSession(page)
  const compose = async (s) => { await cdp.send('Input.imeSetComposition', { text: s, selectionStart: 1, selectionEnd: 1 }); await page.waitForTimeout(250); return cells() }
  await run('selection.set', { range: 'B3' })
  await grid().evaluate(() => document.querySelector('canvas').focus())
  await page.waitForTimeout(500)
  const empty = await cells()
  ok('가만히 두면 화면이 그대로', await cells() === empty)
  const [one, two] = [await compose('ㅎ'), await compose('하')]
  await shot('g13_첫글자조합')
  ok('첫 글자를 조합하는 동안 칸에 보임', one !== empty && two !== one)
  ok('조합 중에는 아직 칸에 안 들어감', !(await cell('B3')).includes('하'))
  // 다음 글자의 첫 자모가 앞 글자를 끝낸다
  await cdp.send('Input.insertText', { text: '한' })
  await compose('ㄱ')
  await compose('글')
  await cdp.send('Input.insertText', { text: '글' })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  ok('조합한 글이 빠짐없이 들어감', (await cell('B3')).includes('"한글"'), (await cell('B3')).slice(0, 120))
  // 글꼴마다 다른 모양
  await run('cell.set', { cell: 'B3', input: '한결 가나다' })
  const looks = {}
  for (const name of ['맑은 고딕', '바탕', '궁서', '굴림', '없는 글꼴']) {
    await run('home.fontName', { range: 'B3', name })
    await page.waitForTimeout(700)
    looks[name] = await cells()
  }
  await shot('g14_글꼴')
  ok('글꼴을 바꾸면 칸의 모양이 바뀜', new Set(['맑은 고딕', '바탕', '궁서', '굴림'].map((n) => looks[n])).size === 4)
  ok('이 PC 에 없는 글꼴은 맑은 고딕으로', looks['없는 글꼴'] === looks['맑은 고딕'])
}
await finish()
