import fs from 'node:fs'; import { boot, err } from './gc.mjs'
const g = await boot(); const { run, get, at, key, page } = g; const S = JSON.stringify
const val = async (a) => { const c = await get(a); return c.text ?? c.value }
const shot = (n) => page.screenshot({ path: `shot/${n}.png` })
const focus = () => page.frames()[1].evaluate(() => document.querySelector('canvas').focus())
await g.open('blank.xlsx', fs.readFileSync('f/blank.xlsx'))
const cdp = await page.context().newCDPSession(page)
const comp = async (t) => { await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 229, key: 'Process', code: 'KeyA' }); await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await page.waitForTimeout(60) }
const done = async (t) => { await cdp.send('Input.insertText', { text: t }); await page.waitForTimeout(60) }
// 1 치는 도중에 단추를 누름(가운데 맞춤 447,78 / 굵게 150,78 / 채우기 색)
for (const [n, x, y, c] of [['굵게', 150, 78, 'B2'], ['가운데', 447, 78, 'B3'], ['줄 바꿈', 585, 52, 'B4'], ['왼쪽', 419, 78, 'B5']]) { await at(c); await focus(); await page.waitForTimeout(150); await page.keyboard.type('abc 123', { delay: 30 }); await page.mouse.click(x, y); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(250); const q = await get(c); console.log('영문 치다가', n, S(q.value), q.style.font?.bold, q.style.align.h, q.style.align.wrap) }
// 2 한글 조합 중에 단추·다른 칸을 누름
await at('D2'); await focus(); await page.waitForTimeout(150); for (const t of ['ㄱ', '가']) await comp(t); await done('가'); for (const t of ['ㄴ', '나']) await comp(t); await page.mouse.click(447, 78); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); console.log('한글 조합 중 단추', S((await get('D2')).value)); await shot('ime1')
await at('D4'); await focus(); await page.waitForTimeout(150); for (const t of ['ㄱ', '가']) await comp(t); await done('가'); for (const t of ['ㄴ', '나']) await comp(t); await page.mouse.click(700, 400); await page.waitForTimeout(400); console.log('한글 조합 중 다른 칸', S((await get('D4')).value)); await shot('ime2')
// 3 자음 뒤 한자 키로 특수문자: 조합 글자가 다른 글자로 바뀌어 확정됨
await at('F2'); await focus(); await page.waitForTimeout(150); await comp('ㅁ'); await comp('※'); await done('※'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); console.log('한자 키 특수문자', S((await get('F2')).value))
// 4 단추 누른 뒤 바로 이어 치기, Ctrl+Z
await at('F4'); await page.mouse.click(150, 78); await page.waitForTimeout(200); await page.keyboard.type('xyz', { delay: 30 }); await page.keyboard.press('Enter'); await page.waitForTimeout(200); console.log('단추 뒤 바로 치기', S((await get('F4')).value)); await page.keyboard.press('Control+z'); await page.waitForTimeout(200); console.log('되돌리기', S((await get('F4')).value))
// 5 오른쪽 메뉴가 화면 아래에서
await page.mouse.click(600, 640, { button: 'right' }); await page.waitForTimeout(500); await shot('menu'); await page.keyboard.press('Escape')
// 6 링크 눌러 보기
await g.open('links.xlsx', fs.readFileSync('f/links.xlsx')); await page.waitForTimeout(400); await shot('link0')
const r = await run('sheet.read', { range: 'E1' }); await page.mouse.click(287, 184); await page.waitForTimeout(500); await shot('link1'); console.log('링크 누름', S(await run('selection.stats').catch(err)).slice(0, 100))
// 7 형식·요일·한글 금액이 든 화면
await g.open('fmt.xlsx', fs.readFileSync('f/fmt.xlsx')); await page.waitForTimeout(300); await shot('fmt'); await g.open('recalc.xlsx', fs.readFileSync('f/recalc.xlsx')); await page.waitForTimeout(300); await shot('recalc')
await g.open('web_euckr.xls', fs.readFileSync('f/web_euckr.xls')); await page.waitForTimeout(300); await shot('web')
await g.open('rich.xlsx', fs.readFileSync('f/rich.xlsx')); await page.waitForTimeout(300); await shot('rich')
// 8 인쇄
await g.open('print.xlsx', fs.readFileSync('f/print.xlsx')); const p = await run('file.exportPdf', {}); fs.writeFileSync('out_print.pdf', Buffer.from(p.base64, 'base64')); console.log('인쇄 쪽', p.pages); await g.end()
