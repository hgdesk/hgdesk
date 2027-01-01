// 메일 확장 프로그램 시험: 흉내 낸 메일 화면에서만. 진짜 메일에는 연결하지 않는다. 엣지로 돌린다(크롬은 시험용 불러오기를 막음)
// 하나만 볼 때: node tests/extension.mjs 로그인. 마지막 「진짜 앱」은 dist 를 쓰므로 먼저 npm run build
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { args, EDITOR, editor, TYPES } from './editor.mjs'

const EXT = path.resolve(process.env.EXT || 'extension') // EXT = 스토어에 올릴 압축을 푼 폴더로도 본다
const OUT = path.resolve('tests/out')
const APP = 'https://www.hgdesk.kr/'
fs.mkdirSync(OUT, { recursive: true })
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex')
let bad = 0
const ok = (name, v, more = '') => { if (!v) bad++; console.log((v ? '맞음  ' : '틀림  ') + name, v ? '' : more) }

// 맡길 파일: 이름과 크기. 내용은 자리마다 다른 값
const DOCS = [['한결 첨부 시험.hwpx', 7000], ['한결 첨부 시험.pdf', 9001]]
const bytesOf = (n, size) => Buffer.from(Uint8Array.from({ length: size }, (_, i) => (i * 7 + n * 13 + (i >> 8)) & 255))
const want = (docs) => JSON.stringify(docs.map(([name, size], n) => [name, hash(bytesOf(n, size))]))
// 한결데스크를 흉내 낸 화면. 앱(src/메일/hand.js)과 같은 말로 맡긴다
const DESK = `<!doctype html><meta charset="utf-8"><title>한결데스크</title><script>
  const talk = (m) => new Promise((ok) => {
    const id = crypto.randomUUID()
    addEventListener('message', (e) => { if (e.data?.from === 'hgdesk-mail-ext' && e.data.id === id) ok(e.data.ok) })
    postMessage({ from: 'hgdesk-mail', id, ...m }, location.origin)
  })
  const give = (site, docs) => talk({ type: 'open', site, subject: '한결데스크 시험 메일', files: docs.map(([name, size], n) => new File([Uint8Array.from({ length: size }, (_, i) => (i * 7 + n * 13 + (i >> 8)) & 255)], name)) })
</script>`

const TAKE = `<script>
  window.got = []; window.wrong = 0
  async function take(list) {
    for (const f of [...list]) {
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('')
      window.got.push([f.name, h])
      setTimeout(() => { const li = document.createElement('li'); li.textContent = f.name.length > 24 ? f.name.slice(0, 16) + '...' + f.name.slice(-5) : f.name; document.querySelector('#list').append(li) }, 400)
    }
  }
</script>`
const page = (body) => `<!doctype html><meta charset="utf-8"><title>흉내 낸 메일</title>${TAKE}<input type="text" placeholder="메일 검색" style="width:200px">${body}`
const write = (attach, value = '') => `<div class="write"><input type="text" id="subject_title" aria-label="제목" value="${value}" style="width:300px"><input type="file" id="img" accept="image/*" style="display:none" onchange="window.wrong++"><div class="file_area">${attach}</div><ul id="list"></ul><div contenteditable="true" style="width:400px;height:120px">내용</div></div>`
const MANY = '<label>내 PC<input type="file" id="f" multiple style="display:none" onchange="take(this.files)"></label>'
const ONE = '<label>파일 첨부<input type="file" id="f" style="display:none" onchange="take(this.files)"></label>'
const DROP = '<div class="attach_drop" style="width:300px;height:40px" ondragover="event.preventDefault()" ondrop="event.preventDefault();take(event.dataTransfer.files)">여기에 놓기</div>'
const later = (html) => `document.querySelector('#here').innerHTML = decodeURIComponent('${encodeURIComponent(html)}')`

