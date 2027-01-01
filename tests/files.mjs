// 화면 시험(파일 고르기·복사·잘라내기·붙여넣기·이름 바꾸기): 덮어쓰거나 없어지는 파일이 없는지, 이력이 따라가는지를 본다
// 먼저 npm run build. FAKE = 가짜 문서 폴더, PART = 1(고르기·복사·옮기기) 2(이름·이력·차림표·삭제) 3(실패·끊김·밖에서 온 파일), SIZE
import { editable, finish, ok, onSure, page, shot, text } from './helper.mjs'

const PART = process.env.PART || process.argv[2] || '1'
const H = '한결데스크 이력/'
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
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
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
const without = (d, ...ks) => Object.fromEntries(Object.entries(d).filter(([k]) => !ks.includes(k)))
const added = (a, b) => Object.keys(b).filter((k) => !(k in a)).sort()
const docsOf = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('한결데스크')))
const toast = () => page.locator('.toast').innerText()
const said = async (t) => { await page.waitForFunction((t) => document.querySelector('.toast')?.innerText.includes(t), t, { timeout: 8000 }).catch(() => {}); return (await toast()).includes(t) }
const ready = async (p = page) => { await p.locator('.cover').waitFor({ state: 'detached', timeout: 30000 }); await p.waitForTimeout(400) }
const row = (name, p = page) => p.locator('.list .row', { has: p.locator('b', { hasText: new RegExp('^' + name.replace(/[.()]/g, '\\$&') + '$') }) })
const pick = async (name, p = page) => { await row(name, p).locator('.open').first().click(); await ready(p) }
const dir = (name, p = page) => p.locator('.dirs .n', { hasText: name }).first()
const names = () => page.locator('.list .row b').allInnerTexts()
const picked = () => page.locator('.list .row.pick b').allInnerTexts()
const title = () => page.locator('.ttl').getAttribute('title')
const item = (name) => page.locator('.menu button', { hasText: name })
const active = () => page.evaluate(() => { const a = document.activeElement; return a.closest('.list') ? '목록' : a.closest('.dirs') ? '폴더' : a.closest('.work') ? '문서' : a.tagName })
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const put = (at, body) => page.evaluate(async ([at, body]) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const p = at.split('/')
  for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n, { create: true })
  const w = await (await d.getFileHandle(p.at(-1), { create: true })).createWritable()
  await w.write(body)
  await w.close()
}, [at, body])
const seen = []
let yes = true
await onSure((m) => { seen.push(m); return yes })
const [A, B, C] = ['회의 1.hwpx', '회의 2.hwp', '회의 3.hwpx']
const at = (n) => '회의 휴가/' + n

await btn('내 폴더 열기').click()
await editable()
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
const spread = async () => { const b = btn('총무 하위 폴더'); if (await b.getAttribute('aria-expanded') !== 'true') await b.click() }
await spread()
await dir('회의 휴가').click()
await pick(A)
const d0 = await disk()
const N = (await names()).length

