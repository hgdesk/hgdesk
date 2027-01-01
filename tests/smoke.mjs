// 화면 시험(보기): 가짜 문서 폴더를 연결해 눌러 본다. 먼저 npm run build. 환경 변수 FAKE = 가짜 문서 폴더, SIZE = 1920x1080
import { finish, ok, onSure, page, piece, shot, text } from './helper.mjs'

await page.getByRole('button', { name: '내 폴더 열기' }).waitFor()
await shot('0_시작')
let t = Date.now()
await page.getByRole('button', { name: '내 폴더 열기' }).click()
await page.locator('.app').waitFor({ timeout: 40000 })
const tOpen = Date.now() - t
await page.locator('.reading').waitFor({ state: 'detached', timeout: 40000 })
console.log(`      화면 열림 ${tOpen}ms, 다 읽음 ${Date.now() - t}ms`)
await page.waitForTimeout(300)

const total = parseInt(await page.locator('.dirs .n .c').first().innerText(), 10)
ok('파일 수', total >= 30, total + '개')
await page.locator('.cover').waitFor({ state: 'detached', timeout: 40000 })
ok('첫 문서가 열림', await page.locator('.editor iframe').count() === 1, `${Date.now() - t}ms`)
await page.waitForTimeout(700)
await shot('1_처음')

const frame = page.frames().find((f) => f.url().includes('/studio/'))
ok('첫 문서부터 편집기 메뉴가 보임', await frame.evaluate(() => [...document.querySelectorAll('#menu-bar')].some((e) => e.offsetHeight > 0)))

// 폴더
await page.getByRole('button', { name: '총무 하위 폴더' }).click()
await page.locator('.dirs .n', { hasText: '2026년' }).click()
ok('폴더 고르기', (await text('.list h2')) === '2026년')
const sum = page.locator('.list .row', { hasText: '구입품의서 2025.hwp' })
ok('모아 둔 파일도 한 줄', await sum.count() === 1 && !/12건/.test(await sum.innerText()) && await page.locator('.list details').count() === 0, (await sum.innerText()).replace(/\n/g, ' | '))
const files = parseInt(await page.locator('.dirs .d', { hasText: '2026년' }).locator('.c').innerText(), 10)
ok('폴더 옆 숫자는 파일 수', files === await page.locator('.list .row').count(), files + '')
await shot('2_폴더')
await sum.locator('.open').click()
await page.waitForTimeout(300)
await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 })
await page.waitForTimeout(700)
ok('누르면 맨 뒤 건의 자리로', /12페이지/.test(await page.locator('.ttl').getAttribute('title')) && (await frame.evaluate(() => document.querySelector('#status-bar')?.innerText || '')).startsWith('12 / 12'), await page.locator('.ttl').getAttribute('title'))
ok('연 파일에 표시', await page.locator('.list .row.on').count() === 1 && await sum.evaluate((e) => e.classList.contains('on')))
t = Date.now()
await piece('구입품의서 2025.hwp', 7)
await page.locator('.cover').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 })
console.log(`      문서 바꿔 열기 ${Date.now() - t}ms`)
await page.waitForTimeout(700)
ok('찾은 건의 자리로', /7페이지/.test(await page.locator('.ttl').getAttribute('title')), await page.locator('.ttl').getAttribute('title'))
await shot('3_모아둔파일')
ok('파일에 든 자리와 쪽이 맞음', (await frame.evaluate(() => document.querySelector('#status-bar')?.innerText || '')).startsWith('7 / 12'))
ok('편집기 쪽', true, await frame.evaluate(() => document.querySelector('#sb-page, .sb-page')?.textContent || document.querySelector('#status-bar')?.innerText.slice(0, 60)))

// 빨리 여러 번 누르기: 마지막 것이 열려야 한다
await page.locator('.dirs .n', { hasText: '모든 폴더' }).click()
const all = page.locator('.list .row .open')
for (const n of [1, 3, 5, 2]) await all.nth(n).click()
await page.locator('.cover').waitFor({ state: 'detached', timeout: 30000 })
const nm = (await page.locator('.ttl').getAttribute('title')).split(' / ').pop().replace(/, \d+페이지$/, '')
await page.waitForTimeout(500)
const inside = await frame.evaluate(() => document.title + ' ' + (document.querySelector('#sb-message')?.textContent || ''))
ok('마지막에 누른 문서가 열림', inside.includes(nm) , `${nm} | ${inside}`)

// 찾기
const q = page.getByRole('searchbox')
await q.fill('다라 전산')
await page.waitForTimeout(400)
ok('글 속 찾기', /찾은 문서 \d+건/.test(await text('.list h2')) && await page.locator('.list mark').count() > 0, await text('.list h2'))
await shot('4_찾기')
const seek = async (w) => { await q.fill(w); await page.waitForTimeout(400); return `${await text('.list h2')} 표시 ${await page.locator('.list mark').count()}` }
const [half, full] = [await seek('2026'), await seek('２０２６')]
ok('전각으로 쳐도 같은 결과', half === full && !half.includes(' 0건') && !half.endsWith(' 0'), `${half} | ${full}`)
await q.fill('없는말없는말')
await page.waitForTimeout(300)
ok('못 찾음', (await text('.list')).includes('문서 없음'))
await q.fill('')

