// 화면 시험(고쳐 저장·이력·이어 붙이기): 원래 파일을 바꾸는 일이라, 바꾸기 전 것이 남는지와 남의 것을 덮지 않는지를 본다
import { editable, finish, ok, onSure, page, piece, shot } from './helper.mjs'

const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
const ready = async () => { await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 }); await page.waitForTimeout(300) }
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
const H = '한결데스크 이력/'
const hist = (d, f) => Object.entries(d).filter(([k]) => k.startsWith(H + f + '/')).map(([, v]) => v)
const drafts = () => page.evaluate(() => new Promise((r) => {
  const q = indexedDB.open('hgdesk')
  q.onsuccess = () => { const g = q.result.transaction('drafts').objectStore('drafts').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map((d) => ({ edit: d.edit, dirty: d.dirty }))) } }
}))
const type = async (t) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(t)
}
const toast = () => page.locator('.toast').innerText()
const pick = async (folder, name, nth) => {
  await page.locator('.dirs .n', { hasText: folder }).first().click()
  if (nth !== undefined) {
    await piece(name, nth + 1)
  } else await page.locator('.list .row:not(:has(.ing)):not(:has(img.pages)) .open', { hasText: name }).first().click()
  await ready()
}
// 모아 둔 파일에 든 건수. 목록에는 안 보여 찾기로 센다
const held = async (file) => {
  const q = page.getByRole('searchbox')
  await q.fill(file)
  await page.waitForTimeout(500)
  const h = await page.locator('.list h2').innerText()
  await q.fill('')
  await page.waitForTimeout(300)
  return h.replace('찾은 문서 ', '')
}
const seen = []
let yes = true // 확인 창에 할 답
page.on('dialog', (d) => { seen.push(d.type() + ':' + d.message()); if (yes) d.accept(); else d.dismiss() })
await onSure((m) => { seen.push(m); return yes })
const setup = async () => {
  await page.locator('.app').waitFor({ timeout: 40000 })
  await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
  await ready()
}
await btn('내 폴더 열기').click()
await setup()
const PART = process.env.PART || process.argv[2] || '1235'

if (PART.includes('1')) {
  const F = '회의 휴가/회의 1.hwpx'
  const d0 = await disk()
  await pick('회의 휴가', '회의', undefined)
  const title = await page.locator('.ttl').getAttribute('title')
  const f = title.replace('업무 문서 / ', '').replace(/, \d+페이지$/, '').split(' / ').join('/')
  console.log('      고칠 파일', f, F === f ? '' : '')

  // 고치지 않고 나가면 아무것도 남지 않는다
  await editable()
  await ready()
  await shot('e_고치기')
  ok('고치기 전에는 [취소]가 없음', await btn('취소').count() === 0)
  await page.locator('.list .row .open').nth(3).click()
  await ready()
  await page.waitForTimeout(1500)
  ok('고치지 않고 나가면 남는 것 없음', (await drafts()).length === 0, JSON.stringify(await drafts()))
  ok('파일 그대로', JSON.stringify(await disk()) === JSON.stringify(d0))

  // 고쳐 저장
  await pick('회의 휴가', '회의', undefined)
  await editable()
  await ready()
  await type('첫고침')
  await btn('저장').click()
  await page.waitForTimeout(2000)
  const d1 = await disk()
  ok('파일이 바뀜', d1[f] !== d0[f], await toast())
  ok('바꾸기 전 것이 이력에', hist(d1, f).length === 1 && hist(d1, f)[0] === d0[f])
  ok('다른 파일은 그대로', Object.keys(d0).every((k) => k === f || d0[k] === d1[k]) && Object.keys(d1).length === Object.keys(d0).length + 1)
  await type('둘째고침')
  await btn('저장').click()
  await page.waitForTimeout(2000)
  const d2 = await disk()
  ok('두 번째 저장도 이력에', hist(d2, f).length === 2 && hist(d2, f).includes(d1[f]) && d2[f] !== d1[f])
  ok('이력 폴더는 목록에 없음', !(await page.locator('.dirs').innerText()).includes('이력'))

  // 이력 칸
  await btn('이력').click()
  await page.locator('.ver').nth(2).waitFor()
  await page.waitForTimeout(1200)
  const list = await page.locator('.ver').allInnerTexts()
  ok('이력 세 줄', list.length === 3 && list[0].startsWith('지금') && /둘째고침/.test(list[0]) && /첫고침/.test(list[1]) && /처음/.test(list[2]), JSON.stringify(list))
  await shot('e_이력')
  await page.locator('.ver').nth(2).click()
  await ready()
  await shot('e_이력_처음')
  await btn('이때로 되돌리기').click()
  await page.waitForTimeout(2500)
  const d3 = await disk()
  ok('되돌림', d3[f] === d0[f], await toast())
  ok('되돌리기 전 것도 이력에', hist(d3, f).includes(d2[f]))
  ok('되돌린 뒤 지금 문서', await btn('이때로 되돌리기').count() === 0 && await btn('저장').isEnabled())
  await page.waitForTimeout(800)
  ok('이력 네 줄', await page.locator('.ver').count() === 4, JSON.stringify(await page.locator('.ver').allInnerTexts()))
  await page.getByRole('button', { name: '이력 닫기' }).click()

  // 고치던 것은 껐다 켜도 남고, 버리면 원래 파일 그대로
  await editable()
  await ready()
  await type('쓰다만글')
  await page.waitForTimeout(2500)
  ok('목록에 「수정 중」', await page.locator('.list .tag', { hasText: '수정 중' }).count() === 1)
  await page.reload()
  await setup()
  // 맨 위 파일이면 앱을 켜자마자 고치던 내용으로 열린다
  await btn('취소').or(btn('이어 쓰기')).first().waitFor({ timeout: 40000 })
  if (await btn('이어 쓰기').count()) await btn('이어 쓰기').click()
  await editable()
  await ready()
  ok('이어 쓰기', await btn('취소').count() === 1 &&  (await page.locator('.ttl').getAttribute('title')).endsWith(f.split('/').pop()))
  await btn('취소').click()
  await page.waitForTimeout(1500)
  await ready()
  ok('버리면 파일 그대로', (await disk())[f] === d3[f] && (await drafts()).length === 0, seen.at(-1))
  ok('버린 뒤 그 문서를 보여 줌', (await page.locator('.ttl').getAttribute('title')).includes(f.split('/').pop()))

  // 고치는 사이 다른 프로그램이 바꾼 파일은 덮지 않는다
  await editable()
  await ready()
  await type('내글')
  await page.evaluate(async (f) => {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    const p = f.split('/')
    for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n)
    const w = await (await d.getFileHandle(p.at(-1))).createWritable()
    await w.write('남이 쓴 것')
    await w.close()
  }, f)
  const d4 = await disk()
  await btn('저장').click()
  await page.waitForTimeout(2000)
  const d5 = await disk()
  ok('남이 바꾼 것은 그대로', d5[f] === d4[f], await toast())
  ok('내 것은 (2)로', !!d5[f.replace(/\.(hwpx?)$/, ' (2).$1')])
}

