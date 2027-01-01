// 화면 시험(정부 서식): 폴더 칸의 묶음, 서식 열기, 안 쓰고 떠나기, 쓰고 저장, 찾기. 먼저 npm run build. FAKE = 가짜 한글 폴더
import fs from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { editable, errors, finish, ok, onSure, page, shot } from './helper.mjs'

const laws = JSON.parse(fs.readFileSync('public/forms/list.json'))
const ALL = laws.flatMap((l) => l.forms)
const btn = (name) => page.getByRole('button', { name, exact: true })
const dir = (name) => page.locator('.dirs .n', { hasText: name }).first()
const n = async (name) => (await page.locator('.dirs .d', { hasText: name }).first().innerText()).replace(/\s+/g, ' ')
const row = (name) => page.locator('.list .row .open').filter({ has: page.locator('b', { hasText: new RegExp('^' + name.replace(/[()]/g, '\\$&') + '$') }) })
const h1 = () => page.locator('.ttl b').innerText()
const at = () => page.locator('.ttl').getAttribute('title')
const ready = async () => { await page.waitForTimeout(150); await page.locator('.work .cover:visible').first().waitFor({ state: 'detached', timeout: 40000 }); await editable(); await page.waitForTimeout(400) }
const disk = () => page.evaluate(async () => {
  const out = {}
  const walk = async (d, p) => { for await (const c of d.values()) { if (c.kind === 'directory') await walk(c, p + c.name + '/'); else { const b = new Uint8Array(await (await c.getFile()).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); out[p + c.name] = btoa(s) } } }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서'), '')
  return out
})
const kept = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').count(); g.onsuccess = () => { q.result.close(); r(g.result) } }
}))
await onSure(() => true)
await btn('내 폴더 열기').click()
await page.locator('.app').waitFor({ timeout: 40000 })
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await ready()
const d0 = await disk()

ok('폴더 칸에 정부 서식', await n('정부 서식') === `정부 서식 ${ALL.length}파일`, await n('정부 서식'))
ok('내 폴더의 숫자에는 안 들어감', !(await n('모든 폴더')).includes(String(Object.keys(d0).length + ALL.length)) && await page.locator('.dirs .out').count() === 1)
await dir('정부 서식').click()
ok('서식 목록', await page.locator('.list .row').count() === ALL.length && await page.locator('.list h2').innerText() === '정부 서식' && await page.locator('.list .dots').count() === 0)
await btn('정부 서식 하위 폴더').click()
await shot('g1_목록')
await dir('우선구매 특별법').click()
ok('규칙별로 골라 봄', await page.locator('.list .row').count() === laws[1].forms.length)
await dir('재무·회계 규칙').click()

// 누르면 바로 쓸 수 있고, 안 쓰고 떠나면 남지 않는다
await row('과목전용조서').click()
await ready()
ok('서식이 열림', await h1() === '과목전용조서' && (await at()).endsWith('새 파일'), await at())
ok('고른 서식이 표시됨', (await page.locator('.list .row.on').innerText()).replace(/\s+/g, ' ') === '과목전용조서 제6호', await page.locator('.list .row.on').innerText())
await shot('g2_연서식')
await row('재산대장').click()
await ready()
await row('비품관리대장').click()
await row('비품관리대장').click()
await ready()
ok('빨리 두 번 눌러도 그 서식', await h1() === '비품관리대장')
ok('안 쓴 서식은 보관함에 안 남음', await kept() === 0)
ok('폴더에도 안 남음', JSON.stringify(await disk()) === JSON.stringify(d0))

// 쓰면 「작성 중」으로 남고, 새로고침해도 이어 쓴다
await row('과목전용조서').click()
await ready()
const b = await page.locator('.editor').boundingBox()
await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.32)
await page.keyboard.type('123456')
await page.locator('.list .row:has(.ing)').waitFor({ timeout: 15000 })
ok('쓰기 시작하면 작성 중', (await page.locator('.list .row:has(.ing)').innerText()).includes('과목전용조서'))
await page.waitForTimeout(1500)
await shot('g3_쓰는중')
await page.reload()
await page.locator('.app').waitFor({ timeout: 40000 })
await btn('이어 쓰기').click()
await ready()
ok('새로고침해도 이어 씀', await h1() === '과목전용조서' && await kept() === 1)

// 저장: 내 폴더에 새 파일
await btn('저장').click()
await page.locator('.dlg .f input').first().waitFor()
const name = await page.locator('.dlg .f input').first().inputValue()
await shot('g4_저장창')
await page.locator('.dlg .primary').click()
await page.locator('.dlg').waitFor({ state: 'detached' })
await page.waitForTimeout(2500)
const d1 = await disk()
const more = Object.keys(d1).filter((k) => !(k in d0))
const text = more.length === 1 ? strFromU8(unzipSync(Buffer.from(d1[more[0]], 'base64'))['Contents/section0.xml']) : ''
ok('새 파일 하나', more.length === 1 && more[0].endsWith(name + '.hwpx') && Object.keys(d0).every((k) => d0[k] === d1[k]), more.join())
ok('쓴 것과 서식이 함께', text.includes('123456') && text.replace(/<[^>]+>/g, '').includes('전용사유'))
fs.writeFileSync('tests/out/정부서식_앱이저장.hwpx', Buffer.from(d1[more[0]], 'base64'))

// 찾기는 내 문서와 나눠서
await dir('모든 폴더').click()
await page.getByRole('searchbox').fill('총계정원장')
await page.waitForTimeout(700)
const want = ALL.filter((f) => (f.name + f.text).replace(/\s/g, '').includes('총계정원장')).length
ok('찾은 서식 수는 폴더 칸에', await n('정부 서식') === `정부 서식 ${want}건` && want > 0, await n('정부 서식'))
await dir('정부 서식').click()
ok('누르면 찾은 서식만', await page.locator('.list .row').count() === want && await page.locator('.list h2').innerText() === `찾은 서식 ${want}건`, await page.locator('.list h2').innerText())
await shot('g5_찾기')
await page.getByRole('searchbox').fill('없는말없는말')
await page.waitForTimeout(700)
ok('없으면 없다고', await page.locator('.list .none').innerText() === '서식 없음')
await page.getByRole('searchbox').fill('')
// 새 폴더·새 문서는 정부 서식에 만들지 않는다
await btn('새 폴더').click()
ok('새 폴더는 내 폴더에', (await page.locator('.dlg').innerText()).includes('업무 문서'))
await page.keyboard.press('Escape')
// 인터넷이 끊겼을 때
await page.route('**/forms/*.hwpx', (x) => x.abort())
await row('미수금명세서').click()
await page.waitForTimeout(800)
ok('못 받으면 알림', (await page.locator('.toast').innerText()).includes('인터넷 연결을 확인'), await page.locator('.toast').innerText())
errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('ERR_FAILED'))) // 일부러 끊은 것
await finish()
