// 연 공유 문서를 편집기에 잇는다. 내가 고친 것은 잠가서 보내고, 남이 고친 것은 서버가 정한 차례대로 편집기에 넣는다
// 편집기에 든 문서 = 바탕 문서 + 그 뒤에 고친 것들 + 아직 서버가 받지 않은 내 글. 새로 열 때도, 끊겼다 이어질 때도, 편집기가 멈췄을 때도 이 셋으로 되살린다
import { pack } from '../../server/pack.js'
import { toast } from '../공통/ui.jsx'
import { LIVE_VERSION } from '../config.js'
import * as keep from './keep.js'
import { random, seal, sealLong, unsealLong } from './lock.js'
import { call } from './net.js'
import { colorOf, docOf, find, MAX, othersOf, remember, save, say, set, sits, subscribe } from './shares.js'

const MANY = 100 // 혼자 열 때 고친 것이 이만큼 쌓여 있으면 새 바탕을 올린다. 다음 사람이 빨리 연다
const LOTS = 2000 // 쓰는 중에도 이만큼이면
const HEAVY = 30 * 1024 * 1024
const GAP = 2500 // 이만큼 안에 다시 이어지면 끊겼다고 알리지 않는다

const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const bad = (say) => Object.assign(new Error('SHARE'), { say })
const BARRED = '이 인터넷에서는 공유 문서를 열 수 없습니다. 다른 인터넷에 연결해 주세요'
const OLD = '한결데스크가 업데이트됐습니다. 새로고침한 뒤 다시 열어 주세요'
const NET = '문서를 받지 못했습니다. 인터넷 연결을 확인하고 목록에서 다시 눌러 주세요'
// 한 문서는 한 탭에서만 쓴다. 다른 탭이 쓰는 중이면 null, 아니면 놓아주는 함수
const hold = (no) => new Promise((ok) => {
  navigator.locks.request('hgdesk-share-' + no, { ifAvailable: true }, (l) => (l ? new Promise((free) => ok(free)) : ok(null))).catch(() => ok(null))
})
const empty = (n) => JSON.stringify({ who: '?', seen: n - 1, ops: [] }) // 풀 수 없는 것은 모두가 똑같이 빈 것으로 넣는다

