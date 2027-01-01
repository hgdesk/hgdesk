import fs from 'node:fs'; import { boot, err } from './gc.mjs'
const F = JSON.parse(fs.readFileSync(new URL('formulas.json', import.meta.url))); const T = JSON.parse(fs.readFileSync(new URL('truth.json', import.meta.url)))
const g = await boot(); await g.open('blank.xlsx', fs.readFileSync('f/blank.xlsx'))
await g.run('sheet.rename', { name: '자료' }); await g.run('home.insertSheet', { name: '시트 2' }); await g.run('cell.set', { cell: 'A1', input: '42' }); await g.run('sheet.activate', { sheet: '자료' })
for (const [a, v] of Object.entries(F.cells)) await g.run('cell.set', { cell: a, input: String(v) })
let same = 0; const out = []
for (const [i, q] of F.formulas.entries()) {
  const a = 'Z' + (i + 1)
  // 답 시트에서 자료 시트를 보게 하지 않고 진짜 엑셀과 같게: 엑셀도 답 시트에서 A1 등을 읽었다
  let v; try { await g.run('cell.set', { cell: a, input: '=' + q }); const c = await g.get(a); v = [c.value, c.text ?? c.display ?? c.displayed, c] } catch (e) { v = ['막힘', err(e)] }
  const t = T.formulas[q]; const val = v[0]?.value ?? v[0]
  const eq = t[0] === '오류' ? JSON.stringify(val).includes('#') || String(v[1]).includes('#') : typeof t[0] === 'number' ? Math.abs(+val - t[0]) <= 1e-9 * Math.max(1, Math.abs(t[0])) : String(val) === String(t[0])
  if (eq) same++; else out.push(`${q}\n     엑셀 ${JSON.stringify(t)}  우리 ${JSON.stringify([val, v[1]])}`)
}
console.log('수식 같음', same, '/', F.formulas.length); console.log(out.join('\n'))
await g.run('home.insertSheet', { name: '치기' }); same = 0; const o2 = []
for (const [i, q] of F.typed.entries()) {
  const a = 'C' + (i + 1); let c; try { await g.run('cell.set', { cell: a, input: q }); c = await g.get(a) } catch (e) { c = { value: '막힘 ' + err(e) } }
  const t = T.typed[q]; const val = c.value?.value ?? c.value; const tx = c.text ?? c.display ?? c.displayed
  const eq = String(val) === String(t[0]) || (typeof t[0] === 'number' && Math.abs(+val - t[0]) < 1e-9)
  if (eq && tx === t[1]) same++; else o2.push(`${eq ? '모양만' : '값 다름'} ${q}   엑셀 ${JSON.stringify(t)}   우리 ${JSON.stringify([val, tx, c.style?.numFmt ?? c.numFmt])}`)
}
console.log('치기 같음', same, '/', F.typed.length); console.log(o2.join('\n')); await g.end()
