// 화면 시험(자판): 파일이 열리는 사이 찾기 칸이나 창의 칸에 치던 글이 문서로 새지 않는지, 다 열리기 전에 다른 파일로 넘어가도 문서를 누르면 써지는지
// EXCEL = 옛 엑셀(.xls)과 .xlsx 가 함께 든 가짜 폴더(tests/excel/make_old.py)
import { finish, ok, page, W } from './helper.mjs'

const btn = (name) => page.getByRole('button', { name, exact: true })
const q = page.getByRole('searchbox')
const row = (n) => page.locator('.list .row .open', { hasText: n }).first()
const opened = async () => { await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await page.waitForTimeout(500) }
const where = () => page.evaluate(() => { const a = document.activeElement; return a.tagName + (a.closest('.work') ? '(문서)' : '') })
const cell = () => page.frames().filter((f) => f.url().includes('/gridcraft/')).at(-1).evaluate(async () => (await window.gridcraft.execute('cell.get', {})).input)
await page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('메모', { create: true })
  const w = await (await d.getFileHandle('초점 메모.md', { create: true })).createWritable()
  await w.write('# 메모\n\n' + '가나다라 마바사\n'.repeat(3000))
  await w.close()
})
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
const WORD = 'sample words here'
const [NEW, OLD] = ['엑셀이바꿈.xlsx', '옛 양식.xls']

// 찾기 칸에 치는 글은 한 글자도 새지 않는다. 한글 편집기는 여는 동안 자판을 한 번도 가져가지 않는다(잠깐이라도 가져가면 그때 친 글자가 문서로 들어간다)
await page.evaluate(() => { window.__lost = 0; addEventListener('blur', () => { window.__lost++ }) })
for (const [kind, n] of [['한글', '회의 1.hwpx'], ['엑셀', NEW], ['옛 엑셀', OLD], ['md', '초점 메모.md'], ['다시 한글', '회의 3.hwpx']]) {
  await row(n).click()
  await q.click()
  await page.evaluate(() => { window.__lost = 0 })
  await page.keyboard.type(WORD, { delay: 90 })
  await opened()
  await page.keyboard.type('!')
  if (kind.includes('한글')) ok(`${kind}: 편집기가 자판을 가져가지 않음`, await page.evaluate(() => window.__lost) === 0)
  ok(`${kind}: 여는 사이 찾기 칸에 친 글`, await q.inputValue() === WORD + '!', await q.inputValue())
  if (kind === '엑셀') ok('엑셀 칸은 그대로', !String(await cell()).includes('s'), JSON.stringify(await cell()))
  await q.fill('')
  await page.waitForTimeout(500)
}

// 새 문서는 만들자마자 바로 써진다
await btn('새 문서').click()
await page.getByRole('menuitem', { name: '한글 문서(hwpx)' }).or(btn('한글 문서(hwpx)')).first().click()
await opened()
ok('새 한글 문서는 바로 써짐', await where() === 'IFRAME(문서)', await where())
await page.keyboard.type('hello')
await btn('취소').waitFor({ timeout: 8000 }).then(() => ok('친 글이 새 문서에 들어감', true), () => ok('친 글이 새 문서에 들어감', false))

// 창의 칸도 같다
await row('회의 1.hwpx').click()
await page.locator('.list .row.on .open').press('F2')
const name = page.locator('.list .row input[type=text], .list .row input:not([type]), .dlg input').first()
await name.waitFor()
await name.fill('')
await page.keyboard.type(WORD, { delay: 90 })
await opened()
ok('이름 바꾸기 칸에 친 글', await name.inputValue() === WORD, await name.inputValue())
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// 다 열린 뒤에는 사용자가 누른 쪽으로 간다
await q.click()
await page.waitForTimeout(400)
const at = async () => { const b = await page.locator('.work').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7); await page.waitForTimeout(500) }
await at()
ok('찾기 칸에 있다가 문서를 누르면 문서로', await where() === 'IFRAME(문서)', await where())

// 옛 엑셀이 다 열리기 전에 다른 파일로 넘어간다
await row(OLD).click()
await row('회의 1.hwpx').click()
await opened()
await at()
ok('옛 엑셀 여는 중 한글로 넘어가 문서를 누르면 문서로', await where() === 'IFRAME(문서)', await where())
await row(OLD).click()
await row('초점 메모.md').click()
await page.locator('.md-edit textarea').waitFor()
await page.waitForTimeout(500)
await page.locator('.md-edit textarea').click()
await page.waitForTimeout(500)
await page.keyboard.type('써짐')
ok('옛 엑셀 여는 중 md 로 넘어가도 써짐', (await page.locator('.md-edit textarea').inputValue()).includes('써짐'), await where())
await finish()
