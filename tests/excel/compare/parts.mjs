// 칸 안 일부 글자 서식: parts.py make 가 만든 파일에 엑셀이 한 것과 같은 일을 하고 저장한다. 그림은 shot/parts*.png
import fs from 'node:fs'; import { boot, err, settle } from './gc.mjs'
const g = await boot({ w: 1500, h: 900 }); const { run, at, page } = g
const o = new Uint8Array(fs.readFileSync('f/parts.xlsx')); await g.open('parts.xlsx', o); const a = new Uint8Array(await g.save())
const keep = async (n) => { const b = new Uint8Array(await g.save()); let r; try { r = settle(o, a, b) } catch (e) { r = { kind: '오류 ' + err(e) } } fs.writeFileSync('out/' + n, r.bytes || b); console.log(n, '저장', r.kind, r.why || '') }
const typed = async (cell, keys) => { await at(cell); await page.frames()[1].evaluate(() => document.querySelector('canvas').focus()); await page.waitForTimeout(150); for (const k of keys) { if (k.length > 1 && /^[A-Z][a-zA-Z0-9]+$/.test(k)) await page.keyboard.press(k); else await page.keyboard.type(k, { delay: 30 }); await page.waitForTimeout(40) } await page.waitForTimeout(250) }
await at('H1'); await page.waitForTimeout(500); await page.screenshot({ path: 'shot/parts.png' }); fs.writeFileSync('out/parts_none.xlsx', a) // 아무것도 안 고치고 우리가 쓴 것
await run('home.fontColor', { range: 'A1', color: '#0000FF' }); await run('home.bold', { range: 'A2', on: true }); await run('home.fontSize', { range: 'A8', size: 14 })
const paste = async (from, to, what) => { await run('edit.copy', { range: from }); await run(what ? 'edit.pasteSpecial' : 'edit.paste', { at: to, ...(what ? { what } : {}) }) }
await paste('A3', 'F1'); await paste('A3', 'F2', 'values'); await paste('A2', 'F3', 'formulas'); await paste('B2', 'F4', 'values')
await run('cell.set', { cell: 'A10', input: '새로 친 글' })
await paste('D1', 'F6'); await typed('F6', ['새 첫 글자', 'Enter'])
await paste('D1', 'F7'); await typed('F7', ['Delete', '지우고 친 글', 'Enter'])
await paste('D1', 'F8'); await run('edit.replace', { range: 'F8', what: '첫 글자', with: '둘째', all: true })
await paste('D1', 'F9'); await run('edit.clearFormats', { range: 'F9' }); await run('data.sort', { range: 'D1:D3', header: false, keys: [{ column: 'D', order: 'asc' }] })
// F2 로 칸 안에 들어가 「큰 글자」의 「글자」를 「글씨」로
await paste('A5', 'F10'); await typed('F10', ['F2', 'Home', 'ArrowRight', 'ArrowRight', 'Delete', 'Delete', '글씨', 'Enter'])
await paste('A4', 'F11'); await run('home.fontName', { range: 'F11', name: '바탕' }).catch((e) => console.log(err(e)))
await run('home.insertRows', { rows: '1:1' }); await at('H1'); await page.waitForTimeout(500); await page.screenshot({ path: 'shot/parts2.png' }); await keep('parts.xlsx'); await g.end()
