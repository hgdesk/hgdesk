// 화면 시험([새 문서], [페이지 골라 새 파일로], 탐색기 같은 파일 목록). 먼저 npm run build. EXCEL = 가짜 엑셀 폴더
import { sheetsOf } from '../src/읽기/excel.js'
import { editable, finish, more, ok, onSure, page, piece, shot } from './helper.mjs'

const btn = (name) => page.getByRole('button', { name, exact: true })
const ready = async () => { await editable(); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await page.waitForTimeout(400) }
const files = () => page.evaluate(async () => {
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
const added = (a, b) => Object.keys(b).filter((k) => !(k in a))
const same = (a, b) => Object.keys(a).every((k) => a[k] === b[k])
const kept = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').count(); g.onsuccess = () => { q.result.close(); r(g.result) } }
}))
const studio = () => page.frames().find((f) => f.url().includes('/studio/'))
const status = () => studio().evaluate(() => document.querySelector('#status-bar').innerText.match(/\d+ \/ \d+/)[0])
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.4)
  await page.keyboard.type(t)
}
const where = () => page.locator('.ttl').getAttribute('title')
const dir = (name) => page.locator('.dirs .n', { hasText: name }).first().click()
const make = async (kind) => { await btn('새 문서').click(); await btn(kind).click(); await ready() }
const save = async (name) => {
  await btn('저장').click()
  if (name) await page.locator('.dlg .f input').fill(name)
  await page.locator('.dlg .primary').click()
  await page.locator('.dlg').waitFor({ state: 'detached' })
  await page.waitForTimeout(2500)
}
const find = async (w) => {
  await page.getByRole('searchbox').fill(w)
  await page.waitForTimeout(700)
  const l = await page.locator('.list .row:not(:has(.ing))').allInnerTexts()
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(300)
  return l
}
const asked = []
let yes = true
page.on('dialog', (d) => { asked.push(d.message()); if (yes) d.accept(); else d.dismiss() })
await onSure((m) => { asked.push(m); return yes })

await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const f0 = await files()

// 목록은 이름과 수정한 날짜만
const rows = await page.locator('.list .row').evaluateAll((l) => l.map((e) => ({ name: e.querySelector('b').textContent, when: e.querySelector('time')?.textContent, all: e.textContent, h: e.offsetHeight, wide: e.querySelector('b').offsetWidth, tip: e.querySelector('button').title })))
ok('파일마다 이름과 수정한 날짜 한 줄', rows.length + 'x' === (await page.locator('.dirs .c').first().innerText()).replace('파일', 'x') && rows.every((r) => /\.(hwpx?|xls[xm]?)$/.test(r.name) && /^\d{4}-\d\d-\d\d (오전|오후) \d{1,2}:\d\d$/.test(r.when) && r.all === r.name + r.when && r.h < 46), `${rows.length}줄 높이 ${rows[0].h} 이름 칸 ${Math.min(...rows.map((r) => r.wide))} ${rows[0].when}`)
ok('줄에 올리면 이름과 때가 다 보임', rows.every((r) => r.tip === `${r.name}\n수정한 날짜: ${r.when}`))
await shot('n1_목록')

// 새 문서 창
await btn('새 문서').click()
await page.waitForTimeout(300)
await shot('n2_새문서창')
ok('한글, 엑셀, 워드를 고름', (await page.locator('.kinds').innerText()).split('\n').filter(Boolean).join() === '한글 문서(hwpx),엑셀 문서(xlsx),워드 문서(docx)')
await page.evaluate(() => window.dispatchEvent(new Event('blur')))
ok('편집기가 초점을 가져가도 창이 남음', await page.locator('.dlg').count() === 1)
await page.keyboard.press('Escape')
ok('Esc 로 닫힘', await page.locator('.dlg').count() === 0)
await btn('새 문서').click()
await page.mouse.click(5, 5)
ok('바깥을 누르면 닫힘', await page.locator('.dlg').count() === 0)

// 아무것도 쓰지 않으면 남지 않는다
await dir('회의 휴가')
await make('한글 문서(hwpx)')
ok('빈 한글 문서가 열림', await status() === '1 / 1' && (await where()).endsWith('회의 휴가 / 새 파일') && await page.locator('.list .ing').count() === 1, await where())
await shot('n3_빈한글')
ok('새 문서는 바로 쓸 수 있음', await page.evaluate(() => document.activeElement.tagName) === 'IFRAME')
await page.waitForTimeout(1500)
ok('쓰기 전에는 보관하지 않음', await kept() === 0)
await page.locator('.list .row:not(:has(.ing)) .open').first().click()
await ready()
ok('그대로 떠나면 사라짐', await page.locator('.list .ing').count() === 0 && await kept() === 0)
await make('엑셀 문서(xlsx)')
await page.waitForTimeout(1500)
await shot('n4_빈엑셀')
ok('빈 엑셀도 그대로면 보관하지 않음', await kept() === 0 && await page.locator('.list .ing').count() === 1)
await btn('취소').click()
await page.waitForTimeout(800)
ok('쓰지 않았으면 [취소]가 묻지 않음', asked.length === 0 && await page.locator('.list .ing').count() === 0, asked.join())

