// 화면 시험(새 폴더): 고른 폴더 안에 만들고, 같은 이름은 만들지 않으며, 있던 것은 그대로인지를 본다
// 먼저 npm run build. FAKE = 가짜 문서 폴더, SIZE = 화면 크기
import { editable, finish, ok, page, shot, text } from './helper.mjs'

// 폴더 안의 모든 것 { 자리: 파일이면 크기, 폴더면 '폴더' }
const disk = (name = '업무 문서') => page.evaluate(async (name) => {
  const out = {}
  const walk = async (d, at) => {
    for await (const h of d.values()) {
      out[at + h.name] = h.kind === 'file' ? (await h.getFile()).size + '@' + (await h.getFile()).lastModified : '폴더'
      if (h.kind === 'directory') await walk(h, at + h.name + '/')
    }
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(name), '')
  return out
}, name)
const added = (a, b) => Object.keys(b).filter((k) => !(k in a))
const same = (a, b) => Object.keys(a).every((k) => a[k] === b[k])
const btn = (name) => page.getByRole('button', { name, exact: true })
const dir = (name) => page.locator('.dirs .n', { hasText: name })
const box = page.locator('.dlg input')
const tip = async () => (await page.locator('.dlg .tip').count() ? page.locator('.dlg .tip').innerText() : '')
const make = async (name) => { await btn('새 폴더').click(); await box.fill(name); await btn('만들기').click() }
const closed = () => page.locator('.dlg').waitFor({ state: 'detached' })

await page.getByRole('button', { name: '내 폴더 열기' }).click()
await editable()
await page.waitForFunction(() => !document.querySelector('.reading'), null, { timeout: 40000 })
const d0 = await disk()

// 고른 폴더 안에
await dir('회의 휴가').click()
await btn('새 폴더').click()
ok('만들 자리가 보임', await text('.dlg p') === '업무 문서 / 회의 휴가', await text('.dlg p'))
const on = await box.evaluate((e) => (e === document.activeElement ? '' : document.activeElement.outerHTML.slice(0, 120)))
ok('바로 쓸 수 있음', !on, on)
await btn('만들기').click()
ok('빈 이름은 말풍선', await tip() === '폴더 이름을 입력해 주세요', await tip())
await shot('f1_말풍선')
await box.fill('가:나')
ok('못 쓰는 글자', (await tip()).includes('빼 주세요'), await tip())
await box.fill('CON')
ok('윈도우가 막는 이름', await tip() === '다른 이름을 입력해 주세요', await tip())
await box.fill('한결데스크 이력')
ok('이력 폴더 이름', await tip() === '다른 이름을 입력해 주세요', await tip())
await box.fill(' 2027년 회의 ')
ok('채우면 말풍선이 사라짐', await tip() === '')
ok('아직 아무것도 안 만듦', added(d0, await disk()).length === 0)
await shot('f2_새 폴더')
await box.press('Enter')
await closed()
const d1 = await disk()
ok('폴더 하나만 생김', added(d0, d1).join() === '회의 휴가/2027년 회의' && same(d0, d1), added(d0, d1).join())
ok('만든 폴더를 고름', (await text('.dirs .d.on')).replace(/\s+/g, ' ').trim() === '2027년 회의 0파일', await text('.dirs .d.on'))
ok('목록 이름도', await text('.list h2') === '2027년 회의' && await page.locator('.list .none').count() === 1)
await page.waitForTimeout(300)
await shot('f3_만든 뒤')

// 같은 이름은 만들지 않는다
await dir('회의 휴가').click()
await make('2027년 회의')
await page.locator('.dlg .tip').waitFor()
ok('같은 이름은 알려 줌', await tip() === '이미 있으니 다른 이름을 입력해 주세요', await tip())
await box.fill('2027년 회의록')
ok('고치면 사라짐', await tip() === '')
await btn('취소').click()
await closed()
ok('취소하면 안 만듦', added(d1, await disk()).length === 0)

// 두 번 눌러도 하나. 만든 폴더 안에 또
await dir('2027년 회의').click()
await btn('새 폴더').click()
await box.fill('1월')
await btn('만들기').evaluate((b) => { b.click(); b.click() })
await closed()
const d2 = await disk()
ok('두 번 눌러도 하나, 안에 또 만듦', added(d1, d2).join() === '회의 휴가/2027년 회의/1월', added(d1, d2).join())

// 새 문서를 그 폴더에 저장
await btn('새 문서').click()
await btn('한글 문서(hwpx)').click()
await editable()
await btn('저장').click()
await page.locator('.dlg input').first().waitFor()
ok('저장할 자리가 새 폴더', (await text('.dlg .at')).includes('업무 문서 / 회의 휴가 / 2027년 회의 / 1월'), await text('.dlg .at'))
await box.last().fill('첫 문서')
await page.locator('.dlg .primary').click()
await closed()
await page.waitForFunction(() => /1파일/.test(document.querySelector('.dirs .d.on')?.innerText), null, { timeout: 20000 }).catch(() => {})
const d3 = await disk()
ok('새 폴더에 저장됨', added(d2, d3).join() === '회의 휴가/2027년 회의/1월/첫 문서.hwpx' && same(d2, d3), added(d2, d3).join())
ok('폴더 숫자', /1파일/.test(await text('.dirs .d.on')), (await text('.dirs .d.on')).replace(/\s+/g, ' '))

// 찾는 중에 만들면 찾기를 지우고 보여 준다. 고른 폴더가 없으면 연결한 폴더에
await dir('모든 폴더').click()
await page.getByRole('searchbox').fill('휴가')
await page.waitForTimeout(400)
await make('빈 폴더')
await closed()
ok('연결한 폴더 바로 아래', '빈 폴더' in await disk())
ok('찾기를 지움', await page.getByRole('searchbox').inputValue() === '' && (await text('.dirs .d.on')).includes('빈 폴더'))

// 없어진 폴더 안에는 못 만든다
await make('사라질 폴더')
await closed()
await page.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')).removeEntry('빈 폴더', { recursive: true }))
const d4 = await disk()
await make('안 됨')
await page.waitForTimeout(300)
ok('없어진 폴더면 알림', (await text('.toast')).includes('폴더를 찾지 못했습니다'), await text('.toast'))
ok('아무것도 안 만듦', JSON.stringify(await disk()) === JSON.stringify(d4))
await btn('취소').click()

// 껐다 켜도 빈 폴더가 보인다. 폴더가 둘이면 만들 곳을 고른다
await dir('모든 폴더').click()
await make('다시 봄')
await closed()
await page.evaluate(async () => { await (await navigator.storage.getDirectory()).getDirectoryHandle('둘째', { create: true }); window.__pick = '둘째' })
await btn('+ 폴더 추가').click()
await dir('둘째').waitFor()
await dir('모든 폴더').click()
await btn('새 폴더').click()
await page.locator('.dlg select').selectOption({ label: '둘째' })
await shot('f4_만들 곳')
await box.fill('둘째 안')
await btn('만들기').click()
await closed()
ok('고른 연결 폴더에', Object.keys(await disk('둘째')).join() === '둘째 안', Object.keys(await disk('둘째')).join())
await page.reload()
await dir('다시 봄').waitFor({ timeout: 20000 })
ok('다시 켜도 빈 폴더가 보임', await dir('다시 봄').count() === 1 && await dir('둘째 안').count() === 1)
ok('없어진 폴더는 안 보임', await dir('빈 폴더').count() === 0)
await finish()
