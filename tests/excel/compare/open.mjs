import fs from 'node:fs'; import { boot, err } from './gc.mjs'
import { readExcel } from '../../../src/읽기/excel.js'
const g = await boot()
for (const n of ['old8.xls', 'old5.xls', 'cp1252.xls', 'cfb.xls', 'xml2003.xls', 'web_utf8.xls', 'web_euckr.xls', 'tab_euckr.xls', 'renamed.xls', 'euckr.csv', 'locked.xlsx', 'charref.xlsx', 'empty.xlsx', 'nodim.xlsx', 'quote1.xlsx', 'hancell.xlsx', 'd1904.xlsx']) {
  const b = fs.readFileSync('f/' + n); let s, idx
  try { const r = await g.open(n, b); const v = await g.run('sheet.read', { formatted: true }); s = '열림 ' + JSON.stringify(v.values || v).slice(0, 330) + (r.warnings?.length ? '  알림 ' + JSON.stringify(r.warnings).slice(0, 200) : '') } catch (e) { s = '못 엶 ' + err(e) }
  try { const r = readExcel(new Uint8Array(b)); idx = JSON.stringify(r).slice(0, 110) } catch (e) { idx = '못 읽음 ' + err(e) }
  console.log(`${n}\n   화면: ${s}\n   찾기용 읽기: ${idx}`)
}
await g.end()
