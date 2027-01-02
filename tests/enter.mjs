// 입장 화면 시험: 책상이 흐르고, 폴더를 고르면 그 자리에서 읽은 뒤 가운데 책상의 모니터로 들어가 앱이 열린다. 다시 허락받기도 같은 화면이다. 먼저 npm run build. FAKE = 가짜 문서 폴더
process.env.ENTER = '1'
process.env.BARE = '1'
const { errors, finish, ok, other, page, shot } = await import('./helper.mjs')
const btn = (name, p = page) => p.getByRole('button', { name, exact: true })
// 책상마다 가운데 자리와 너비
const desks = (p = page) => p.evaluate(() => [...document.querySelectorAll('.enter .cam>svg')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width, r: r.right, b: r.bottom } }))

await btn('내 폴더 열기').waitFor()
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(300)
await shot('입장_0')
ok('제목', await page.getByRole('heading').allInnerTexts().then((t) => t.join() === '모든 파일을 브라우저 하나에서'))
ok('이름', (await page.locator('.enter header span').innerText()).trim() === '한결데스크')
ok('개인정보 처리방침', await page.getByRole('link', { name: '개인정보 처리방침' }).getAttribute('href') === '/privacy')
ok('단추 두 개', (await page.locator('.enter-go button').allInnerTexts()).join() === '내 폴더 열기,초대 번호 입력')
const a = await desks()
await page.waitForTimeout(1000)
const b = await desks()
const went = a.map((x, i) => b[i].x - x.x).filter((d) => Math.abs(d) < 300)
ok('왼쪽에서 오른쪽으로 천천히', went.length > 14 && went.every((d) => d > 5 && d < 60), Math.round(went[0]) + '픽셀/초')
const W = await page.evaluate(() => innerWidth)
const row = b.toSorted((x, y) => x.x - y.x)
ok('줄이 창을 가득 채움', row[0].x <= 0 && row.at(-1).r >= W && row.every((x, i) => !i || x.x - row[i - 1].r < 160), `${Math.round(row[0].x)}~${Math.round(row.at(-1).r)} 틈 ${row.slice(1).map((x, i) => Math.round(x.x - row[i].r)).join(' ')}`)
const box = async (q, p = page) => p.locator(q).boundingBox()
for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720], [1152, 648], [1366, 625], [2560, 1300], [390, 844]]) {
  await page.setViewportSize({ width: w, height: h })
  await page.waitForTimeout(250)
  const say = await box('.enter-say'), foot = await box('.enter-go'), d = await desks()
  const top = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.enter .cam>svg *')].map((e) => e.getBoundingClientRect().top)))
  ok(`${w}x${h} 글과 책상, 단추가 안 겹침`, say.y + say.height <= top && Math.max(...d.map((x) => x.b)) <= foot.y && foot.y + foot.height <= h && Math.max(...d.map((x) => x.r)) >= w, `글 ${Math.round(say.y + say.height)} 책상 ${Math.round(top)} 단추 ${Math.round(foot.y)}~${Math.round(foot.y + foot.height)}`)
  await page.screenshot({ path: `tests/out/입장_${w}.png` })
}
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(200)