const CASES = {
  '네이버, 제목을 채움': { site: 'naver', html: () => page(write(MANY)) },
  '첨부 칸이 늦게 생김': { site: 'naver', html: () => page(write('<span id="late"></span>') + `<script>setTimeout(() => { document.querySelector('#late').innerHTML = ${JSON.stringify(MANY)} }, 1800)</script>`) },
  '메일쓰기가 늦게 열려도 단추를 누르지 않음': { site: 'naver', html: () => page(`<button onclick="window.n=1">메일쓰기</button><div id="here"></div><script>setTimeout(() => { ${later(write(MANY))} }, 2500)</script>`), never: true },
  '로그인을 거쳐 돌아옴': { site: 'naver', login: true, html: () => page(write(MANY)) },
  '첨부 칸이 듣지 않으면 다른 방법으로': { site: 'naver', html: () => page(write('<label>내 PC<input type="file" multiple style="display:none"></label>' + DROP)), again: true },
  '[메일쓰기]를 대신 누르고, 한 개씩 받는 칸': { site: 'daum', html: () => page(`<button id="go" onclick="window.n=(window.n||0)+1;${later(write(ONE))}"><i></i> 메일 쓰기 </button><div id="here"></div>`), once: true },
  '메일쓰기가 안쪽 화면에 뜸': { site: 'daum', html: (u) => (u.pathname === '/in' ? page(write(MANY)) : page('<button id="go" onclick="document.body.insertAdjacentHTML(\'beforeend\', \'<iframe src=/in style=width:600px;height:400px></iframe>\')">메일쓰기</button>')), frame: true },
  '단추를 못 찾으면 사람이 누름': { site: 'daum', html: () => page(`<button>메일쓰기 설정</button><button id="go" onclick="${later(write(MANY))}">쓰기</button><div id="here"></div>`), press: true },
  '메일쓰기가 새 창으로 뜸': { site: 'daum', html: (u) => (u.pathname === '/win' ? page(write(MANY)) : page('<button id="go" onclick="window.open(\'/win\')">메일쓰기</button>')), win: true },
  '지메일, 끌어 놓기만 받는 화면': { site: 'gmail', html: (u) => page(write(DROP, u.searchParams.get('su') || '')) },
  '큰 파일과 줄여 보이는 긴 이름': { site: 'naver', html: () => page(write(MANY)), docs: [['2026년 하반기 직업재활시설 운영계획서 및 예산안 최종.hwp', 8_000_001], ['2026년 하반기 직업재활시설 운영계획서 및 예산안 붙임.xlsx', 3 * 1024 * 1024], ['빈 메모.md', 0]] },
}

// 엣지를 켠다. on(주소) = 가짜로 답할 글, true 면 그대로 보내고 null 이면 막는다
async function open(on, more = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgdesk-ext-'))
  const ctx = await chromium.launchPersistentContext(dir, { channel: 'msedge', headless: false, viewport: { width: 1280, height: 800 }, acceptDownloads: true, args: [...args, '--headless=new', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], ignoreDefaultArgs: ['--disable-extensions'], ...more })
  await ctx.route(/^https?:\/\//, (r) => {
    const a = on(new URL(r.request().url()))
    return a === null ? r.abort() : a === true ? r.continue() : typeof a === 'string' ? r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: a }) : r.fulfill(a)
  })
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 })
  const desk = await ctx.newPage()
  await desk.goto(APP)
  return { ctx, desk, end: async () => { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } }
}
const isMail = (u) => /^mail\.(naver\.com|daum\.net|google\.com)$/.test(u.host)
const next = async (ctx, run) => { const p = ctx.waitForEvent('page'); const r = await run(); return [await p, r] }
const board = (p) => p.locator('#hgdesk-mail')

