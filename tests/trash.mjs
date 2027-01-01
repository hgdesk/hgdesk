// 화면 시험(파일 삭제·휴지통): 파일을 없애는 일이라, 어디서 끊기거나 실패해도 파일이 적어도 한 곳에 온전히 있는지를 본다
// 먼저 npm run build. FAKE = 가짜 문서 폴더, PART = 1(삭제·되살리기·비우기) 2(실패·끊김·두 탭), SIZE
import { editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const PART = process.env.PART || process.argv[2] || '12'
const T = '한결데스크 휴지통/'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
// 폴더 속 모든 파일 { 자리: 지문 }
const disk = () => page.evaluate(async () => {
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
// 폴더 이름들
const dirs = (at = []) => page.evaluate(async (at) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  for (const n of at) d = await d.getDirectoryHandle(n)
  const out = []
  for await (const c of d.values()) if (c.kind === 'directory') out.push(c.name)
  return out
}, at)
const bin = (d) => Object.keys(d).filter((k) => k.startsWith(T))
const rest = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith(T)))
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.length) } }
}))
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
const without = (d, ...ks) => Object.fromEntries(Object.entries(d).filter(([k]) => !ks.includes(k)))
const type = async (t, p = page) => {
  const b = await p.locator('.editor').boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await p.keyboard.press('Control+End')
  await p.keyboard.type(t)
}
const toast = () => page.locator('.toast').innerText()
const said = async (t) => { await page.waitForFunction((t) => document.querySelector('.toast')?.innerText.includes(t), t, { timeout: 8000 }).catch(() => {}); return (await toast()).includes(t) }
const ready = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 30000 }); await p.waitForTimeout(300) }
const row = (name, p = page) => p.locator('.list .row', { has: p.locator('b', { hasText: new RegExp('^' + name.replace(/[.()]/g, '\\$&') + '$') }) })
const pick = async (name, p = page) => { await row(name, p).locator('.open').first().click(); await ready(p) }
const count = () => page.locator('.dirs .n', { hasText: '휴지통' }).innerText()
const openBin = async () => { await page.locator('.dirs .n', { hasText: '휴지통' }).click(); await page.locator('.dlg').waitFor() }
const shut = async () => { await page.locator('.dlg').getByRole('button', { name: '닫기', exact: true }).click(); await page.locator('.dlg').waitFor({ state: 'detached' }) }
const seen = []
let yes = true
await onSure((m) => { seen.push(m); return yes })

await btn('내 폴더 열기').click()
await editable()
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
await pick('회의 1.hwpx')
const [A, B, C] = ['회의 1.hwpx', '회의 2.hwp', '회의 3.hwpx']
const at = (n) => '회의 휴가/' + n

