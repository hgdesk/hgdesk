import fs from 'node:fs'; import { boot, err } from './gc.mjs'
import { settleOp } from '../../../src/엑셀/ops.js'
const g = await boot(); const { run } = g
const go = async (src, out, f) => { const o = new Uint8Array(fs.readFileSync(`f/${src}.xlsx`)); await g.open(src + '.xlsx', o); const a = new Uint8Array(await g.save()); await f(); const b = new Uint8Array(await g.save()); let r; try { r = settleOp(null, { o, a, b }) } catch (e) { r = { kind: err(e) } } const { bytes, ...x } = r; fs.writeFileSync(`out/${out}.xlsx`, bytes || b); console.log(out, JSON.stringify(x).slice(0, 420)) }
await go('recalc', 'z_note', () => run('review.newNote', { cell: 'H20', text: '메모' }))
await go('recalc', 'z_row', () => run('home.insertRows', { rows: '3:3' }))
await go('recalc', 'z_sheet', () => run('home.insertSheet', { name: '새 시트' }))
await go('recalc', 'z_copy', async () => { await run('edit.copy', { range: 'B5' }); await run('selection.set', { range: 'E5' }); await run('edit.paste', { at: 'E5' }) })
await g.end()