async function run(name, c) {
  const errors = []
  let logged = false
  const docs = c.docs || DOCS
  const { ctx, desk, end } = await open((u) => {
    if (u.href === APP) return DESK
    if (u.host === 'nid.naver.com') { logged = true; return '<!doctype html><meta charset="utf-8"><title>로그인</title><script>setTimeout(() => { location.href = "https://mail.naver.com/v2/new" }, 700)</script>' }
    if (!isMail(u)) return null
    if (c.login && !logged) return '<!doctype html><script>location.replace("https://nid.naver.com/login")</script>' // 302 로 답하면 그다음 주소를 가로채지 못한다
    return c.html(u)
  })
  try {
    let [p, said] = await next(ctx, () => desk.evaluate(([site, docs]) => give(site, docs), [c.site, docs]))
    p.on('pageerror', (e) => errors.push(e.message))
    if (c.press) {
      await board(p).getByText('[메일쓰기]를 눌러 주세요').waitFor({ timeout: 15000 })
      await p.click('#go')
    }
    if (c.win) {
      const first = p
      p = ctx.pages().find((x) => x.url().endsWith('/win')) || await ctx.waitForEvent('page', { timeout: 20000 })
      await board(p).getByText('첨부했습니다').waitFor({ timeout: 25000 })
      await first.waitForTimeout(3000)
      ok(`${name}: 처음 창의 알림은 사라짐`, !await board(first).count())
    }
    if (c.again) {
      await board(p).getByText('첨부를 확인해 주세요').waitFor({ timeout: 30000 })
      await p.screenshot({ path: path.join(OUT, '확장_확인.png') })
      const downs = []
      p.on('download', (d) => downs.push(d.path().then((f) => [d.suggestedFilename(), hash(fs.readFileSync(f))])))
      await board(p).getByRole('button', { name: '파일 저장' }).click()
      await p.waitForTimeout(1500)
      ok(`${name}: [파일 저장]으로 받음`, JSON.stringify((await Promise.all(downs)).sort()) === want(docs), JSON.stringify(await Promise.all(downs)))
      await board(p).getByRole('button', { name: '다시 첨부' }).click()
    }
    if (!c.win) await board(p).getByText(`파일 ${docs.length}개를 첨부했습니다`).waitFor({ timeout: 30000 })
    if (c === Object.values(CASES)[0]) await p.screenshot({ path: path.join(OUT, '확장_첨부함.png') })
    await p.waitForTimeout(800)
    const where = c.frame ? p.frames().find((f) => f.url().endsWith('/in')) : p
    const got = await where.evaluate(() => window.got)
    ok(`${name}: 파일이 그대로, 한 번씩`, said === true && JSON.stringify(got) === want(docs), JSON.stringify(got))
    ok(`${name}: 그림 칸에는 안 넣음`, !await where.evaluate(() => window.wrong))
    ok(`${name}: 제목`, await where.locator('#subject_title').inputValue() === '한결데스크 시험 메일')
    if (c.once) ok(`${name}: 한 번만 누름`, await p.evaluate(() => window.n) === 1)
    if (c.never) ok(`${name}: 누르지 않음`, !await p.evaluate(() => window.n))
    if (!c.win) ok(`${name}: 알림은 저절로 사라짐`, await board(p).waitFor({ state: 'detached', timeout: 9000 }).then(() => true, () => false))
    await p.reload()
    await p.waitForTimeout(1500)
    ok(`${name}: 다시 열어도 또 첨부하지 않음`, !await board(p).count() && !await p.evaluate(() => window.n || window.got.length))
    ok(`${name}: 화면 오류 0`, !errors.length, errors.join(' / '))
  } catch (e) {
    ok(name, false, `${e.message.split('\n')[0]} ${ctx.pages().map((x) => x.url()).join(' ')}`)
  } finally {
    await end()
  }
}

// 끼어들지 않기, 메일 두 통, 한결데스크를 닫음, 도중에 그만둠
async function odd(name) {
  const { ctx, desk, end } = await open((u) => (u.href === APP ? DESK : isMail(u) ? page(`<div id="here"></div><script>setTimeout(() => { ${later(write(MANY))} }, ${u.host === 'mail.google.com' ? 3500 : 0})</script>`) : null))
  try {
    ok('앱이 확장 프로그램을 알아봄', await desk.evaluate(() => talk({ type: 'hi' })) === true)
    ok('모르는 곳은 열지 않음', await desk.evaluate(() => give('evil', [])) === false && ctx.pages().length === 2)
    const plain = await ctx.newPage()
    await plain.goto('https://mail.naver.com/v2/new')
    await plain.waitForTimeout(2000)
    ok('그냥 메일을 쓸 때는 끼어들지 않음', !await board(plain).count() && !await plain.evaluate(() => window.got.length))
    const [a] = await next(ctx, () => desk.evaluate(() => give('naver', [['가.pdf', 100]])))
    const [b] = await next(ctx, () => desk.evaluate(() => give('daum', [['나.pdf', 200]])))
    for (const p of [a, b]) await board(p).getByText('첨부했습니다').waitFor({ timeout: 20000 })
    const names = await Promise.all([a, b].map((p) => p.evaluate(() => window.got.map((g) => g[0]).join())))
    ok('메일 두 통을 함께 열어도 섞이지 않음', names.join('/') === '가.pdf/나.pdf', names.join('/'))
    const [d] = await next(ctx, () => desk.evaluate(() => give('gmail', [['다.pdf', 300]])))
    await board(d).getByRole('button', { name: '닫기' }).click()
    await d.waitForTimeout(4500)
    ok('[닫기]를 누르면 첨부하지 않음', !await board(d).count() && !await d.evaluate(() => window.got.length))
    const [c] = await next(ctx, () => desk.evaluate(() => give('gmail', [['라.pdf', 300]])))
    await board(c).waitFor()
    await desk.close()
    ok('한결데스크를 닫으면 까닭을 알림', await board(c).getByText('파일을 받지 못했습니다. 한결데스크에서 [메일첨부]를 다시 눌러 주세요').waitFor({ timeout: 15000 }).then(() => true, () => false) && !await c.evaluate(() => window.got.length))
  } catch (e) {
    ok(name, false, e.message.split('\n')[0])
  } finally {
    await end()
  }
}

