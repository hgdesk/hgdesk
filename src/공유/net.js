// 공유 서버(server/room.js)와 말하기
const fail = (why, room) => Object.assign(new Error(why), { room })
const who = (s) => `${s.id}.${s.token}`

// s = 공유 { no, id, token }. 오류 이름은 서버가 준 것 그대로이고, NET 닿지 않음, END 끝났거나 내보내진 공유
export async function call(s, method, act = '', body) {
  let r
  let v
  try {
    r = await fetch(`/api/rooms/${s.no}${act && '/' + act}`, { method, body, cache: 'no-store', headers: s.id ? { 'X-Hg-Who': who(s) } : {}, signal: AbortSignal.timeout(90000) })
    if (r.ok && act.startsWith('doc?')) return new Uint8Array(await r.arrayBuffer())
    v = await r.json()
  } catch {
    throw fail('NET')
  }
  if (r.ok && (v.state || v.pub)) return v
  if (s.id && (v.state === 'end' || ['WHO', 'NONE', 'OUT'].includes(v.no))) throw fail('END')
  throw fail(v.no || 'NET', v.room)
}

const BEAT = 30e3 // 이만큼마다 살아 있다고 알린다
const DEAD = 75e3 // 이만큼 답이 없으면 끊긴 것으로 본다
const SLOW = 15e3 // 다시 잇기까지 가장 오래 기다리는 시간

// 방이 바뀔 때마다 on(방의 모습), 닿지 않으면 off(). 끊기면 다시 잇는다
// hear(말) = 함께 쓰는 문서에 오는 것들(k 가 있다). 줄이 이어지면 { k: 'open' }, 끊기면 { k: 'cut' }
// 이어 두는 줄(웹소켓)을 막는 인터넷이면 다시 이을 때마다 방의 모습만 물어보고, 모습에 barred 를 붙인다. 함께 쓰지는 못한다
// 돌려주는 것 = { say(말) 못 보내면 false, stop() }
export function listen(s, on, off, hear) {
  let ws = null
  let stopped = false
  let fails = 0
  let timer = 0
  let beat = 0
  let heard = 0

  const cut = async (me) => {
    if (ws !== me) return
    ws = null
    clearInterval(beat)
    me.onmessage = me.onclose = null
    try { me.close() } catch { /* 이미 닫힘 */ }
    if (stopped) return
    hear({ k: 'cut' })
    fails++
    clearTimeout(timer)
    timer = setTimeout(go, Math.min(SLOW, 500 * 2 ** fails) * (0.7 + Math.random() * 0.6))
    try {
      const v = await call(s, 'GET', 'state')
      if (!stopped) on(fails > 2 ? { ...v, barred: true } : v)
    } catch (e) {
      if (stopped) return
      if (e.message === 'END') on({ state: 'end' })
      else off()
    }
  }
  function go() {
    clearTimeout(timer)
    if (stopped || ws) return
    const me = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${s.no}/live`, ['hg', who(s)])
    ws = me
    heard = Date.now()
    me.onmessage = (e) => {
      heard = Date.now()
      fails = 0
      if (e.data === 'q') return
      const v = JSON.parse(e.data)
      if (v.k) hear(v)
      else on(v)
    }
    me.onclose = () => cut(me)
    const wait = setTimeout(() => { if (me.readyState !== 1) cut(me) }, 10e3)
    me.onopen = () => { clearTimeout(wait); hear({ k: 'open' }) }
    beat = setInterval(() => {
      if (Date.now() - heard > DEAD) cut(me)
      else if (me.readyState === 1) me.send('p')
    }, BEAT)
  }
  const wake = () => { // 인터넷이 돌아왔거나 창으로 돌아왔다
    if (document.visibilityState !== 'visible' && !navigator.onLine) return
    if (!ws) go()
    else if (Date.now() - heard > DEAD) cut(ws)
  }
  const lost = () => { if (ws) cut(ws); else off() }
  window.addEventListener('online', wake)
  window.addEventListener('offline', lost)
  document.addEventListener('visibilitychange', wake)
  go()
  return {
    say: (v) => {
      if (ws?.readyState !== 1) return false
      ws.send(JSON.stringify(v))
      return true
    },
    stop: () => {
      stopped = true
      clearTimeout(timer)
      clearInterval(beat)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', lost)
      document.removeEventListener('visibilitychange', wake)
      ws?.close()
    },
  }
}