if (PART.includes('2')) {
  const F = '총무/2026년/구입품의서 2025.hwp'
  const d0 = await disk()
  const count = () => held('구입품의서 2025.hwp')
  await btn('총무 하위 폴더').click()
  // 이력을 못 남기면 저장하지 않는다
  await pick('2026년', '구입품의서 2025.hwp', 4)
  const at = await page.locator('.ttl').getAttribute('title')
  await editable()
  await ready()
  const st = await page.frames().find((x) => x.url().includes('/studio/')).evaluate(() => document.querySelector('#status-bar')?.innerText.slice(0, 10))
  ok('모아 둔 파일은 그 건의 자리에서', st.startsWith('5 / 12'), at + ' | ' + st)
  await type('모음고침')
  await page.evaluate(() => {
    const real = FileSystemDirectoryHandle.prototype.getDirectoryHandle
    window.__fix = () => { FileSystemDirectoryHandle.prototype.getDirectoryHandle = real }
    FileSystemDirectoryHandle.prototype.getDirectoryHandle = function (n, o) { return o?.create ? Promise.reject(new DOMException('x', 'NoModificationAllowedError')) : real.call(this, n, o) }
  })
  await btn('저장').click()
  await page.waitForTimeout(2000)
  ok('이력을 못 남기면 파일을 안 바꿈', JSON.stringify(await disk()) === JSON.stringify(d0), await toast())
  await page.evaluate(() => window.__fix())
  await btn('저장').click()
  await page.waitForTimeout(2500)
  const d1 = await disk()
  ok('다시 누르면 저장', d1[F] !== d0[F] && hist(d1, F)[0] === d0[F], await toast())
  ok('건수 그대로', (await count()) === '12건', await count())
}
// 글을 누르기만 한다(커서만 옮김)
const press = async (y = 0.5) => {
  const b = await page.locator('.editor').boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * y)
  await page.waitForTimeout(300)
}
const start = async () => { await editable(); await ready() }
// 다른 프로그램이 파일을 바꾼 것처럼
const touch = (f, from) => page.evaluate(async ([f, from]) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  const at = async (f) => { let d = root; const p = f.split('/'); for (const n of p.slice(0, -1)) d = await d.getDirectoryHandle(n); return d.getFileHandle(p.at(-1)) }
  const b = await (await (await at(from)).getFile()).arrayBuffer()
  const w = await (await at(f)).createWritable()
  await w.write(b)
  await w.close()
}, [f, from])
const inFile = (f, t) => page.evaluate(() => 0).then(async () => {
  await page.getByRole('searchbox').fill(t)
  await page.waitForTimeout(500)
  const n = await page.locator('.list .row', { hasText: f }).count() || await page.locator('.list .row').count()
  await page.getByRole('searchbox').fill('')
  await page.waitForTimeout(300)
  return n
})

