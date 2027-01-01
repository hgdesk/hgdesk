// 메일쓰기가 열리면 한결데스크가 맡긴 파일을 첨부하고, 화면에서 확인한다. 보내기는 누르지 않는다
(() => {
  const later = (ms) => new Promise((r) => { setTimeout(r, ms) })
  const ask = (type, more) => chrome.runtime.sendMessage({ type, ...more }).catch(() => null)
  const words = (el) => ['id', 'name', 'class', 'title', 'placeholder', 'aria-label', 'data-testid'].map((k) => el.getAttribute(k) || '').join(' ')
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden' }

  // 이 화면과, 안에 든 같은 사이트의 화면들
  function pages(doc = document, out = []) {
    out.push(doc)
    for (const f of doc.querySelectorAll('iframe, frame')) {
      let inner = null
      try { inner = f.contentDocument } catch { /* 다른 사이트 */ }
      if (inner?.body && !out.includes(inner)) pages(inner, out)
    }
    return out
  }
  const all = (sel) => pages().flatMap((d) => [...d.querySelectorAll(sel)])

  // 제목 칸이 보이면 메일쓰기가 열린 것이다
  const line = () => all('input:not([type]), input[type="text"], textarea').find((el) => /subject|제목/i.test(words(el)) && !/search|검색/i.test(words(el)) && shown(el))
  // 메일쓰기를 여는 단추. 글자가 딱 맞는 것만
  const opener = () => all('button, a, [role="button"]').find((el) => /^(메일|편지)쓰기$/.test((el.textContent || '').replace(/\s+/g, '')) && shown(el))
  // 이 파일들을 받는 첨부 칸
  function slot(files) {
    const fits = (el) => {
      const a = (el.accept || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
      return !a.length || a.some((s) => s === '*' || s === '*/*') || files.every((f) => a.some((s) => f.name.toLowerCase().endsWith(s)))
    }
    const score = (el) => (el.multiple ? 4 : 0) + (/attach|첨부|filedata|upload|내 ?pc/i.test(words(el) + words(el.parentElement || el)) ? 2 : 0) + (shown(el.parentElement || el) ? 1 : 0)
    return all('input[type="file"]').filter((el) => !el.disabled && fits(el)).sort((a, b) => score(b) - score(a))[0]
  }
  const pack = (files) => { const t = new DataTransfer(); for (const f of files) t.items.add(f); return t }
  function put(el, files) {
    for (const group of el.multiple ? [files] : files.map((f) => [f])) {
      el.files = pack(group).files
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
    }
  }
  // 끌어다 놓은 것처럼 알린다. 받겠다고 한 자리에만 놓는다
  function drop(files) {
    const near = all('[class*="attach" i], [class*="drop" i], [id*="attach" i], [class*="upload" i], [contenteditable="true"], [role="dialog"]')
    for (const el of [...near, ...pages().filter((d) => d.designMode === 'on').map((d) => d.body)].filter(shown)) {
      const what = { bubbles: true, cancelable: true, composed: true, dataTransfer: pack(files) }
      el.dispatchEvent(new DragEvent('dragenter', what))
      const over = new DragEvent('dragover', what)
      el.dispatchEvent(over)
      if (over.defaultPrevented) { el.dispatchEvent(new DragEvent('drop', what)); return true }
      el.dispatchEvent(new DragEvent('dragleave', what))
    }
    return false
  }

  // 화면에 보이는 파일 이름을 센다. 긴 이름은 메일이 줄여 보이므로 앞부분만 본다
  const head = (name) => { const bare = name.replace(/\.\w+$/, ''); return bare.length > 12 ? bare.slice(0, 12) : name }
  const flat = (t) => t.normalize('NFC').replace(/\s+/g, '')
  const count = (name) => pages().reduce((n, d) => {
    const h = flat(head(name))
    return n + flat(d.body?.innerText || '').split(h).length - 1 + [...d.querySelectorAll('[title], [aria-label]')].filter((el) => flat(words(el)).includes(h)).length
  }, 0)

  // 화면 위 알림. 메일 화면의 모양에 섞이지 않게 따로 가둔다
  function board() {
    const host = document.createElement('div')
    host.id = 'hgdesk-mail'
    host.style.cssText = 'all:initial;position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647'
    const root = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = '.b{display:flex;align-items:center;gap:8px;padding:12px 16px;border-radius:10px;background:#063A74;color:#fff;font:16px/1.5 "Pretendard","Malgun Gothic",sans-serif;box-shadow:0 6px 24px #0004}button{padding:4px 12px;border:1px solid #fff6;border-radius:6px;background:none;color:inherit;font:inherit;white-space:nowrap;cursor:pointer}button:hover,button:focus-visible{background:#fff2}'
    const box = document.createElement('div')
    box.className = 'b'
    box.setAttribute('role', 'status')
    root.append(style, box)
    document.documentElement.append(host)
    return {
      say(text, buttons = []) {
        const span = document.createElement('span')
        span.textContent = text
        box.replaceChildren(span, ...buttons.map(([name, run]) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = name
          b.addEventListener('click', run)
          return b
        }))
      },
      close: () => host.remove(),
    }
  }

  // 한결데스크 화면에서 파일을 조금씩 받아 온다. 못 받으면 null
  async function load(job, on) {
    const out = []
    for (const [n, f] of job.files.entries()) {
      const parts = []
      for (let at = 0; at < f.size;) {
        const t = on() && await ask('piece', { n, at })
        if (!t) return null
        const bytes = Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
        parts.push(bytes)
        at += bytes.length
      }
      out.push(new File(parts, f.name, { type: f.type }))
    }
    return out
  }
  function save(files) {
    for (const f of files) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(f)
      a.download = f.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    }
  }

  async function start() {
    const job = await ask('hello')
    if (!job) return
    const b = board()
    let on = true
    const close = ['닫기', () => { on = false; ask('stop'); b.close() }]
    const began = Date.now()
    b.say('메일쓰기를 여는 중', [close])

    const wait = location.host === 'mail.daum.net' ? 2 : 8 // 다음은 주소로 바로 열리지 않는다. 다른 곳은 늦게 열리는 것일 수 있어 더 기다린다
    let pressed = false
    for (let i = 1; !line(); i++) {
      if (!on) return
      if (i % 4 === 0 && !await ask('hello')) return b.close() // 새 창이 받아 갔거나 시간이 지났다
      if (!pressed && i > wait && opener()) { pressed = true; opener().click() } // 한 번만 누른다
      if (Date.now() - began > 6000) b.say('[메일쓰기]를 눌러 주세요', [close])
      await later(500)
    }
    b.say('파일을 첨부하는 중', [close])
    const files = await load(job, () => on)
    if (!on) return
    if (!files) {
      if (!await ask('hello')) return b.close()
      ask('stop')
      return b.say('파일을 받지 못했습니다. 한결데스크에서 [메일첨부]를 다시 눌러 주세요', [close])
    }
    for (let i = 0; i < 10 && !slot(files); i++) await later(400) // 첨부 칸이 늦게 만들어질 수 있다
    if (!on || !await ask('take')) return b.close() // 다른 창이 먼저 받아 갔다

    const title = line()
    if (title && !title.value) {
      const proto = title.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(title, job.subject)
      title.dispatchEvent(new Event('input', { bubbles: true }))
      title.dispatchEvent(new Event('change', { bubbles: true }))
    }

    async function attach(way) {
      b.say('파일을 첨부하는 중')
      const was = files.map((f) => count(f.name))
      const mates = files.map((f) => files.filter((x) => flat(head(x.name)) === flat(head(f.name))).length) // 앞부분이 같은 파일은 함께 센다
      const el = way === 'slot' && slot(files)
      if (el) put(el, files)
      const done = !!el || drop(files)
      let seen = []
      for (const t = Date.now(); done && Date.now() - t < 15000;) {
        seen = files.map((f, i) => count(f.name) - was[i] >= mates[i])
        if (seen.every(Boolean)) {
          b.say(`파일 ${files.length}개를 첨부했습니다`, [close])
          return later(5000).then(b.close)
        }
        await later(300)
      }
      // 하나라도 보이면 [다시 첨부]를 두지 않는다. 같은 파일이 두 번 첨부된다
      return b.say('첨부를 확인해 주세요', [...(el && !seen.some(Boolean) ? [['다시 첨부', () => attach('drop')]] : []), ['파일 저장', () => save(files)], close])
    }
    return attach('slot')
  }
  start()
})()
