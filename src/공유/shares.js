// 공동작업들. 내가 연 방과 초대받은 방. 방 하나에 파일 하나다. 연 문서를 편집기에 잇는 것은 live.js, 대화는 talk.js
// 보관함에 두는 것 { no: 초대 번호, owner, state: 'wait' 허락 기다림 | 'in', id·token: 이 브라우저, priv·pub: 내 자물쇠, host: 방 연 사람의 자물쇠, key: 문서 열쇠, name: 내 이름, file: { name, ext }, task: 할 일, due: 마감 시각, at
//   방 연 사람만: place { fid, root, dir, target, apart: 원래 파일과 달라져 따로 저장하는 중(엑셀) } 내 폴더의 그 파일, synced: 몇 번째 고친 것까지 내 폴더에 저장했나
//   over: 'end'·'no' 끝났거나 내보내졌는데 못 올린 글이 남음, lost: 너무 오래 끊겨 있어 못 올린 글을 합칠 수 없음 }
// 메모리에만 두는 것 { room: 방의 모습(server/room.js 의 view), names: 사람 id → 이름, wait: [{ id, pub, name }], online 서버와 닿음, barred 이어 두는 줄이 막힌 인터넷
//   late: 마감이 지남, linked: 연 문서가 서버와 이어져 끝까지 받음, full: 서버가 더 받지 않음, old: 이 앱이 옛 판이라 이어 주지 않음, unsent: 닫은 문서에 못 올린 글이 있음, round: 처음부터 다시 연 횟수 }
import * as db from '../공통/db.js'
import { bare } from '../공통/kind.js'
import { print } from '../새로쓰기/file.js'
import { pack } from '../../server/pack.js'
import { desk } from '../새로쓰기/desk.js'
import { cleanName, saveNew, today } from '../새로쓰기/save.js'
import { giveKey, newKey, newNo, newPair, random, seal, sealName, sealText, takeKey, unseal, unsealName, unsealText } from './lock.js'
import * as keep from './keep.js'
import { call, listen } from './net.js'
import * as talk from './talk.js'

export const MAX = 10 * 1024 * 1024
let list = []
const subs = new Set()
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
export const getShares = () => list
const put = (l) => { list = l; subs.forEach((f) => f()) }
export const find = (no) => list.find((s) => s.no === no)
export const set = (no, more) => put(list.map((s) => (s.no === no ? { ...s, ...more } : s)))
const KEPT = ['no', 'owner', 'state', 'id', 'token', 'priv', 'pub', 'host', 'key', 'name', 'file', 'task', 'due', 'place', 'synced', 'at', 'over', 'lost']
const store = (s) => db.put('shares', [Object.fromEntries(KEPT.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))])
export const save = async (no, more) => { set(no, more); if (find(no)) await store(find(no)) }

// 끝나거나 내보내졌을 때 알릴 곳. why = 'end' 끝남, 'no' 빠짐(기다리던 중이면 거절)
let told = () => {}
export const onGone = (f) => { told = f; return () => { told = () => {} } }

const lines = new Map() // no → 서버와 이은 줄 { say, stop }
export const sits = new Map() // no → 연 문서(live.js)
export const say = (no, v) => !!lines.get(no)?.say(v)
const queues = new Map() // no → 앞의 소식을 다 푼 뒤에 다음 것을 푼다
function hear(no) {
  if (lines.has(no)) return
  lines.set(no, listen(find(no), (v) => got(no, v), () => set(no, { online: false }), (m) => {
    if (m.k === 'talk') return talk.heard(no, m.row)
    if (m.k === 'open') talk.push(no)
    return sits.get(no)?.hear(m)
  }))
}
const got = (no, v) => {
  const job = (queues.get(no) || Promise.resolve()).then(() => take(no, v)).catch((e) => console.warn('공유', e.message))
  queues.set(no, job)
  return job
}

export async function loadShares() {
  const kept = await db.getAll('shares')
  const left = await Promise.all(kept.map((s) => keep.unsent(s.no)))
  put([...list, ...kept.map((s, i) => ({ ...s, unsent: left[i], late: past(s.due) })).filter((s) => !find(s.no))])
  await Promise.all(list.map((s) => talk.load(s.no)))
  list.forEach((s) => { if (!s.over) hear(s.no) })
}

// 마감이 되면 바로 알린다. 때는 서버의 시계로 잰다
const past = (due, t = Date.now()) => !!due && t > due
const bells = new Map()
const bell = (no, due, t) => {
  clearTimeout(bells.get(no))
  if (due && !past(due, t)) bells.set(no, setTimeout(() => { if (find(no)) set(no, { late: true }) }, due - t + 50))
}