// ed = 편집기를 이은 것(문서/hwpLive.js, 엑셀/live.js, 워드/live.js). onDead(차례) = 편집기가 멈춰 창을 새로 띄워야 한다, onCover(켬) = 바탕을 가는 동안 가린다
export async function join(no, ed, { onDead, onCover }) {
  let free = await hold(no)
  for (let i = 0; i < 5 && !free; i++) { await wait(200); free = await hold(no) } // 방금 놓은 것일 수 있다
  if (!free) throw bad('다른 탭에서 쓰고 있는 문서입니다. 그 탭에서 이어 써 주세요')
  const s = () => find(no)
  const { ask } = ed
  const { id: me, key, file } = s()
  let { base, ops, mine } = await keep.read(no)
  let next = null // 옮겨 가야 할 새 바탕 { ver, n }
  let here = null // 이어졌을 때 서버가 알려 준 것 { n, ver }
  let linked = false // 서버가 가진 끝까지 받았다
  let opened = false
  let closed = false
  let cover = 0 // 끊겼다고 알리기까지
  let big = false // 문서가 커서 바탕으로 올릴 수 없다
  let lifting = false
  let heavy = 0
  let seen = '' // 편집기에 알린 함께 쓰는 사람들
  const sent = new Map() // 보내고 답을 기다리는 내 묶음: 일 번호 → 글
  const inbox = []
  const last = () => ops.at(-1)?.n ?? base?.n ?? 0
  const alone = () => !othersOf(s()).length
  const cutOff = () => !!(s()?.over || s()?.lost) // 서버와 이을 수 없는 문서

  let line = Promise.resolve() // 편집기에 넣고 빼는 일은 한 줄로
  const job = (fn) => {
    const j = line.then(() => (closed ? undefined : fn()))
    line = j.catch(() => {})
    return j
  }
  let out = Promise.resolve()

  let warned = false
  const kept = (job) => job.catch(() => { // 디스크가 찼다. 이어져 있으면 글은 서버에 있다
    if (!warned) toast('쓰던 글을 이 컴퓨터에 보관하지 못했습니다. 디스크를 비워 주세요')
    warned = true
  })
  const setMine = (t) => {
    mine = { ...mine, t }
    return kept(keep.setMine(no, mine))
  }

  const link = (v) => {
    linked = v
    clearTimeout(cover)
    if (v) set(no, { linked: true, old: false })
    else cover = setTimeout(() => { if (!linked && opened && !closed) set(no, { linked: false }) }, GAP)
  }
  const greet = () => {
    link(false)
    here = null
    if (base && !closed && !cutOff()) say(no, { k: 'join', from: last(), ver: base.ver, v: LIVE_VERSION })
  }
  const peers = () => {
    if (!opened || closed || !s()?.room) return
    const list = linked ? othersOf(s()).map(({ id }) => ({ id, name: s().names[id] || '', color: colorOf(s(), id) })) : []
    const what = { list, on: linked }
    if (JSON.stringify(what) === seen) return
    seen = JSON.stringify(what)
    ask('peers', what).catch(() => {})
  }
  // 다 받았으면, 답을 못 들은 내 글을 그대로 다시 보낸다. 서버가 두 번 온 것을 알아본다
  const caught = () => {
    if (linked || !here || next || last() < here.n || here.ver !== base.ver) return
    link(true)
    if (!opened) return
    ask('again').catch(() => {})
    peers()
  }

  // ─── 서버에서 온 것 ───

  const hear = (m) => {
    if (closed) return
    if (m.k === 'open') greet()
    else if (m.k === 'cut') { here = null; link(false); seen = ''; peers() } else if (m.k === 'at') {
      if (opened) unsealLong(key, m.b, `${no}:at:${m.who}`).then((text) => ask('at', { who: m.who, text })).catch(() => {})
    } else if (m.k === 'old') { // 새 판을 쓰는 사람이 있다. 쓰던 글은 이 컴퓨터에 두고, 새로고침하면 합쳐진다
      here = null
      link(false)
      set(no, { old: true })
    } else if (m.k === 'late') { // 마감 뒤에 닿은 내 글. 합치지 못하니 따로 저장하게 한다
      save(no, { lost: true, linked: false })
    } else if (m.k === 'full') {
      set(no, { full: true })
      setTimeout(() => { if (linked && opened && !closed) ask('again').catch(() => {}) }, 60e3)
    } else {
      inbox.push(m)
      job(take).catch((e) => { console.warn('함께 쓰기', e.message); setTimeout(greet, 5000) })
    }
  }
  async function take() {
    while (inbox.length && !closed) {
      let i = 0
      while (inbox[i]?.k === 'op') i++
      if (i) await put(inbox.splice(0, i))
      else await turn(inbox.shift())
      caught()
    }
  }
  // 고친 것들. 한꺼번에 온 것은 한꺼번에
  async function put(list) {
    const rows = []
    let others = false
    for (const m of list) {
      const at = rows.at(-1)?.n ?? last()
      if (m.n <= at) continue
      if (m.n > at + 1) { greet(); break } // 빠진 것이 있다. 거기서부터 다시 받는다
      let t = m.who === me && !m.b ? sent.get(m.id) : ''
      if (t === undefined) { greet(); break }
      if (!t) t = await unsealLong(key, m.b, `${no}:op:${m.who}:${m.id}`).catch(() => '')
      if (!t.startsWith(`{"who":"${m.who}",`)) t = empty(m.n)
      if (m.who === me) {
        for (const id of sent.keys()) if (id <= m.id) sent.delete(id)
        mine.last = Math.max(mine.last, m.id)
        if (s().full) set(no, { full: false })
      }
      else others = true
      rows.push({ n: m.n, t })
    }
    if (!rows.length) return
    ops.push(...rows)
    heavy += rows.reduce((n, x) => n + x.t.length, 0)
    await kept(keep.addOps(no, rows))
    if (!opened) return
    await ask('put', { ops: rows.map((x) => x.t) })
    if (others && !s().stirred) set(no, { stirred: true }) // 남이 고쳤다. 휴대폰의 [문서] 탭에 표시한다
    if (last() - base.n > (ed.lots || LOTS) || heavy > HEAVY) lift(true)
  }
  async function turn(m) {
    if (m.k === 'here') {
      here = m
      mine.last = Math.max(mine.last, m.last)
    } else if (m.k === 'base' && m.ver !== base.ver) {
      next = { ver: m.ver, n: m.n }
      if (opened) await move()
    } else if (m.k === 'far') { // 너무 오래 끊겨 있었다
      if (opened ? !(await ask('flush')).idle : mine.t) return save(no, { lost: true, linked: false })
      const v = await call(s(), 'GET', 'state')
      const to = { ver: v.ver, n: v.base }
      if (opened) { next = to; await move() } else await setBase(to, await docOf(no, to.ver))
      greet()
    }
    return undefined
  }

  // ─── 바탕 ───

  const setBase = async (to, bytes) => {
    base = { ver: to.ver, n: to.n, bytes }
    ops = ops.filter((x) => x.n > to.n)
    heavy = ops.reduce((n, x) => n + x.t.length, 0)
    next = null
    await kept(keep.setBase(no, base, mine))
  }
  // 편집기에 바탕을 열고 그 뒤에 고친 것과 안 보낸 내 글을 얹는다. left = 되살릴 내 글(커서 자리가 들었다)
  const show = async (left) => {
    await ed.load(base.bytes, file.name)
    await ask('open', { me, at: base.n, last: mine.last, ops: ops.filter((x) => !next || x.n <= next.n).map((x) => x.t), kept: left })
    opened = true
    seen = ''
  }
  // 새 바탕으로 옮긴다. 편집기에는 그 바탕에 든 데까지 이미 들어 있다
  async function move() {
    const to = next
    let bytes
    try {
      bytes = await docOf(no, to.ver)
    } catch { // 받지 못했다. 다시 이으면 서버가 또 알려 준다
      next = null
      inbox.length = 0
      link(false)
      setTimeout(greet, 5000)
      return
    }
    const left = await ask('stop', { calm: true }) // 여기서부터 다시 열 때까지 친 글은 편집기가 받아 두었다가 이어서 넣는다
    if (closed) return
    onCover(true)
    try {
      mine = { ...mine, t: left.idle ? '' : left.kept }
      await setBase(to, bytes)
      await ed.scroll('save')
      await show(left.kept)
      await ed.scroll('restore')
    } finally {
      onCover(false)
    }
    if (linked) { ask('again').catch(() => {}); peers() }
  }
  // 지금 문서를 새 바탕으로 올린다. 그 사이 누가 더 고쳤으면 서버가 받지 않는다. busy = 쓰는 중이라 한 사람만 나선다
  async function lift(busy) {
    if (lifting || big || !linked || closed || (busy && s().room.people.find((p) => p.on)?.id !== me)) return false
    lifting = true
    try {
      if (busy) await wait(3000)
      const r = await ed.base()
      if (!r || closed || r.n !== last()) return false
      if (r.bytes.length > MAX) { big = true; return false }
      const ver = base.ver + 1
      const body = pack({ base: base.ver, n: r.n, save: random(16) }, await seal(key, r.bytes, `${no}:doc:${ver}`))
      await call(s(), 'PUT', 'doc', body)
      remember(no, ver, r.bytes)
      return true
    } catch { return false /* 다음에 다시 */ } finally { lifting = false }
  }

  // ─── 편집기에서 온 것 ───

  const said = (p) => {
    if (closed) return
    if (p.k === 'at') {
      if (linked) sealLong(key, p.text, `${no}:at:${me}`).then((b) => { if (linked) say(no, { k: 'at', b }) }).catch(() => {})
    } else if (p.k === 'kept') setMine(p.kept)
    else if (p.k === 'send') {
      mine.last = Math.max(mine.last, p.id)
      sent.set(p.id, p.text)
      const wrote = setMine(p.kept) // 먼저 이 컴퓨터에 적고 보낸다
      const { ver } = base
      out = out.then(async () => {
        await wrote
        if (!linked) return // 다시 이어지면 편집기가 다시 보낸다
        const b = await sealLong(key, p.text, `${no}:op:${me}:${p.id}`)
        if (linked) say(no, { k: 'op', id: p.id, ver, b })
      }).catch((e) => console.warn('함께 쓰기', e.message))
    } else if (p.k === 'dead') {
      console.warn('편집기 멈춤', p.why)
      const n = last()
      const wrote = setMine(p.kept)
      drop()
      wrote.then(() => onDead(n))
    }
  }

  const offs = [ed.on(said), subscribe(peers)]
  const drop = () => {
    if (closed) return
    closed = true
    clearTimeout(cover)
    offs.forEach((f) => f())
    if (sits.get(no) === sit) sits.delete(no)
    say(no, { k: 'bye' })
    free()
  }
  const sit = {
    hear, drop,
    idle: async () => (opened ? (await ask('flush')).idle : !mine.t),
    // 지금 화면의 문서 { bytes, lost: 내 파일에 있던 것 가운데 빠지는 것(엑셀·워드) }
    out: () => ed.out(),
    // 내 글까지 모두 서버에 올라간 문서 { n, bytes, lost }. 이어져 있지 않으면 NET. commit = 입력하던 칸까지(엑셀)
    settled: async () => {
      for (let i = 0; i < 100; i++) {
        if (!linked) throw new Error(s()?.old ? 'STALE' : 'NET')
        await ask('flush', { commit: true })
        const r = await ed.base()
        if (r) return { n: r.n, ...await ed.file(r.bytes) }
        await wait(100)
      }
      throw new Error('BUSY')
    },
    // 문서를 떠난다. 치던 것까지 올리고, 못 올렸으면 이 컴퓨터에 남긴다
    leave: async () => {
      if (closed) return
      try {
        for (let i = 0; i < 40 && opened && linked && !(await ask('flush', { commit: true, leave: true })).idle; i++) await wait(100)
        const left = opened ? await ask('stop') : null
        if (closed) return
        if (left && (left.idle || left.kept)) await setMine(left.idle ? '' : left.kept)
      } catch { /* 편집기가 멈췄다. 적어 둔 것이 있다 */ } finally {
        if (!closed) set(no, { linked: undefined, unsent: !!mine.t })
        drop()
      }
    },
    flush: () => { if (opened && !closed) ask('flush').catch(() => {}) },
    get unsent() { return !closed && !!mine.t }, // 닫은 것은 이미 이 컴퓨터에 적어 두었다
  }

  sits.set(no, sit)
  set(no, { linked: undefined, unsent: false, old: false })
  try {
    if (!cutOff()) {
      const { room } = s()
      const at = mine.t ? JSON.parse(mine.t).ver : -1
      // 안 보낸 글이 새 바탕보다 앞의 것이면 옛 바탕에서 시작해 따라간다
      if (room && (!base || (room.ver !== base.ver && !(mine.t && at < room.base)))) {
        const bytes = await docOf(no, room.ver).catch(() => null)
        if (bytes) await setBase({ ver: room.ver, n: room.base }, bytes)
      }
    }
    if (!base) throw bad(NET)
    const fresh = !ops.length && !mine.t
    greet()
    // 그동안 고친 것을 먼저 받아 한꺼번에 넣는다. 끊겨 있으면 이 컴퓨터에 있는 것으로 연다
    for (let i = 0; i < (fresh ? 400 : 100) && !linked && !next && !cutOff() && !s()?.old && s()?.online !== false; i++) await wait(40)
    if (fresh && !linked && s()?.barred) throw bad(BARRED)
    if (fresh && !linked && s()?.old) throw bad(OLD)
    await job(async () => {
      if (next && !mine.t) await setBase(next, await docOf(no, next.ver).catch(() => { throw bad(NET) }))
      await show(mine.t)
      if (next) await move()
      caught()
      if (linked) { ask('again').catch(() => {}); peers() }
    })
    if (closed) throw bad('')
    const { ver } = base
    if (linked && alone() && last() - base.n >= MANY && await lift(false)) { // 가리고 있는 동안 옮긴다
      for (let i = 0; i < 100 && base.ver === ver; i++) await wait(50)
      await line
    }
    if (!linked) link(false)
    return sit
  } catch (e) {
    drop()
    throw e
  }
}