if (PART.includes('1')) {
  // 파일을 누르고 바로 Ctrl+C
  ok('파일을 누르면 자판이 목록에 남음', await active() === '목록', await active())
  await page.keyboard.press('Control+c')
  ok('복사 알림', await said(`「${A}」 복사했습니다`), await toast())
  await dir('총무').click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+v')
  ok('붙여넣기 알림', await said(`「${A}」 붙여넣었습니다`), await toast())
  let d = await disk()
  ok('다른 폴더에 똑같은 파일이 생기고 나머지는 그대로', added(d0, d).join() === '총무/' + A && d['총무/' + A] === d0[at(A)] && same(without(d, '총무/' + A), d0), added(d0, d).join())
  ok('목록에 바로 보이고 골라짐', await row(A).count() === 1 && (await picked()).join() === A, (await picked()).join())
  await page.keyboard.press('Control+v')
  ok('같은 이름이면 (2)', await said('같은 이름이 있어 「회의 1 (2).hwpx」로 붙여넣었습니다'), await toast())
  d = await disk()
  ok('있던 것은 그대로', d['총무/' + A] === d0[at(A)] && d['총무/회의 1 (2).hwpx'] === d0[at(A)] && added(d0, d).length === 2)
  await page.keyboard.down('Control')
  for (let i = 0; i < 6; i++) await page.keyboard.down('v')
  await page.keyboard.up('v')
  await page.keyboard.up('Control')
  await said('(3)')
  await page.waitForTimeout(600)
  ok('누르고 있어도 한 번만', added(d0, await disk()).length === 3, added(d0, await disk()).join())

  // 여러 개 고르기
  await dir('회의 휴가').click()
  await pick(A)
  const all = await names()
  await row(B).locator('.open').click({ modifiers: ['Control'] })
  ok('Ctrl 로 더하기: 연 파일과 함께', (await picked()).sort().join() === [A, B].sort().join() && (await title()).includes(A), (await picked()).join())
  ok('몇 개인지 보임', (await text('.many')).replace(/\s/g, '') === '2개선택취소', await text('.many'))
  await shot('fl1_고르기')
  await row(B).locator('.open').click({ modifiers: ['Control'] })
  ok('다시 누르면 빠짐', (await picked()).join() === A)
  await row(all[0]).locator('.open').click()
  await ready()
  await row(all[2]).locator('.open').click({ modifiers: ['Shift'] })
  ok('Shift 로 사이까지', (await picked()).join() === all.slice(0, 3).join(), (await picked()).join())
  await page.keyboard.press('Control+a')
  ok('Ctrl+A 는 모두', (await picked()).length === N, (await picked()).length + '')
  await page.keyboard.press('Escape')
  ok('Esc 로 풀기', (await picked()).length === 0)

  // 두 개 옮기기. 하나는 연 파일
  await pick(A)
  await row(C).locator('.open').click({ modifiers: ['Control'] })
  await page.keyboard.press('Control+x')
  ok('잘라내면 흐리게', await said('파일 2개를 잘라냈습니다') && await page.locator('.list .row.cut').count() === 2, await toast())
  ok('잘라내기만 하면 파일은 그대로', added(d0, await disk()).length === 3)
  await dir('2026년').click()
  await page.waitForTimeout(300)
  const d1 = await disk()
  await page.keyboard.press('Control+v')
  ok('옮겼다고 알림', await said('파일 2개를 옮겼습니다'), await toast())
  await ready()
  d = await disk()
  ok('두 파일만 자리가 바뀜', same(without(d, '총무/2026년/' + A, '총무/2026년/' + C), without(d1, at(A), at(C))) && d['총무/2026년/' + A] === d0[at(A)] && d['총무/2026년/' + C] === d0[at(C)], added(d1, d).join())
  ok('연 파일은 옮긴 자리에서 계속 열림', (await title()).includes('2026년') && (await title()).includes(A), await title())
  ok('자판은 폴더에 남음', await active() === '폴더', await active())
  await page.keyboard.press('Control+v')
  ok('한 번 더 붙여넣으면 아무 일 없음', await said('이미 옮겼습니다') && same(d, await disk()), await toast())
  await dir('회의 휴가').click()
  ok('원래 폴더에서는 빠짐', (await names()).length === N - 2, (await names()).length + '')

  // 같은 폴더에 옮기기, 폴더를 안 고르고 붙여넣기
  await dir('2026년').click()
  await pick(A)
  await page.keyboard.press('Control+x')
  await said('잘라냈습니다')
  await page.keyboard.press('Control+v')
  ok('같은 폴더로 옮기면 그대로', await said('이미 이 폴더에 있습니다') && same(d, await disk()), await toast())
  await dir('모든 폴더').click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+v')
  ok('폴더를 안 고르면 알림', await said('붙여넣을 폴더를 골라 주세요') && same(d, await disk()), await toast())

  // 다시 켜도 그대로
  await page.reload()
  await dir('총무').waitFor({ timeout: 20000 })
  await spread()
  await dir('2026년').click()
  ok('다시 켜도 옮긴 자리에 보임', await row(A).count() === 1 && await row(C).count() === 1)

  // 문서 안에서 Ctrl+C 는 문서의 것
  await pick(A)
  await type('')
  ok('문서를 누르면 자판이 문서로', await active() === '문서', await active())
}