if (PART.includes('1')) {
  const d0 = await disk()
  ok('삭제 그림은 고른 줄에만', await page.locator('.list .del').count() === 1 && await row(A).locator('.del').count() === 1)
  ok('휴지통은 비었음', /0파일/.test(await count()))
  await shot('b1_줄 끝')

  yes = false
  await btn(A + ' 삭제').click()
  await page.waitForTimeout(400)
  ok('묻는 말', seen.at(-1) === `confirm:「${A}」 파일을 삭제할까요? 휴지통에서 되살릴 수 있습니다`, seen.at(-1))
  ok('취소하면 그대로', same(d0, await disk()) && await row(A).count() === 1)

  // 삭제
  yes = true
  const names = await page.locator('.list .row b').allInnerTexts()
  const next = names[names.indexOf(A) + 1] || names[names.indexOf(A) - 1]
  await btn(A + ' 삭제').dblclick()
  ok('알림', await said('휴지통으로 옮겼습니다'), await toast())
  await ready()
  const d1 = await disk()
  ok('휴지통에 그대로 있고 나머지는 그대로', same(rest(d1), without(d0, at(A))) && bin(d1).length === 1 && d1[bin(d1)[0]] === d0[at(A)], bin(d1).join())
  ok('자리에 지운 시각과 있던 폴더', /^한결데스크 휴지통\/\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\/회의 휴가\/회의 1\.hwpx$/.test(bin(d1)[0]))
  ok('목록에서 빠지고 다음 파일이 열림', await row(A).count() === 0 && (await page.locator('.ttl').getAttribute('title')).includes(next), `${next} / ${await page.locator('.ttl').getAttribute('title')}`)
  ok('휴지통 1파일', /1파일/.test(await count()), (await count()).replace(/\s+/g, ' '))
  ok('보관함에 남은 것 없음', await drafts() === 0)

  // 되살리기
  await openBin()
  await shot('b2_휴지통')
  ok('있던 자리와 날짜', (await text('.bin-list li')).replace(/\s+/g, ' ') === `${A} 업무 문서 / 회의 휴가 오늘 되살리기`, (await text('.bin-list li')).replace(/\s+/g, ' '))
  await btn(A + ' 되살리기').dblclick()
  ok('되살렸다고 알림', await said('되살렸습니다'), await toast())
  await page.locator('.dlg p', { hasText: '비어 있음' }).waitFor()
  ok('처음과 똑같음(휴지통 폴더도 치움)', same(d0, await disk()) && !(await dirs()).includes('한결데스크 휴지통'))
  await shut()
  await row(A).waitFor({ timeout: 20000 })
  ok('목록에 다시 보임', await row(A).count() === 1 && /0파일/.test(await count()))

  // 같은 이름이 생긴 뒤 되살리면 (2)
  await pick(A)
  await btn(A + ' 삭제').click()
  await said('휴지통으로')
  await ready()
  await page.evaluate(async () => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')
    const w = await (await d.getFileHandle('회의 1.hwpx', { create: true })).createWritable()
    await w.write(await (await (await d.getFileHandle('회의 3.hwpx')).getFile()).arrayBuffer())
    await w.close()
  })
  await openBin()
  await btn(A + ' 되살리기').click()
  ok('같은 이름이면 알림', await said('같은 이름이 있어 「회의 1 (2).hwpx」로'), await toast())
  const d2 = await disk()
  ok('있던 것은 두고 (2)로', d2[at(A)] === d0[at(C)] && d2[at('회의 1 (2).hwpx')] === d0[at(A)] && bin(d2).length === 0)
  await shut()

  // 있던 폴더가 없어져도 되살아난다. 둘 이상, 껐다 켜기
  await pick(B)
  await btn(B + ' 삭제').click()
  await said(B)
  await ready()
  await pick(C)
  await btn(C + ' 삭제').click()
  await said(C)
  await ready()
  await page.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).removeEntry('회의 휴가', { recursive: true }))
  await page.reload()
  await page.waitForFunction(() => /2파일/.test([...document.querySelectorAll('.dirs .n')].at(-1)?.innerText), null, { timeout: 20000 }).catch(() => {})
  ok('다시 켜도 2파일', /2파일/.test(await count()), (await count()).replace(/\s+/g, ' '))
  ok('휴지통 폴더는 폴더 목록에 안 보임', await page.locator('.dirs .n', { hasText: '한결데스크' }).count() === 0)
  await openBin()
  ok('나중에 지운 것부터', (await page.locator('.bin-list b').allInnerTexts()).join() === [C, B].join(), (await page.locator('.bin-list b').allInnerTexts()).join())
  await btn(B + ' 되살리기').click()
  await said('되살렸습니다')
  ok('폴더까지 되살림', (await disk())[at(B)] === d0[at(B)])

  // 비우기: 보여 준 것만 지운다
  await page.evaluate(async (T) => {
    const b = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle(T)
    const w = await (await b.getFileHandle('내 메모.txt', { create: true })).createWritable()
    await w.write('사용자가 둔 것')
    await w.close()
  }, T.slice(0, -1))
  const d3 = await disk()
  yes = false
  await btn('휴지통 비우기').click()
  await page.waitForTimeout(300)
  ok('비우기 전에 묻기', seen.at(-1) === 'confirm:휴지통을 비울까요? 파일 1개가 완전히 지워지고 되살릴 수 없습니다', seen.at(-1))
  ok('취소하면 그대로', same(d3, await disk()))
  yes = true
  await btn('휴지통 비우기').click()
  ok('비웠다고 알림', await said('휴지통을 비웠습니다'), await toast())
  const d4 = await disk()
  ok('지운 파일만 없어짐', same(rest(d3), rest(d4)) && bin(d4).join() === T + '내 메모.txt', bin(d4).join())
  ok('비우기 단추가 없어짐', await btn('휴지통 비우기').count() === 0)
  await shut()
}