const hush = (no) => { lines.get(no)?.stop(); lines.delete(no) }
export async function forget(no) {
  hush(no)
  sits.get(no)?.drop()
  docs.delete(no)
  put(list.filter((s) => s.no !== no))
  await db.remove('shares', [no])
  await keep.clear(no)
  await keep.clearFirst(no)
  await talk.clear(no)
}
// 못 올린 글을 따로 저장한 뒤, 서버의 것으로 처음부터 다시 연다
export async function afresh(no) {
  sits.get(no)?.drop()
  await keep.clear(no)
  await save(no, { lost: false, unsent: false, round: (find(no).round || 0) + 1 })
}
// 끝난 공유에 버리면 안 되는 것이 있나: 못 올린 내 글, 공유한 사람이면 내 폴더에 저장하지 않은 것
async function rest(s) {
  if (s.state !== 'in') return false
  const sit = sits.get(s.no)
  return (sit ? !await sit.idle() : await keep.unsent(s.no)) || (s.owner && s.synced < await keep.lastN(s.no))
}

// 방에서 온 소식을 푼다
async function take(no, v) {
  const s = find(no)
  if (!s || (v.t && v.t < s.room?.t)) return // 늦게 온 옛 소식
  if (v.state === 'end' || v.state === 'no') {
    if (s.over) return undefined
    hush(no)
    if (!await rest(s)) await forget(no)
    else await save(no, { over: v.state, online: false, linked: false })
    return told(s, v.state)
  }
  if (v.state === 'wait') return set(no, { online: true })
  let { key, file, task, due } = s
  if (s.state === 'wait') { // 허락받았다
    key = await takeKey(s, v.wrapped)
    file = JSON.parse(await unsealText(key, v.file, `${no}:file`))
    file = { name: String(file.name), ext: ['hwp', 'xlsx', 'docx'].includes(file.ext) ? file.ext : 'hwpx' } // 다른 형식으로 내려받게 속이지 못하게
  }
  if (s.state === 'wait' && v.task) { task = await unsealText(key, v.task, `${no}:task`); due = v.due }
  const names = { ...s.names }
  for (const p of v.people) names[p.id] ??= await unsealText(key, p.name, `${no}:name:${p.id}`).catch(() => '이름 모름')
  const wait = []
  for (const p of v.wait) {
    const name = s.wait?.find((x) => x.id === p.id)?.name || await unsealName(s, p).catch(() => '')
    if (name) wait.push({ ...p, name: name.slice(0, 20) })
  }
  set(no, { room: v, names, wait, online: true, barred: !!v.barred, late: past(due, v.t), key, file, task, due, state: 'in' })
  bell(no, due, v.t)
  talk.upTo(no, v.talk)
  if (s.state === 'wait') await store(find(no))
}

// 그 바탕 문서. 올린 것과 한 번 받은 것은 창을 닫을 때까지 들고 있는다
const docs = new Map()
export const remember = (no, ver, bytes) => docs.set(no, { ver, job: Promise.resolve(bytes) })
export function docOf(no, ver) {
  const had = docs.get(no)
  if (had?.ver === ver) return had.job
  const s = find(no)
  const job = (async () => {
    for (let i = 0; ; i++) {
      try {
        return await unseal(s.key, await call(s, 'GET', `doc?ver=${ver}`), `${no}:doc:${ver}`)
      } catch (e) {
        if (e.message !== 'NET' || i > 1) throw e
        await new Promise((ok) => { setTimeout(ok, 1000 * (i + 1)) })
      }
    }
  })()
  docs.set(no, { ver, job })
  job.catch(() => { if (docs.get(no)?.job === job) docs.delete(no) })
  return job
}

// 공동작업 시작. 답을 못 받고 다시 누르면 같은 것을 다시 보내 방이 둘 생기지 않는다
let making = null
export async function begin({ name, file, task, due, place, bytes }) {
  const at = [...(place ? [place.fid, ...place.dir, place.target.name] : [file.name]), await print(bytes)].join('/') // 휴대폰에는 폴더가 없어 place 도 없다
  if (making && making.at !== at) giveUp()
  making ??= { at, no: newNo(), owner: true, id: random(16), token: random(32), save: random(16), key: await newKey(), ...await newPair() }
  let v
  for (;;) {
    const { no, id, token, pub, key, save } = making
    const info = { id, token, pub, save, name: await sealText(key, name, `${no}:name:${id}`), file: await sealText(key, JSON.stringify(file), `${no}:file`), task: await sealText(key, task, `${no}:task`), due }
    try {
      v = await call(making, 'PUT', '', pack(info, await seal(key, bytes, `${no}:doc:1`)))
      break
    } catch (e) {
      if (e.message !== 'TAKEN') throw e
      making.no = newNo() // 남이 쓰는 번호
    }
  }
  const { at: _, save: __, ...mine } = making
  const s = { ...mine, state: 'in', name, file, task, due, place, synced: 0, at: Date.now() }
  await keep.setBase(s.no, { ver: 1, n: 0, bytes })
  if (!file.ext.startsWith('hwp')) await keep.setFirst(s.no, bytes)
  await store(s)
  making = null
  put([...list, s])
  await got(s.no, v)
  hear(s.no)
  return s.no
}
// 시작하다 그만두었다. 서버에 들어갔을 수도 있으니 지운다
export function giveUp() {
  if (making) call(making, 'POST', 'end', '{}').catch(() => {})
  making = null
}