const open = async (name = '회의 2.hwp') => { // 목록에는 제목이 보여, 열어 보고 파일 이름으로 가린다
  await page.locator('.dirs .n', { hasText: '회의 휴가' }).first().click()
  const rows = page.locator('.list .scroll > ul > .row:not(:has(.ing)):not(:has(img.pages)) .open') // 한 건짜리 파일
  for (let i = 0; i < await rows.count(); i++) {
    await rows.nth(i).click()
    await ready()
    if ((await page.locator('.ttl').getAttribute('title')).endsWith(name)) return
  }
  throw new Error(name + ' 없음')
}
const away = async () => { await open('휴가 이나래 4.hwp'); await page.waitForTimeout(800) }

if (PART.includes('3')) {
  const F = '회의 휴가/회의 2.hwp'
  const d0 = await disk()

  // hwp 는 커서 자리도 적힌다. 누르기만 한 것은 고친 것이 아니다
  await open()
  await start()
  await press(0.4)
  await press(0.6)
  await away()
  ok('hwp: 누르기만 하고 나가면 남는 것 없음', (await drafts()).length === 0 && JSON.stringify(await disk()) === JSON.stringify(d0), JSON.stringify(await drafts()))

  // 저장하고 글을 누른 뒤 되돌리기
  await open()
  await start()
  await type('한번고침')
  await btn('저장').click()
  await page.waitForTimeout(2000)
  const d1 = await disk()
  ok('hwp: 저장', d1[F] !== d0[F] && hist(d1, F)[0] === d0[F], await toast())
  await press(0.4)
  await btn('이력').click()
  await page.locator('.ver').nth(1).click()
  await ready()
  await btn('이때로 되돌리기').click()
  await page.waitForTimeout(2500)
  ok('hwp: 저장하고 글을 눌렀어도 되돌려짐', (await disk())[F] === d0[F], await toast())
  await page.getByRole('button', { name: '이력 닫기' }).click()

  // [저장]을 누르고 곧바로 다른 문서로 옮긴다
  await start()
  await btn('저장').click()
  await away()
  await page.waitForTimeout(1500)
  await open()
  await start()
  await type('옮김')
  await btn('저장').click()
  await away()
  await page.waitForTimeout(1500)
  const d2 = await disk()
  ok('저장하고 바로 옮겨도 (2)가 안 생김', !Object.keys(d2).some((k) => /\(2\)/.test(k) && !k.startsWith(H)) && d2[F] !== d0[F], Object.keys(d2).filter((k) => !(k in d0)).join(' | '))

  // 고치던 것을 두고 간 사이 파일이 바뀌었으면 묻는다
  await open()
  await start()
  await type('두고감')
  await away()
  ok('고치던 것이 남음', (await drafts()).filter((d) => d.dirty).length === 1)
  await touch(F, '회의 휴가/회의 4.hwp')
  const d3 = await disk()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(2500)
  yes = false
  seen.length = 0
  await open()
  await page.waitForTimeout(1200)
  ok('바뀐 파일이면 묻고, 아니라고 하면 그대로 둠', /그 뒤에 파일이 바뀌었습니다/.test(seen[0]) && await btn('저장').count() === 0, seen[0])
  yes = true
  await open()
  await start()
  await btn('저장').click()
  await page.waitForTimeout(2500)
  const d4 = await disk()
  ok('이어 쓴 것은 (2)로, 바뀐 파일은 그대로', d4[F] === d3[F] && !!d4['회의 휴가/회의 2 (2).hwp'], await toast())

}

if (PART.includes('5')) {
  // 편집기에서 글을 꺼내지 못하면 다른 문서로 옮기지 않는다
  await away()
  await start()
  await page.evaluate(() => {
    const real = MessagePort.prototype.postMessage
    window.__fix = () => { MessagePort.prototype.postMessage = real }
    MessagePort.prototype.postMessage = function (m, t) { if (JSON.stringify(m).includes('exportHwp')) throw new Error('꺼내지 못함'); return real.call(this, m, t) }
  })
  await type('못꺼낸글')
  await page.waitForTimeout(2500)
  await page.locator('.list .row:not(:has(.ing)) .open').nth(0).click()
  await page.waitForTimeout(1500)
  ok('못 꺼내면 옮기지 않고 알림', /보관하지 못해/.test(await page.locator('.cover').innerText()))
  await page.evaluate(() => window.__fix())
  await page.locator('.list .row', { hasText: '수정 중' }).locator('.open').click()
  await ready()
  ok('돌아오면 [취소]가 있음', await btn('취소').count() === 1)
  const e0 = await disk()
  await btn('저장').click()
  await page.waitForTimeout(2500)
  const e1 = await disk()
  ok('못 꺼냈던 글이 저장됨', Object.keys(e1).length === Object.keys(e0).length + 1 && await inFile('휴가', '못꺼낸글') === 1, await toast())
}

await finish()
