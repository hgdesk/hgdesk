// 화면 시험(차트 꾸미기): 먼저 npm run build. FAKE = 가짜 한글 폴더, EXCEL = tests/excel/make_gate.py 로 만든 폴더
// 저장된 파일은 tests/out/차트_앱이꾸밈.xlsx 에 꺼내 둔다. 진짜 엑셀로 견주기는 python tests/excel/chart_check.py
import fs from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { editable, finish, ok, onSure, page, shot } from './helper.mjs'

const btn = (name) => page.getByRole('button', { name, exact: true })
const ready = async () => { await page.waitForTimeout(200); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await page.waitForTimeout(300) }
const run = (id, q = {}) => page.frames().filter((f) => f.url().includes('/gridcraft/') && !f.url().includes('readonly')).at(-1).evaluate(([id, q]) => window.gridcraft.execute(id, q), [id, q])
const file = () => page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('엑셀')
  const b = new Uint8Array(await (await (await d.getFileHandle('04 실적 차트.xlsx')).getFile()).arrayBuffer())
  let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(s)
})
const charts = (b64) => { const z = unzipSync(new Uint8Array(Buffer.from(b64, 'base64'))); return Object.keys(z).filter((n) => /charts\/chart\d+\.xml$/.test(n)).sort().map((n) => strFromU8(z[n])) }

await onSure(() => true)
await page.getByRole('button', { name: '내 폴더 열기' }).click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await page.locator('.dirs .n', { hasText: '엑셀' }).first().click()
const rows = page.locator('.list .row:not(:has(.ing)):has(img.sheet) .open')
for (let i = 0; i < await rows.count(); i++) { await rows.nth(i).click(); if ((await page.locator('.ttl').getAttribute('title')).endsWith('04 실적 차트.xlsx')) break }
await ready(); await editable(); await ready()
const before = charts(await file())
const list = await run('arrange.selectionPane')
const ids = (Array.isArray(list) ? list : list.result).filter((x) => x.kind === 'chart').map((x) => x.id).sort((a, b) => a - b)
ok('차트 셋', ids.length === 3 && before.length === 3, JSON.stringify(ids))
await run('chart.set', { chart: ids[0], valueAxis: { min: 0, max: 200, step: 50, format: '#,##0"건"' }, gapWidth: 60, textSize: 11, background: '#FFF9E5', border: false })
await run('chart.formatSelection', { chart: ids[0], series: 1, point: 0, color: '#00A000' })
await run('chart.set', { chart: ids[1], labelCategory: true })
await page.waitForTimeout(600)
await shot('chart_edit')
await btn('저장').click()
await page.waitForTimeout(3000)
const b64 = await file()
const now = charts(b64)
ok('축 최솟값·최댓값·간격·표시 형식', /<c:max val="200"\/><c:min val="0"\/>/.test(now[0]) && /<c:majorUnit val="50"\/>/.test(now[0]) && /formatCode="#,##0&quot;건&quot;" sourceLinked="0"/.test(now[0]))
ok('막대 간격, 글자 크기, 배경', /<c:gapWidth val="60"\/>/.test(now[0]) && /sz="1100"/.test(now[0]) && /FFF9E5/.test(now[0]))
ok('막대 하나의 색(원래 있던 것도 남음)', (now[0].match(/<c:dPt>/g) || []).length === 2 && /00A000/.test(now[0]) && /FF0000/.test(now[0]))
ok('제목 크기와 색, 계열 하나만 있던 레이블이 그대로', /sz="1800"/.test(now[0]) && /003080/.test(now[0]) && (now[0].match(/<c:showVal val="1"\/>/g) || []).length === 1)
ok('원형: 백분율에 항목 이름을 더함', /<c:showCatName val="1"\/>/.test(now[1]) && /<c:showPercent val="1"\/>/.test(now[1]))
ok('안 고친 차트는 그대로', now[2] === before[2])
fs.writeFileSync('tests/out/차트_앱이꾸밈.xlsx', Buffer.from(b64, 'base64'))
await finish()