// 초대 번호로 들어가고 싶다고 알린다
let asking = null
export async function knock(no, name) {
  if (find(no)) return
  if (asking?.no !== no || asking.name !== name) {
    const { pub: host } = await call({ no }, 'GET')
    asking = { no, owner: false, state: 'wait', id: random(16), token: random(32), host, name, at: Date.now(), ...await newPair() }
  }
  const s = asking
  const v = await call(s, 'POST', 'knock', JSON.stringify({ id: s.id, token: s.token, pub: s.pub, name: await sealName(s, name) }))
  await store(s)
  asking = null
  put([...list, s])
  await got(no, v)
  hear(no)
}

const send = async (no, act, body) => {
  try {
    const v = await call(find(no), 'POST', act, JSON.stringify(body))
    await got(no, v)
    return v
  } catch (e) {
    if (e.room) await got(no, e.room)
    if (e.message === 'END') await got(no, { state: 'end' })
    throw e
  }
}
// 허락하면 문서 열쇠를 그 사람만 풀 수 있게 잠가 건넨다
export async function admit(no, p, yes) {
  const s = find(no)
  await send(no, 'people', yes ? { id: p.id, to: 'in', wrapped: await giveKey(s, p), name: await sealText(s.key, p.name, `${no}:name:${p.id}`) } : { id: p.id, to: 'no' })
}
export const kick = (no, id) => send(no, 'people', { id, to: 'no' })
// 스스로 나간다. 허락을 기다리다 그만둘 때도
export async function leave(no) {
  const s = find(no)
  await forget(no)
  await call(s, 'POST', 'people', JSON.stringify({ id: s.id, to: 'no' })).catch(() => {})
}
// 지금 몇 번째 고친 것까지 있나
export async function tail(no) {
  const v = await call(find(no), 'GET', 'state')
  await got(no, v)
  if (v.state !== 'in') throw new Error('END')
  return v.n
}
// 끝내기. 내 폴더에 저장한 것(n)이 최신일 때만 끝난다. 그 사이 누가 더 고쳤으면 OLD 오류
export async function end(no, n = find(no).synced) {
  hush(no) // 내가 끝낸 것을 「끝났다」는 소식으로 다시 듣지 않게
  try {
    await call(find(no), 'POST', 'end', JSON.stringify({ n }))
  } catch (e) {
    if (e.room) await got(no, e.room)
    if (e.message !== 'END') { hear(no); throw e }
  }
  await forget(no)
}

// 문서를 내 폴더의 그 파일에 저장한다. n = 고친 것이 몇 번까지 들었나(모르면 비움), lost = 원래 파일에 있던 것 가운데 빠지는 것. 고치기 전 것은 이력에 남는다 → { name, other, apart }
export async function toFolder(no, { bytes, n, lost }) {
  const s = find(no)
  const { root, dir } = s.place
  let { target: { base }, apart } = s.place
  if (!(await desk({ xlsx: 'checkXlsx', docx: 'checkWord' }[s.file.ext] || 'check', { buf: bytes.slice().buffer })).pages) throw new Error('BROKEN')
  const now = lost?.length > 0 && !apart // 원래 파일은 두고 새 파일로 저장한다
  if (now) {
    apart = true
    base = cleanName(`${base} ${today()}`)
  }
  const note = (target) => save(no, { place: { ...find(no).place, target, apart } })
  const r = await saveNew({ root, path: dir, base, ext: s.file.ext, bytes, last: () => find(no).place.target, note })
  await save(no, { place: { ...find(no).place, target: { name: r.name, base, was: [r.hash] }, apart }, ...(n === undefined ? {} : { synced: n }) })
  return { ...r, apart: now }
}

export const keyOf = (s) => (s.place ? [s.place.fid, ...s.place.dir, s.place.target.name].join('/') : '')
export const titleOf = (s) => s.task || s.file?.name || `초대 번호 ${spaced(s.no)}`
export const spaced = (no) => no.replace(/(\d{3})(?=\d)/g, '$1 ')
export const nameOf = (s, id) => s.names?.[id] || ''
export const fileOf = (s, bytes, more = '') => new File([bytes], `${bare(s.file.name)}${more}.${s.file.ext}`)

// 초록은 엑셀에서 내가 고른 칸의 색과 헷갈려 맨 뒤에 둔다
const COLORS = ['#1D4ED8', '#C2410C', '#7C3AED', '#BE185D', '#0E7490', '#92400E', '#B91C1C', '#475569', '#4D7C0F', '#0F766E'] // 다섯 명까지지만, 전에 연 방에는 열 명까지 있다
// 그 사람의 커서와 이름 색. 모두에게 같은 색으로 보인다
export const colorOf = (s, id) => COLORS[(s.room?.people || []).findIndex((p) => p.id === id)] || '#565C63' // 나간 사람은 회색
// 지금 문서를 열어 둔 다른 사람들
export const othersOf = (s) => (s?.room?.people || []).filter((p) => p.on && p.id !== s.id)