// 화살표로 목록 넘기기
const next = page.getByRole('button', { name: '다음 목록' })
const names = []
for (let i = 0; i < 4; i++) {
  await next.click()
  await page.waitForTimeout(200)
  names.push(`${await text('.list h2')} ${await page.locator('.list details').count()}`)
  await shot('5_목록' + i)
  if (i === 0) ok('작년 이맘때는 펼쳐 있음', await page.locator('.list details:not([open])').count() === 0 && await page.locator('.list .row').count() > 0)
}
ok('넘기는 목록 네 가지', names.every((n) => !n.endsWith(' 0')) && names[0].startsWith('작년 이맘때') && names[3].startsWith('자주 쓴 것'), names.join(', '))
await next.click()
ok('한 바퀴 돌면 문서', (await text('.list h2')) === '최근 쓴 것')
await page.getByRole('button', { name: '양식별' }).click()
const form = page.locator('.list details:not([open])').first()
const say = await form.locator('summary').innerText()
await form.locator('summary').click()
await page.waitForTimeout(200)
const opened = page.locator('.list details', { hasText: say.split('\n')[0] }).first()
ok('묶음을 누르면 그 자리에서 펼침', await opened.locator('.row').count() === +say.match(/(\d+)건/)[1], say.replace(/\n/g, ' '))
await shot('5_양식펼침')
await opened.locator('.row .open').first().click()
await page.locator('.cover').waitFor({ state: 'detached', timeout: 20000 })
ok('문서를 열어도 그 목록에 머묾', (await text('.list h2')) === '양식별' && await page.locator('.list .row.on').count() === 1)
await page.locator('.dirs .n', { hasText: '2026년' }).click()
ok('폴더를 누르면 그 폴더의 파일', (await text('.list h2')) === '2026년')
await page.locator('.dirs .n', { hasText: '모든 폴더' }).click()

// 못 읽은 파일
const badBox = page.getByRole('button', { name: /^못 읽은 파일/ })
if (await badBox.count()) {
  await badBox.click()
  ok('못 읽은 파일', await page.locator('.folds li').count() > 0, (await text('.folds')).replace(/\n/g, ' '))
  await shot('6_못읽은파일')
  await page.keyboard.press('Escape')
  ok('못 읽은 파일 창 닫힘', await page.locator('.folds').count() === 0)
}

// 넘침
ok('화면 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight))
// 열면 바로 고칠 수 있고, [취소]하면 파일 그대로
let yes = true
page.on('dialog', (d) => (yes ? d.accept() : d.dismiss()))
await onSure(() => yes)
const wb = await page.locator('.work').boundingBox()
await page.mouse.click(wb.x + wb.width / 2, wb.y + wb.height / 2)
await page.keyboard.type('가')
await page.waitForTimeout(2500)
ok('바로 고쳐짐', await page.locator('.list .tag', { hasText: '수정 중' }).count() === 1)
await page.getByRole('button', { name: '취소', exact: true }).click()
await page.waitForTimeout(1500)
ok('취소하면 고치던 것이 없어짐', await page.locator('.list .tag', { hasText: '수정 중' }).count() === 0 && await page.getByRole('button', { name: '취소', exact: true }).count() === 0)

// 이미 든 폴더, 바뀐 파일·지운 파일, 새로고침
await page.getByRole('button', { name: '+ 폴더 추가' }).click()
await page.waitForTimeout(300)
ok('같은 폴더 막기', (await text('.toast')).includes('이미'))
await page.evaluate(async () => {
  const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
  await d.removeEntry('회의 휴가', { recursive: true })
})
t = Date.now()
await page.reload()
await page.locator('.app').waitFor({ timeout: 20000 })
const again = Date.now() - t
await page.waitForTimeout(1500)
const left = parseInt(await page.locator('.dirs .n .c').first().innerText(), 10)
ok('새로고침 뒤 기억함', again < 3000, again + 'ms')
ok('지운 파일이 빠짐', left < total && left > 20, `${total} → ${left}`)

// 빼기: 파일은 그대로
const out = page.getByRole('button', { name: '업무 문서 빼기' })
ok('빼기 그림은 연결한 폴더에만', await page.locator('.d .out').count() === 1)
yes = false
await out.click()
await page.waitForTimeout(400)
ok('취소하면 그대로', await out.count() === 1)
yes = true
await out.click()
await page.getByRole('button', { name: '내 폴더 열기' }).waitFor({ timeout: 5000 })
ok('빼면 첫 화면', true)
ok('빼도 파일은 그대로', await page.evaluate(async () => {
  const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).getDirectoryHandle('총무')
  let n = 0
  for await (const c of d.values()) if (c.kind === 'file') n++
  return n
}) > 3)

await finish()