// 쓰자마자 [취소]하면 묻는다
await make('한글 문서(hwpx)')
await type('바로 취소할 글')
yes = false
await btn('취소').click()
await page.waitForTimeout(1200)
ok('쓴 것이 있으면 묻고, 아니라고 하면 그대로', asked.length === 1 && (await where()).endsWith('새 파일') && await kept() === 1, asked.join())
yes = true
await btn('취소').click()
await page.waitForTimeout(1000)
ok('버리면 없어짐', await kept() === 0 && await page.locator('.list .ing').count() === 0)

// 써서 저장
await make('한글 문서(hwpx)')
await type('새로 쓴 안내문')
await save('새 안내')
let f1 = await files()
ok('고른 폴더에 저장', added(f0, f1).join() === '회의 휴가/새 안내.hwpx' && same(f0, f1), added(f0, f1).join())
ok('찾기에 나옴', (await find('새로 쓴 안내문')).length === 1)
ok('목록 맨 위에', (await page.locator('.list .row b').first().innerText()) === '새 안내.hwpx')

// 저장 창에서 다른 폴더를 고르기
await make('한글 문서(hwpx)')
await type('다른 폴더에 둘 글')
await btn('저장').click()
await page.evaluate(() => { window.__old = window.showDirectoryPicker; window.showDirectoryPicker = async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('총무') })
await btn('폴더 고르기').click()
await page.waitForTimeout(500)
ok('고른 폴더가 보임', (await page.locator('.dlg p').innerText()).startsWith('업무 문서 / 총무'), await page.locator('.dlg p').innerText())
await shot('n5_저장창')
await page.locator('.dlg .f input').fill('옮긴 안내')
await page.locator('.dlg .primary').click()
await page.waitForTimeout(3000)
const f2 = await files()
ok('고른 폴더에 저장됨', added(f1, f2).join() === '총무/옮긴 안내.hwpx' && same(f1, f2), added(f1, f2).join())

// 커서가 있는 페이지만 떼기. 고치던 것까지 가져가고 원래 문서는 고치던 채로 남는다
await dir('모든 폴더')
await piece('구입품의서 2025.hwp', 5)
await ready()
await page.keyboard.press('Control+End') // 편집기 밖이면 아무 일도 없다
const box = await page.locator('.editor').boundingBox()
await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.5)
await page.keyboard.press('Control+End')
await page.keyboard.type('끝페이지글')
await page.waitForTimeout(300)
const at = await status()
await more('페이지 골라 새 파일로')
await page.locator('.dlg .cards li').nth(11).waitFor()
await page.waitForTimeout(1500)
ok('페이지마다 그림이 나옴', await page.locator('.dlg .cards li').count() === 12 && await page.locator('.dlg .cards img').evaluateAll((l) => l.length > 3 && l.every((i) => i.naturalWidth > 100)), `${await page.locator('.dlg .cards img').count()}장`)
await page.locator('.dlg .primary').click()
ok('고르지 않으면 단추 곁에서 알림', await page.locator('.dlg .tip').innerText() === '페이지를 골라 주세요')
await page.locator('.dlg').getByRole('button', { name: '3페이지', exact: true }).click()
await page.locator('.dlg').getByRole('button', { name: '12페이지', exact: true }).click()
ok('고르면 알림이 사라짐', await page.locator('.dlg .tip').count() === 0 && (await page.locator('.dlg .cnt').innerText()) === '12페이지 중 2장 고름')
await shot('n6_페이지고르기')
const t = Date.now()
await page.locator('.dlg .primary').click()
await page.locator('.toast', { hasText: '새 파일로 열었습니다' }).waitFor()
await ready()
console.log(`      떼는 데 ${Date.now() - t - 400}ms`)
await shot('n7_페이지떼기')
ok('고른 두 페이지만 새 파일로', at === '12 / 12' && / \/ 2$/.test(await status()) && (await where()).endsWith('새 파일'), `${at} ${await status()}`)
ok('고치던 원래 문서도 남아 있음', await page.locator('.list .row', { hasText: '수정 중' }).count() === 1 && await page.locator('.list .row', { hasText: '작성 중' }).count() === 1 && await kept() === 2)
await save('뗀 페이지')
const f3 = await files()
ok('뗀 것만 새 파일로, 원래 파일은 그대로', added(f2, f3).length === 1 && added(f2, f3)[0].endsWith('/뗀 페이지.hwpx') && same(f2, f3), added(f2, f3).join())
ok('그 페이지의 글이 들었음', (await find('끝페이지글')).length === 1)

// 엑셀
await make('엑셀 문서(xlsx)')
const grid = () => page.frames().filter((f) => f.url().includes('/gridcraft/') && !f.url().includes('readonly')).at(-1)
await grid().evaluate(() => { window.gridcraft.execute('selection.set', { range: 'B2' }); document.querySelector('canvas').focus() })
await page.keyboard.type('새엑셀글', { delay: 40 })
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
await save('새 대장')
const f4 = await files()
const name = added(f3, f4).join()
const raw = await page.evaluate(async (p) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  for (const n of p.split('/').slice(0, -1)) d = await d.getDirectoryHandle(n)
  return [...new Uint8Array(await (await (await d.getFileHandle(p.split('/').at(-1))).getFile()).arrayBuffer())]
}, name)
ok('빈 엑셀에 써서 저장', name.endsWith('새 대장.xlsx') && sheetsOf(new Uint8Array(raw)).flatMap((s) => s.rows.flat().map((c) => c.t)).join() === '새엑셀글' && same(f3, f4), name)
await finish()