if (PART.includes('2')) {
  // 고치던 파일은 지우지 않는다
  const d0 = await disk()
  await editable()
  await type('고치는중')
  await page.locator('.list .tag.ing').waitFor()
  ok('고치던 줄에는 삭제 그림이 없음', await page.locator('.list .del').count() === 0)
  await btn('취소').click()
  await page.locator('.list .tag.ing').waitFor({ state: 'detached' })
  await ready()
  await editable()

  // 다른 탭에서 고치던 파일
  const two = await page.context().newPage()
  await two.goto(page.url())
  await two.locator('.dirs .n', { hasText: '회의 휴가' }).click()
  await pick(B, two)
  await type('다른탭', two)
  await two.locator('.list .tag.ing').waitFor()
  await two.waitForTimeout(2500)
  await page.bringToFront()
  const asked = seen.length
  await row(B).locator('.open').first().click()
  await page.locator('.cover', { hasText: '다른 탭에서 쓰고 있는' }).waitFor()
  for (const x of await page.locator('.list .del').all()) await x.click()
  ok('다른 탭에서 고치던 파일은 안 지움', seen.length === asked && same(d0, await disk()))
  await two.close({ runBeforeUnload: false })
  await pick(A)
  await editable()

  // 지우기가 막힘(다른 프로그램이 연 파일)
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.removeEntry
    window.__real = real
    FileSystemDirectoryHandle.prototype.removeEntry = function (n, o) { return n === '회의 1.hwpx' && !window.__passed ? Promise.reject(new DOMException('', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await btn(A + ' 삭제').click()
  ok('못 지우면 알림', await said('프로그램을 닫고'), await toast())
  const d1 = await disk()
  ok('파일은 그대로, 베낀 것은 알 수 있는 자리에만', same(rest(d1), d0) && bin(d1).every((k) => d1[k] === d0[at(A)]), bin(d1).join())
  await page.evaluate(() => { window.__passed = true })
  await page.evaluate(async (T) => (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).removeEntry(T, { recursive: true }).catch(() => {}), T.slice(0, -1))

  // 원래 것만 막히고 베낀 것은 치울 수 있을 때: 흔적이 없다
  await page.evaluate(() => {
    let n = 0
    FileSystemDirectoryHandle.prototype.removeEntry = function (name, o) { return name === '회의 1.hwpx' && !n++ ? Promise.reject(new DOMException('', 'NoModificationAllowedError')) : window.__real.call(this, name, o) }
  })
  await ready()
  await btn(A + ' 삭제').click()
  await said('프로그램을 닫고')
  await page.waitForTimeout(300)
  ok('흔적 없이 처음대로', same(d0, await disk()) && !(await dirs()).includes('한결데스크 휴지통'))

  // 지워졌는데 오류가 난 것처럼 보일 때(네트워크 드라이브): 베낀 것을 치우면 안 된다
  await page.evaluate(() => {
    let n = 0
    FileSystemDirectoryHandle.prototype.removeEntry = async function (name, o) { await window.__real.call(this, name, o); if (name === '회의 1.hwpx' && !n++) throw new DOMException('', 'UnknownError') }
  })
  await btn(A + ' 삭제').click()
  ok('지워졌으면 된 것으로', await said('휴지통으로 옮겼습니다'), await toast())
  const d2 = await disk()
  ok('휴지통에 온전히 있음', bin(d2).length === 1 && d2[bin(d2)[0]] === d0[at(A)] && same(rest(d2), without(d0, at(A))))
  await page.evaluate(() => { FileSystemDirectoryHandle.prototype.removeEntry = window.__real })
  await openBin()
  await btn(A + ' 되살리기').click()
  await said('되살렸습니다')
  await shut()
  ok('되살리면 처음대로', same(d0, await disk()))

  // 베끼다 자리가 모자람
  await row(A).waitFor()
  await pick(A)
  await editable()
  await page.evaluate(() => {
    window.__write = FileSystemFileHandle.prototype.createWritable
    FileSystemFileHandle.prototype.createWritable = async function (o) { const w = await window.__write.call(this, o); w.write = () => Promise.reject(new DOMException('', 'QuotaExceededError')); return w }
  })
  await btn(A + ' 삭제').click()
  ok('자리가 모자라면 알림', await said('자리가 모자랍니다'), await toast())
  await page.waitForTimeout(300)
  ok('자리가 모자라도 처음대로', same(d0, await disk()) && !(await dirs()).includes('한결데스크 휴지통'))
  await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.__write })

  // 베낀 뒤 지우기 직전에 꺼짐: 양쪽에 있고, 되살리면 하나가 된다
  await page.evaluate(() => { FileSystemDirectoryHandle.prototype.removeEntry = function (name, o) { return name === '회의 1.hwpx' ? new Promise(() => { window.__stuck = true }) : window.__real.call(this, name, o) } })
  await ready()
  await btn(A + ' 삭제').click()
  await page.waitForFunction(() => window.__stuck)
  await page.reload()
  await page.waitForFunction(() => /1파일/.test([...document.querySelectorAll('.dirs .n')].at(-1)?.innerText), null, { timeout: 20000 }).catch(() => {})
  const d3 = await disk()
  ok('끊기면 양쪽에 온전히 있음', same(rest(d3), d0) && bin(d3).length === 1 && d3[bin(d3)[0]] === d0[at(A)])
  await openBin()
  await btn(A + ' 되살리기').click()
  await said('되살렸습니다')
  ok('되살려도 (2)가 안 생김', same(d0, await disk()), (await toast()))
  await shut()

  // 탐색기에서 먼저 지운 파일
  await page.locator('.dirs .n', { hasText: '회의 휴가' }).click()
  await pick(C)
  await editable()
  await page.evaluate(async (n) => (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('회의 휴가')).removeEntry(n), C)
  await btn(C + ' 삭제').click()
  ok('없는 파일이면 알림', await said('파일을 찾지 못해'), await toast())
  await row(C).waitFor({ state: 'detached', timeout: 20000 })
  ok('목록에서 빠지고 휴지통은 안 만듦', !(await dirs()).includes('한결데스크 휴지통'))
}
await finish()