// 폴더를 고르면 읽는 동안 책상이 이어 흐르고(뛰지 않고), 다 읽으면 모니터로 들어간다
const GO = async (name, p = page) => {
  await p.evaluate(() => {
    const d = window.__go = { foot: new Set(), jump: 0, gaps: [], seen: 0, early: 0 }
    let x0, l = 0
    const f = (n) => {
      const e = document.querySelector('.enter'), a = document.querySelector('.app')
      if (e) {
        const g = e.classList.contains('going'), x = e.querySelector('.cam>svg').getBoundingClientRect()
        d.foot.add(e.querySelector('.enter-go').innerText.replace(/\d+/g, '0').replace(/\n+/g, ' | '))
        if (!g) { if (x0) d.jump = Math.max(d.jump, Math.min(Math.abs(x.x - x0.x), 999), Math.abs(x.y - x0.y)); x0 = x }
        else { d.seen++; if (l) d.gaps.push(n - l); l = n; if (d.seen === 1 && getComputedStyle(a).opacity !== '0') d.early++ }
      } else if (a) return
      requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  })
  await btn(name, p).click()
}
const went2 = (p = page) => p.evaluate(() => ({ ...window.__go, foot: [...window.__go.foot], gaps: Math.round(Math.max(0, ...window.__go.gaps)) }))
const clean = (p = page) => p.evaluate(() => { const a = document.querySelector('.app'), r = a.getBoundingClientRect(); return !a.style.cssText && !a.inert && r.width === innerWidth && r.height === innerHeight })
await GO('내 폴더 열기')
await page.locator('.enter.going').waitFor()
await page.waitForTimeout(700)
await page.screenshot({ path: 'tests/out/입장_들어가는중.png' })
await page.waitForTimeout(200)
await page.screenshot({ path: 'tests/out/입장_들어가는중2.png' })
await page.locator('.enter').waitFor({ state: 'detached', timeout: 10000 })
const g = await went2()
ok('읽는 동안도 같은 화면', g.foot.some((t) => /파일 0개 (중|찾음)/.test(t)), g.foot.join(' / '))
ok('책상이 뛰지 않음', g.jump < 3, g.jump.toFixed(1))
ok('모니터로 들어가며 앱이 나타남', g.seen > 20 && !g.early, `그린 횟수 ${g.seen}, 가장 긴 틈 ${g.gaps}ms`)
ok('다 들어가면 앱만 남음', await page.locator('.home').isVisible() && await clean())
await shot('입장_1')
await page.reload()
await page.locator('.home').waitFor({ timeout: 40000 })
ok('다시 온 사람은 움직임 없이 바로 앱', await page.locator('.enter').count() === 0 && await clean())

// 브라우저가 폴더 허락을 잊었으면 같은 화면에서 다시 연다
await page.addInitScript(() => {
  let ok = false
  FileSystemHandle.prototype.queryPermission = async () => ok ? 'granted' : 'prompt'
  FileSystemHandle.prototype.requestPermission = async () => { ok = !window.__no; return ok ? 'granted' : 'denied' }
})
await page.reload()
await btn('내 폴더 다시 열기').waitFor()
ok('다시 열기에 폴더 이름', (await page.locator('.enter-go').innerText()).includes('업무 문서') && (await desks()).length > 20)
await page.screenshot({ path: 'tests/out/입장_다시열기.png' })
await page.evaluate(() => { window.__no = true })
await btn('내 폴더 다시 열기').click()
await page.locator('.toast', { hasText: '[내 폴더 다시 열기]를 누르고 허용을 골라 주세요' }).waitFor()
ok('허락하지 않으면 알림', await btn('내 폴더 다시 열기').isVisible())
await page.evaluate(() => { window.__no = false })
await GO('내 폴더 다시 열기')
await page.locator('.home').waitFor({ timeout: 20000 })
await page.locator('.enter').waitFor({ state: 'detached', timeout: 10000 })
ok('다시 열어도 모니터로 들어감', (await went2()).seen > 20 && await clean())

// 처음 온 다른 사람: 움직임 줄이기를 켜면 멈춰 있고 바로 들어간다. 자판으로도 된다
const p = await other({ reducedMotion: 'reduce' })
await btn('내 폴더 열기', p).waitFor()
const c = await desks(p)
await p.waitForTimeout(500)
ok('움직임 줄이기: 멈춤', JSON.stringify(c) === JSON.stringify(await desks(p)))
await btn('내 폴더 열기', p).focus()
await p.evaluate(() => { window.showDirectoryPicker = async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('빈 폴더', { create: true }); const w = await (await d.getFileHandle('글.md', { create: true })).createWritable(); await w.write('글'); await w.close(); return d } })
await p.keyboard.press('Enter')
await p.locator('.home').waitFor({ timeout: 10000 })
ok('움직임 줄이기: 바로 앱', await p.locator('.enter').count() === 0 && await clean(p))
// 크롬과 엣지가 아니면 단추 대신 알림
const q = await other({ serviceWorkers: 'block' })
await q.addInitScript(() => { delete window.showDirectoryPicker })
await q.reload()
await q.getByText('크롬이나 엣지로 열어 주세요').waitFor()
await q.waitForTimeout(200)
ok('다른 브라우저: 단추 대신 알림', await q.locator('.enter-go button').count() === 0 && (await desks(q)).length === 24, await q.locator('.enter').innerText())
await q.screenshot({ path: 'tests/out/입장_다른브라우저.png' })
ok('오류 없음', !errors.length, errors.join(' | '))
await finish()