// 한결데스크를 열어 둔 채 확장 프로그램을 새로 넣음. 크롬은 열려 있던 화면에는 넣어 주지 않는다(12/30 첨부 대신 내려받던 까닭)
async function fresh(name) {
  const { ctx, desk, end } = await open((u) => (u.href === APP ? DESK : isMail(u) ? page(write(MANY)) : null))
  const hi = () => desk.evaluate(() => Promise.race([talk({ type: 'hi' }), new Promise((r) => { setTimeout(r, 600, null) })]))
  try {
    for (const n of [1, 2]) {
      const born = ctx.waitForEvent('serviceworker', { timeout: 15000 })
      await ctx.serviceWorkers().at(-1).evaluate(() => { setTimeout(() => chrome.runtime.reload(), 50) })
      await born
      await desk.waitForTimeout(1500)
      ok(`${name} ${n}번: 화면을 새로고침하지 않아도 알아봄`, await hi() === true, String(await hi()))
    }
    const before = ctx.pages().length
    const [p, said] = await next(ctx, () => desk.evaluate(() => give('naver', [['가.pdf', 100]])))
    await board(p).getByText('파일 1개를 첨부했습니다').waitFor({ timeout: 20000 })
    ok(`${name}: 한 번만 첨부됨`, said === true && ctx.pages().length === before + 1 && await p.evaluate(() => window.got.length) === 1, `${said} ${ctx.pages().length - before}`)
  } catch (e) {
    ok(name, false, e.message.split('\n')[0])
  } finally {
    await end()
  }
}

// 진짜 앱(dist)에서 [메일첨부]를 눌러 첨부까지
async function real(name) {
  const { ctx, desk, end } = await open((u) => {
    if (isMail(u)) return page(write(MANY, u.searchParams.get('su') || ''))
    if (u.host === EDITOR) return editor(u) // 글을 읽는 엔진
    if (u.origin + '/' !== APP) return null
    if (process.env.LIVE) return true // 올린 앱으로 해 보기
    const f = path.join('dist', decodeURIComponent(u.pathname) === '/' ? 'index.html' : decodeURIComponent(u.pathname))
    return fs.existsSync(f) ? { status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) } : null
  })
  try {
    await desk.evaluate(async () => {
      const w = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서', { create: true })).getFileHandle('회의 메모.md', { create: true })).createWritable()
      await w.write('# 회의 메모\n\n내용')
      await w.close()
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('업무 문서')
    })
    const btn = (n) => desk.getByRole('button', { name: n, exact: true })
    await btn('내 폴더 열기').click()
    await desk.locator('.list .row .open').click()
    await btn('메일첨부').click()
    await desk.locator('.dlg').getByLabel('지메일').check()
    const [p] = await next(ctx, () => btn('메일 열기').click())
    await board(p).getByText('파일 1개를 첨부했습니다').waitFor({ timeout: 20000 })
    ok(`${name}: 첨부됨`, JSON.stringify(await p.evaluate(() => window.got)) === JSON.stringify([['회의 메모.md', hash('# 회의 메모\n\n내용')]]))
    ok(`${name}: 제목은 파일 이름`, await p.locator('#subject_title').inputValue() === '회의 메모')
    ok(`${name}: 앱의 창은 닫힘`, !await desk.locator('.dlg').count())
  } catch (e) {
    ok(name, false, `${e.message.split('\n')[0]} ${await desk.locator('body').innerText().catch(() => '')}`.slice(0, 400))
  } finally {
    await end()
  }
}

// 서로 상관없는 묶음이라 다섯씩 함께 돌린다
const PART = process.argv[2] || '' // 1·2·3 = 셋으로 나눈 몫, 글자 = 그 이름의 시험만
const list = [...Object.entries(CASES).map(([n, c]) => [n, () => run(n, c)]), ['끼어들지 않기와 그만두기', odd], ['열어 둔 화면', fresh], ['진짜 앱', real]].filter(([n], i) => (/^[123]$/.test(PART) ? i % 3 === PART - 1 : n.includes(PART)))
for (let i = 0; i < list.length; i += 5) await Promise.all(list.slice(i, i + 5).map(([n, f]) => f(n)))
console.log(bad ? `틀림 ${bad}` : '모두 맞음')
process.exit(bad ? 1 : 0)