if (PART.includes('2')) {
  // 이력이 있는 파일의 이름을 바꾼다
  await type('고침')
  await page.locator('.list .tag.ing').waitFor()
  await btn('저장').click()
  await said('저장')
  await page.waitForTimeout(800)
  let d = await disk()
  const hist = Object.keys(d).filter((k) => k.startsWith(H + at(A) + '/'))
  ok('이력 하나', hist.length === 1, hist.join())
  await row(A).locator('.open').click()
  await ready()
  await page.keyboard.press('F2')
  await page.locator('.dlg input').waitFor()
  ok('이름만 골라져 있음', await page.evaluate(() => { const i = document.querySelector('.dlg input'); return i.value.slice(i.selectionStart, i.selectionEnd) === i.value && document.activeElement === i }) && await page.locator('.dlg input').inputValue() === '회의 1' && (await text('.dlg .f')).trim() === '.hwpx', await text('.dlg .f'))
  const box = page.locator('.dlg input')
  await box.fill('')
  await btn('바꾸기').click()
  ok('빈 이름', await text('.dlg .tip') === '파일 이름을 입력해 주세요', await text('.dlg .tip'))
  await box.fill('가/나')
  ok('못 쓰는 글자', (await text('.dlg .tip')).includes('빼 주세요'))
  await box.fill('회의 3')
  await btn('바꾸기').click()
  await page.locator('.dlg .tip').waitFor()
  ok('있는 이름', await text('.dlg .tip') === '이미 있으니 다른 이름을 입력해 주세요', await text('.dlg .tip'))
  await shot('fl2_이름')
  ok('아직 그대로', same(d, await disk()))
  await box.fill(' 새 회의.hwpx ')
  ok('고치면 말풍선이 사라짐', await page.locator('.dlg .tip').count() === 0)
  await box.press('Enter')
  ok('바꿨다고 알림', await said('「새 회의.hwpx」 이름을 바꿨습니다'), await toast())
  await ready()
  const D = '새 회의.hwpx'
  let e = await disk()
  ok('그 파일만 이름이 바뀜', same(docsOf(without(e, at(D))), docsOf(without(d, at(A)))) && e[at(D)] === d[at(A)], added(d, e).join())
  const moved = hist[0].replace('회의 1.hwpx/', D + '/')
  ok('이력도 따라옴', e[moved] === d[hist[0]] && !Object.keys(e).some((k) => k.startsWith(H + at(A))), Object.keys(e).filter((k) => k.startsWith(H)).join())
  ok('연 채로 이름만 바뀜', (await title()).includes(D) && await row(D).locator('.open[aria-current]').count() === 1, await title())
  await btn('이력').click()
  await page.locator('.hist, .history').first().waitFor().catch(() => {})
  await page.waitForTimeout(500)
  ok('이력 칸에 보임', (await page.locator('.work').innerText()).includes('이력'), '')
  await btn('이력').click()

  // 차림표
  await row(B).locator('.open').click({ button: 'right' })
  await page.locator('.menu').waitFor()
  ok('파일의 차림표', (await page.locator('.menu button span:first-child').allInnerTexts()).join() === '복사,잘라내기,붙여넣기,이름 바꾸기,메일로 보내기,삭제', (await page.locator('.menu button span:first-child').allInnerTexts()).join())
  ok('열지는 않고 고르기만', (await title()).includes(D) && (await picked()).join() === B)
  await shot('fl3_차림표')
  await item('복사').click()
  ok('차림표로 복사', await said(`「${B}」 복사했습니다`), await toast())
  await dir('총무').click({ button: 'right' })
  ok('폴더의 차림표', (await page.locator('.menu').innerText()).replace(/\s+/g, ' ').trim() === '붙여넣기 ' + B, await page.locator('.menu').innerText())
  d = await disk()
  await item('붙여넣기').click()
  await said('붙여넣었습니다')
  e = await disk()
  ok('오른쪽 단추를 누른 폴더에', added(d, e).join() === '총무/' + B, added(d, e).join())
  ok('보던 폴더는 그대로', await text('.list h2') === '회의 휴가')
  await row(B).locator('.open').click({ button: 'right' })
  await page.locator('.menu').waitFor()
  await page.locator('.list h2').click({ force: true })
  await page.locator('.menu').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {})
  ok('바깥을 누르면 닫힘', await page.locator('.menu').count() === 0)
  await dir('2026년').click()
  await page.waitForTimeout(300)
  const vp = page.viewportSize()
  await page.setViewportSize({ ...vp, height: 1080 }) // 작은 화면은 파일로 꽉 차 빈 곳이 없다
  await page.locator('.list .scroll').click({ button: 'right', position: { x: 60, y: (await page.locator('.list .scroll').boundingBox()).height - 15 } })
  ok('빈 곳은 붙여넣기만', (await page.locator('.menu button').count()) === 1, await page.locator('.menu').innerText())
  await page.keyboard.press('Escape')
  await page.locator('.menu').waitFor({ state: 'detached' })
  await page.setViewportSize(vp)
  await dir('회의 휴가').click()

  // 고치던 파일은 옮기지도 이름을 바꾸지도 않는다
  await pick(D)
  await type('더')
  await page.locator('.list .tag.ing').waitFor()
  d = await disk()
  await row(D).last().locator('.open').click({ button: 'right' })
  await item('이름 바꾸기').click()
  ok('고치던 파일은 이름을 못 바꿈', await said('먼저 저장하거나 취소') && await page.locator('.dlg').count() === 0, await toast())
  await row(D).last().locator('.open').click({ button: 'right' })
  await item('잘라내기').click()
  await said('잘라냈습니다')
  await dir('2026년').click()
  await page.keyboard.press('Control+v')
  ok('고치던 파일은 못 옮김', await said('먼저 저장하거나 취소') && same(d, await disk()), await toast())
  await btn('취소').first().click()
  await page.locator('.list .tag.ing').waitFor({ state: 'detached' })
  await ready()

  // 여러 개 삭제: 연 파일이 들어 있음
  await dir('회의 휴가').click()
  await pick(D)
  const left = await names()
  await row(B).locator('.open').click({ modifiers: ['Control'] })
  ok('여러 개면 줄 끝 삭제 그림은 없음', await page.locator('.list .del').count() === 0)
  d = await disk()
  yes = false
  await page.keyboard.press('Delete')
  await page.waitForTimeout(500)
  ok('몇 개인지 묻기', seen.at(-1) === 'confirm:파일 2개를 삭제할까요? 휴지통에서 되살릴 수 있습니다' && same(d, await disk()), seen.at(-1))
  yes = true
  await page.keyboard.press('Delete')
  ok('삭제 알림', await said('파일 2개를 휴지통으로 옮겼습니다'), await toast())
  await ready()
  e = await disk()
  ok('두 파일만 휴지통으로', same(docsOf(e), docsOf(without(d, at(D), at(B)))) && Object.keys(e).filter((k) => k.startsWith('한결데스크 휴지통')).length === 2)
  ok('자판도 그 파일에', await active() === '목록', await active())
  ok('남은 파일이 열림', left.filter((n) => ![D, B].includes(n)).some((n) => page.url() && n) && !(await title()).includes(D), await title())
}

