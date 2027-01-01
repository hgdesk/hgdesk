// 한결데스크 화면에서 첨부할 파일을 받아 들고 있다가, 메일 화면이 달라는 만큼 잘라 준다. 앱 쪽은 src/메일/hand.js
(() => {
  if (globalThis.hgdeskMail) return // 두 번 들어와도 하나만 듣는다
  globalThis.hgdeskMail = true
  const PART = 3 * 1024 * 1024 // 한 번에 줄 크기. 3의 배수라야 글자로 바꾼 것을 따로 풀 수 있다
  const LIVE = 10 * 60 * 1000
  const held = new Map() // 번호 → 파일들
  const send = async (m) => { try { return await chrome.runtime.sendMessage(m) } catch { return null } }
  const say = (id, ok) => window.postMessage({ from: 'hgdesk-mail-ext', id, ok }, location.origin)

  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.data?.from !== 'hgdesk-mail') return
    if (!chrome.runtime?.id) return // 확장 프로그램이 새로 들어오면 옛것은 끊긴다. 새것이 답한다
    const { type, id, site, subject, files } = e.data
    if (type === 'hi') return say(id, true)
    if (type !== 'open') return
    held.set(id, files)
    setTimeout(() => held.delete(id), LIVE)
    const ok = await send({ type, id, site, subject, files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })) })
    if (!ok) held.delete(id)
    say(id, !!ok)
  })

  const text = (blob) => new Promise((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1))
    r.onerror = no
    r.readAsDataURL(blob)
  })
  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m.type === 'free') held.delete(m.id)
    if (m.type !== 'piece') return false
    const f = held.get(m.id)?.[m.n]
    if (!f) { reply(null); return false }
    text(f.slice(m.at, m.at + PART)).then(reply, () => reply(null))
    return true
  })
})()
