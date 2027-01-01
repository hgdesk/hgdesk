// 화면 시험(한글 → PDF): 같은 폴더에 새 PDF, 글자 그대로, 덮어쓰지 않음, 글꼴을 못 보게 했을 때. 먼저 npm run build. FAKE, SIZE
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { allow, editable, finish, H, more, ok, page, piece, shot, W } from './helper.mjs'

const btn = (name) => page.getByRole('button', { name, exact: true })
const toast = (t) => page.waitForFunction((t) => { const x = document.querySelector('.toast')?.textContent || ''; return x.includes(t) && x }, t, { timeout: 20000 }).then((h) => h.jsonValue(), () => '')
const press = async () => { await page.waitForFunction(() => !document.querySelector('.toast')?.textContent); await more('PDF로 저장') }
const row = (n) => page.locator('.list .row', { hasText: n }).locator('.open')
const inFolder = (dir) => page.evaluate(async (dir) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  for (const n of dir) d = await d.getDirectoryHandle(n)
  const out = []
  for await (const [n] of d) if (/\.pdf$/.test(n)) out.push(n)
  return out.sort()
}, dir)
const read = async (dir, name) => {
  const b64 = await page.evaluate(async ([dir, name]) => {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    for (const n of dir) d = await d.getDirectoryHandle(n)
    const b = new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
    return btoa(s)
  }, [dir, name])
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'))
  const size = bytes.length
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  const pages = []
  const fonts = [...new Set((await PDFDocument.load(bytes.slice())).context.enumerateIndirectObjects().map(([, o]) => o.get?.(PDFName.of('BaseFont'))?.toString()).filter(Boolean))]
  let box = null
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i)
    box ??= p.view
    const c = await p.getTextContent()
    pages.push(c.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(''))
  }
  return { pages, fonts, box, size }
}

await allow('local-fonts')
await btn('내 폴더 열기').click()
await editable()
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
await row('회의 1.hwpx').click()
await page.waitForFunction(() => document.querySelector('.ttl')?.title.endsWith('회의 1.hwpx'))
await editable()

// 두 번 눌러도 하나
const t = Date.now()
await btn('더 보기').click()
await page.getByRole('menuitem', { name: 'PDF로 저장' }).evaluate((b) => { b.click(); b.click() })
await btn('더 보기').click()
ok('만드는 동안은 다시 누를 수 없음', await page.getByRole('menuitem', { name: 'PDF로 저장' }).isDisabled())
await page.keyboard.press('Escape')
ok('저장했다고 알림', (await toast('저장했습니다')) === '「회의 1.pdf」 저장했습니다', `${Date.now() - t}ms`)
await page.waitForTimeout(600)
ok('같은 폴더에 하나만', (await inFolder(['회의 휴가'])).join() === '회의 1.pdf')
const a = await read(['회의 휴가'], '회의 1.pdf')
ok('글자로 들어감, 띄어쓰기 그대로', /회의 내용\n1\. \S+ 이야기를 나눔/.test(a.pages[0]) && /장소: \d층 회의실/.test(a.pages[0]))
ok('종이 A4', Math.abs(a.box[2] - 595) < 1 && Math.abs(a.box[3] - 842) < 1, a.box.join(' '))
ok('이 PC 의 글꼴', a.fonts.length > 0 && !a.fonts.some((f) => /Nanum/.test(f)), a.fonts.join(' '))
ok('가벼움', a.size < 200000, Math.round(a.size / 1000) + 'KB')
await row('회의 1.pdf').waitFor()
await press()
ok('있던 것은 두고 (2)로', (await toast('(2)')) === '「회의 1 (2).pdf」 저장했습니다')

// 저장하지 않은 글까지, 화면에 보이는 대로
const lefts = () => page.locator('header.bar').evaluate((e) => [...e.querySelectorAll('button')].filter((b) => b.textContent !== '취소').map((b) => b.textContent + Math.round(b.getBoundingClientRect().left)).join())
const still = await lefts()
const b = await page.locator('.work').boundingBox()
await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
await page.keyboard.press('Control+End')
await page.keyboard.type('방금 쓴 글')
await page.waitForTimeout(400)
await press()
await toast('(3)')
ok('방금 쓴 글까지', (await read(['회의 휴가'], '회의 1 (3).pdf')).pages.join('').includes('방금 쓴 글'))
await shot('hp1_머리줄')
const bar = await page.locator('header.bar').evaluate((e) => ({ w: e.scrollWidth <= e.clientWidth, rows: new Set([...e.querySelectorAll('button')].map((x) => Math.round(x.getBoundingClientRect().top))).size }))
ok('[취소]가 나타나도 다른 단추는 그 자리', await btn('취소').isVisible() && await lefts() === still, still)
ok('단추가 한 줄에 다 보임', bar.w && bar.rows === 1, JSON.stringify(bar))

// 다른 파일을 열면 그 파일의 것이 된다. 모아 둔 파일은 고른 한 건만
await btn('취소').click()
await page.locator('dialog[role=alertdialog] .act button').nth(1).click()
await page.locator('.dirs .n', { hasText: '총무' }).first().click()
await piece('구입품의서 2025.hwp', 3)
await editable()
const before = (await inFolder(['총무', '2026년'])).length
await press()
const said = await toast('저장했습니다')
const name = said.match(/「(.+)」/)?.[1] || ''
const one = await read(['총무', '2026년'], name)
ok('고른 한 건만', before === 0 && one.pages.length === 1 && one.pages[0].includes('구 입 품 의 서'), name)

// 글꼴을 못 보게 하면 앱에 든 글꼴로
await page.evaluate(() => { window.queryLocalFonts = async () => { throw new DOMException('', 'NotAllowedError') } })
await press()
ok('글꼴 허용을 알려 줌', (await toast('저장했습니다')).includes('글꼴을 허용해 주세요'))
await shot('hp2_글꼴없음')
const names = await inFolder(['총무', '2026년'])
const plain = await read(['총무', '2026년'], names.find((n) => n.includes('(2)')))
ok('앱에 든 글꼴로 만듦', plain.fonts.length > 0 && plain.fonts.every((f) => /Nanum/.test(f)) && plain.pages[0].includes('구 입 품 의 서'), plain.fonts.join(' '))

// 누른 지 오래돼 크롬이 묻지 못했을 때
await page.evaluate(() => { window.queryLocalFonts = async () => { throw new DOMException('', 'SecurityError') } })
await press()
ok('다시 눌러 달라고', !!await toast('[PDF로 저장]을 다시 눌러 주세요'))
ok('만들다 만 파일 없음', (await inFolder(['총무', '2026년'])).length === names.length)
console.log(`      ${W}×${H}`)
await finish()