if (PART.includes('3')) {
  const real = () => page.evaluate(() => { FileSystemDirectoryHandle.prototype.removeEntry = window.__real; FileSystemFileHandle.prototype.createWritable = window.__write })
  await page.evaluate(() => { window.__real = FileSystemDirectoryHandle.prototype.removeEntry; window.__write = FileSystemFileHandle.prototype.createWritable })
  const cutTo = async (name, to) => {
    await dir('회의 휴가').click()
    await pick(name)
    await page.keyboard.press('Control+x')
    await said('잘라냈습니다')
    await dir(to).click()
    await page.waitForTimeout(200)
    await page.keyboard.press('Control+v')
  }

  // 원래 것을 못 지우면(다른 프로그램이 연 파일) 처음대로
  await page.evaluate(() => { let n = 0; FileSystemDirectoryHandle.prototype.removeEntry = function (name, o) { return name === '회의 1.hwpx' && !n++ ? Promise.reject(new DOMException('', 'NoModificationAllowedError')) : window.__real.call(this, name, o) } })
  await cutTo(A, '총무')
  ok('못 옮기면 알림', await said('프로그램을 닫고'), await toast())
  await page.waitForTimeout(300)
  ok('흔적 없이 처음대로', same(d0, await disk()), added(d0, await disk()).join())
  await real()
  await page.keyboard.press('Control+v')
  ok('다시 붙여넣으면 옮겨짐', await said('옮겼습니다') && (await disk())['총무/' + A] === d0[at(A)] && !(at(A) in await disk()), await toast())
  await ready()

  // 자리가 모자람
  let d = await disk()
  await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = async function (o) { const w = await window.__write.call(this, o); w.write = () => Promise.reject(new DOMException('', 'QuotaExceededError')); return w } })
  await cutTo(C, '총무')
  ok('자리가 모자라면 알림', await said('자리가 모자랍니다'), await toast())
  await page.waitForTimeout(300)
  ok('자리가 모자라도 처음대로', same(d, await disk()), added(d, await disk()).join())
  await real()

  // 옮기는 사이 다른 PC 가 같은 이름을 만들면 그 파일을 건드리지 않는다
  await page.evaluate(() => {
    let n = 0
    FileSystemFileHandle.prototype.createWritable = async function (o) {
      if (this.name === '회의 3.hwpx' && !n++) { const w = await window.__write.call(this, o); await w.write('남의 것'); await w.close() }
      return window.__write.call(this, o)
    }
  })
  await page.keyboard.press('Control+v')
  await said('닫고')
  await page.waitForTimeout(300)
  let e = await disk()
  ok('남의 파일도 우리 파일도 그대로', added(d, e).join() === '총무/' + C && e[at(C)] === d[at(C)] && e['총무/' + C] !== d[at(C)], added(d, e).join())
  await real()
  await page.keyboard.press('Control+v')
  ok('다시 하면 (2)로', await said('회의 3 (2).hwpx'), await toast())
  await ready()
  e = await disk()
  ok('둘 다 온전함', e['총무/회의 3 (2).hwpx'] === d[at(C)] && !(at(C) in e))

  // 베낀 뒤 지우기 직전에 꺼짐
  await dir('회의 휴가').click()
  d = await disk()
  await page.evaluate(() => { FileSystemDirectoryHandle.prototype.removeEntry = function (name, o) { return name === '회의 2.hwp' ? new Promise(() => { window.__stuck = true }) : window.__real.call(this, name, o) } })
  await cutTo(B, '총무')
  await page.waitForFunction(() => window.__stuck)
  await page.reload()
  await dir('회의 휴가').waitFor({ timeout: 20000 })
  e = await disk()
  ok('끊기면 양쪽에 온전히', e[at(B)] === d[at(B)] && e['총무/' + B] === d[at(B)])
  await page.evaluate(() => { window.__real = FileSystemDirectoryHandle.prototype.removeEntry; window.__write = FileSystemFileHandle.prototype.createWritable })
  await cutTo(B, '총무')
  await said('옮겼습니다')
  e = await disk()
  ok('다시 옮기면 하나로', !(at(B) in e) && e['총무/' + B] === d[at(B)] && !('총무/회의 2 (2).hwp' in e), added(d, e).join())

  // 잘라낸 뒤 파일이 바뀜
  await dir('총무').click()
  await pick(A)
  await page.keyboard.press('Control+x')
  await said('잘라냈습니다')
  await put('총무/' + A, '바뀐 내용')
  d = await disk()
  await dir('회의 휴가').click()
  await page.keyboard.press('Control+v')
  ok('잘라낸 뒤 바뀐 파일은 안 옮김', await said('잘라낸 뒤 파일이 바뀌었습니다') && same(d, await disk()), await toast())

  // 탐색기에서 복사한 파일
  const outer = (list) => page.evaluate((list) => {
    const t = new DataTransfer()
    list.forEach(([n, b]) => t.items.add(new File([b], n)))
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true }))
  }, list)
  await dir('회의 휴가').click()
  await outer([['메모.md', '# 가'], ['사진.jpg', 'x']])
  ok('밖에서 복사한 파일', await said('「메모.md」 붙여넣었습니다. 열 수 없는 형식 1개는 뺐습니다'), await toast())
  await row('메모.md').waitFor({ timeout: 15000 })
  e = await disk()
  ok('문서만 들어옴', added(d, e).join() === at('메모.md'), added(d, e).join())
  await outer([['사진.jpg', 'x']])
  ok('문서가 없으면 알림', await said('파일만 붙여넣을 수 있습니다') && same(e, await disk()), await toast())
}
await finish()
