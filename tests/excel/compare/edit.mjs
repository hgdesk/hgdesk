import fs from 'node:fs'; import { boot, err, settle } from './gc.mjs'
const only = process.argv.slice(2); const g = await boot(); const { run, get, at, key, page } = g
const S = (v) => JSON.stringify(v)
const val = async (a, sh) => { const c = await get(a, sh); return c.text ?? c.display ?? c.displayed ?? c.value }
let o, a
const open = async (n) => { o = new Uint8Array(fs.readFileSync('f/' + n)); await g.open(n, o); a = new Uint8Array(await g.save()) }
const keep = async (n) => { const b = new Uint8Array(await g.save()); let r; try { r = settle(o, a, b) } catch (e) { r = { kind: '오류 ' + err(e) } } fs.writeFileSync('out/' + n, r.bytes || b); return `[저장 ${r.kind}${r.why ? ' ' + r.why : ''}]` }
const J = {
  async recalc() {
    await open('recalc.xlsx'); console.log('  연 직후', await val('B5'), '|', await val('B6'), '|', await val('B7'), '| 집계', await val('A1', '집계'), await val('A2', '집계'))
    await run('cell.set', { cell: 'D9', input: '상관없는 칸' }); console.log('  다른 칸만 고침', await val('B5'), '|', await val('B6'), await keep('recalc_other.xlsx'))
    await open('recalc.xlsx'); await run('cell.set', { cell: 'A1', input: '20' }); await run('cell.set', { cell: 'A5', input: '2000000' }); console.log('  금액 고침', await val('B5'), '|', await val('B6'), '|', await val('B7'), '| 집계', await val('A1', '집계'), await val('A2', '집계'), await val('A3', '집계'), await keep('recalc.xlsx'))
  },
  async links() {
    await open('links.xlsx'); const show = async () => { const r = []; for (const i of [2, 3, 4]) { const c = await get('B' + i); r.push([c.value, c.hyperlink?.target || c.hyperlink, (await get('C' + i)).comment?.text || (await get('C' + i)).comment]) } return S(r) }
    console.log('  처음', await show()); await run('data.sort', { range: 'A1:C4', header: true, keys: [{ column: 'A', order: 'desc' }] }); console.log('  정렬 뒤', await show(), await keep('links.xlsx'))
    for (const c of ['E1', 'E4', 'F5']) { await run('sheet.activate', { sheet: '표' }); let r; try { r = await run('link.open', { cell: c }) } catch (e) { r = err(e) } const n = await run('sheet.list').catch(() => null); console.log('  링크 열기', c, S(r).slice(0, 160), n ? S(n).slice(0, 120) : '') }
    console.log('  메일 링크', S((await get('E2', '표')).hyperlink))
  },
  async protect() {
    await open('protect.xlsx'); await at('B11'); await key('18'); console.log('  풀린 합친 칸', await val('B11'), 'C11', await val('C11')); await page.screenshot({ path: 'shot/protect1.png' })
    await page.keyboard.press('Escape'); await at('A1'); await key('바꿈'); await page.screenshot({ path: 'shot/protect2.png' }); console.log('  잠긴 칸', await val('A1')); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  },
  async pics() {
    await open('pics.xlsx'); const l = await run('sheet.read', {}); const png = fs.readFileSync('f/a.png').toString('base64'); const obj = await run('document.outline').catch(() => null)
    let done = ''; for (const id of [1, 2, 3, 0]) { try { await run('object.delete', { kind: 'image', id }); done = id; break } catch (e) { done = err(e) } } console.log('  지움', done); const n = await run('insert.picture', { base64: png, mime: 'image/png', at: 'F6', width: 80, height: 40 }); console.log('  새 그림', S(n).slice(0, 100), await keep('pics.xlsx'))
  },
  async names() { await open('names.xlsx'); console.log('  처음', await val('B1'), await val('B2')); await run('cell.set', { cell: 'A1', input: '2000' }); console.log('  고침', await val('B1'), await val('B2'), await keep('names.xlsx')) },
  async valid() {
    await open('valid.xlsx'); for (const [c, bad, good] of [['A1', '999', '5'], ['B1', '없음', '예'], ['C1', '없음', '아니요'], ['D1', '2030-01-01', '2026-05-05']]) {
      await at(c); await key(bad); await page.screenshot({ path: `shot/valid_${c}.png` }); await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300); const v1 = await val(c); await page.screenshot({ path: `shot/valid_${c}b.png` }); await at(c); await key(good); console.log('  ' + c, bad, '→', S(v1), ' / ', good, '→', S(await val(c))) }
  },
  async rich() {
    await open('rich.xlsx'); await run('cell.set', { cell: 'A2', input: '고침' }); console.log('  다른 칸 고침', await keep('rich.xlsx')); await run('edit.copy', { range: 'A1' }); await at('B5'); await run('edit.pasteSpecial', { what: 'values' }); console.log('  값만 붙이기', S(await val('B5')), await keep('rich2.xlsx')); await run('home.insertRows', { rows: '1:1' }); console.log('  줄 넣기', await keep('rich3.xlsx'))
  },
  async charref() {
    await open('charref.xlsx'); await run('cell.set', { cell: 'B2', input: '99' }); console.log('  값만', await keep('charref1.xlsx')); await run('home.insertRows', { rows: '3:3' }); console.log('  줄 넣기', S((await get('C4')).formula), await keep('charref2.xlsx')); await run('home.insertColumns', { cols: 'A:A' }); console.log('  열 넣기', S((await get('D4')).formula), await keep('charref3.xlsx'))
  },
  async hancell() { await open('hancell.xlsx'); await run('cell.set', { cell: 'B4', input: '고침' }); console.log('  값만', await keep('hancell1.xlsx')); await run('home.bold', { range: 'B5', on: true }); console.log('  굵게', await keep('hancell2.xlsx')) },
  async nodim() { for (const n of ['nodim', 'quote1']) { await open(n + '.xlsx'); await run('cell.set', { cell: 'H9', input: '3000' }); console.log('  ' + n, await keep(n + '.xlsx')) } },
  async outer() { await open('outer.xlsx'); console.log('  처음', await val('A1'), await val('A2'), await val('A3'), S((await get('A1')).formula)); await run('sheet.activate', { sheet: 'Data' }); await run('home.insertRows', { rows: '3:3' }); console.log('  줄 넣은 뒤', S((await get('A1', '요약')).formula), S((await get('A2', '요약')).formula), await val('A1', '요약'), await keep('outer.xlsx')) },
  async shared() { await open('shared.xlsx'); await run('cell.set', { cell: 'A1', input: '15' }); console.log('  값', await val('B1'), await val('C1'), await val('B2'), await keep('shared1.xlsx')); await run('home.insertRows', { rows: '5:5' }); console.log('  줄 넣기', S((await get('B6')).formula), S((await get('B21')).formula), await keep('shared2.xlsx')); await run('home.deleteColumns', { cols: 'B:B,D:D' }); console.log('  떨어진 두 열 지우기', S(await run('sheet.read', { range: 'A1:D2', formulas: true })).slice(0, 200), await keep('shared3.xlsx')) },
  async merge() { await open('print.xlsx'); await at('A6:C9'); let r; try { r = S(await run('home.mergeCells', {})) } catch (e) { r = err(e) } console.log('  겹쳐 합치기', r, S((await get('A6')).merge), S((await get('B7')).merge)) },
  async wrap() { await open('blank.xlsx'); await at('B2'); await page.frames()[1].evaluate(() => document.querySelector('canvas').focus()); await page.keyboard.type('첫 줄'); await page.keyboard.press('Alt+Enter'); await page.keyboard.type('둘째 줄'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); const c = await get('B2'); console.log('  Alt+Enter', S(c.value), '줄 바꿈', c.style.align.wrap); await page.screenshot({ path: 'shot/wrap.png' }) },
  async fill() {
    const F = JSON.parse(fs.readFileSync(new URL('fill.json', import.meta.url))); await open('blank.xlsx'); let n = 0
    for (const v of F.src) {
      const q = v.join('|'), [f, only] = /^[^|]+=/.test(q) && v.length === 1 ? [q.slice(0, q.indexOf('=')), q.slice(q.indexOf('=') + 1)] : ['', null]
      await run('edit.clearAll', { range: 'A1:A60' })
      for (const top of [1, 50]) for (const [j, t] of (only === null ? v : [only]).entries()) { if (f) await run('home.numberFormat', { range: 'A' + (top + j), code: f }); if (t !== '') await run('cell.set', { cell: 'A' + (top + j), input: t }) }
      await run('edit.autoFill', { source: `A1:A${v.length}`, target: 'A1:A14' }); await run('edit.autoFill', { source: `A50:A${49 + v.length}`, target: `A44:A${49 + v.length}` })
      const got = async (from, len) => { const r = []; for (let k = 0; k < len; k++) r.push(await val('A' + (from + k)) ?? ''); return r }
      for (const [how, from, want] of [['아래로', 1, F.ans[q]], ['위로', 44, F.up[q]]]) { const r = await got(from, want.length); if (S(r) === S(want)) n++; else console.log(`  ${q} ${how}`, '\n     엑셀', want.join(' '), '\n     우리', r.join(' ')) }
    }
    console.log('  채우기 같음', n, '/', F.src.length * 2)
  },
  async fmt() { await open('fmt.xlsx'); for (let i = 1; i < 8; i++) console.log('  ', S(await val('A' + i)), (await get('A' + i)).style.num_fmt ?? '') },
  async misc() {
    await open('blank.xlsx'); console.log('  새 시트', S(await run('home.insertSheet')), S(await run('home.insertSheet')).slice(0, 80)); await run('cell.set', { cell: 'A1', input: '10' }); await run('cell.set', { cell: 'A2', input: '20' }); await run('cell.set', { cell: 'A3', input: '30' }); await run('cell.set', { cell: 'B3', input: '원래 있던 값' }); await at('A1:A3'); await run('formulas.autoSum', {}).catch((e) => console.log(err(e))); console.log('  자동 합계', S(await run('sheet.read', { range: 'A1:B4', formulas: true })))
    await run('cell.set', { cell: 'D1', input: "주식회사 가나" }); await run('cell.set', { cell: 'D2', input: '가나*다' }); for (const w of [['가나*', 'X'], ['~*', 'Y']]) console.log('  바꾸기', w[0], S(await run('edit.replace', { what: w[0], with: w[1], all: true })), await val('D1'), await val('D2'))
    await open('d1904.xlsx'); await run('cell.set', { cell: 'B2', input: '2026-10-29' }); console.log('  1904 파일', await val('B1'), await val('B2'), S((await get('B1')).value), S((await get('B2')).value), await keep('d1904.xlsx'))
    await open('names.xlsx'); await run('sheet.rename', { name: '견적 새이름' }); await run('pageLayout.printArea', { range: 'A1:B2' }); console.log('  이름 바꾼 시트의 인쇄 영역', await keep('renamed.xlsx'))
  },
  async one() { for (const n of ['big1.xlsx', 'big2.xlsx']) { await open(n); await run('cell.set', { cell: 'D2', input: '5000' }); const t = Date.now(); console.log('  ' + n, '한 칸 고쳐 저장', await keep('one_' + n), ((Date.now() - t) / 1000).toFixed(1) + '초') } },
  async big() {
    for (const n of ['big1.xlsx', 'big2.xlsx']) { const t = [Date.now()]; const lap = () => { t.push(Date.now()); return ((t.at(-1) - t.at(-2)) / 1000).toFixed(1) + '초' }
      o = new Uint8Array(fs.readFileSync('f/' + n)); await g.open(n, o); const t1 = lap(); a = new Uint8Array(await g.save()); const t2 = lap(); await run('cell.set', { cell: 'D2', input: '5000' }); const t3 = lap(); const s = await val('A1', '요약'); const c = await run('edit.copy', { range: 'A1:F20001' }); const t4 = lap(); await run('data.sort', { range: n === 'big1.xlsx' ? 'A1:F20001' : 'A1:F150001', header: true, keys: [{ column: 'B', order: 'asc' }] }); const t5 = lap(); await keep(n); const t6 = lap(); console.log('  ' + n, '열기', t1, '첫 저장본', t2, '칸 고침', t3, '합계', s, '복사', t4, (c.text || '').split('\n').length + '줄', '정렬', t5, '저장', t6) }
  },
}
for (const [n, f] of Object.entries(J)) if (!only.length || only.includes(n)) { console.log('■ ' + n); try { await f() } catch (e) { console.log('  오류', err(e)) } }
await g.end()
