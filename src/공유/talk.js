// 공동작업의 대화. 글은 문서 열쇠로 잠가 보내고, 서버가 정한 차례(n)대로 보인다
// 보낼 글은 먼저 이 브라우저에 적어 둔다. 닿지 않으면 다시 이어질 때 보내고, 같은 글이 두 번 가도 서버가 하나로 안다
// 공동작업(shares.js)에 붙이는 것 { talk: [{ n, who, what: say 말 | in 들어옴 | out 나감, at, t: 글이나 그 사람의 이름 }], outs: [{ id, at, t }] 아직 못 보낸 내 글 }
import * as db from '../공통/db.js'
import { random, sealText, unsealText } from './lock.js'
import { call } from './net.js'
import { find, set } from './shares.js'

export const LONG = 1000 // 글 하나의 길이
const AGAIN = 10e3 // 보내지 못하면 이만큼 뒤에 다시
const about = (no, who, id) => `${no}:talk:${who}:${id}`
const row = (no, id = '') => `say/${no}/${id}`
const lastOf = (no) => find(no)?.talk?.at(-1)?.n || 0

const lines = new Map() // no → 앞의 것을 다 푼 뒤에 다음 것을 푼다
const queue = (no, fn) => {
  const job = (lines.get(no) || Promise.resolve()).then(fn).catch((e) => console.warn('대화', e.message))
  lines.set(no, job)
  return job
}
async function add(no, rows) {
  const { key, id: me } = find(no) || {}
  if (!key) return
  const more = []
  for (const x of rows) {
    if (x.n <= lastOf(no)) continue
    const t = await unsealText(key, x.b, x.what === 'say' ? about(no, x.who, x.id) : `${no}:name:${x.who}`).catch(() => (x.what === 'say' ? '읽을 수 없는 메시지입니다' : ''))
    more.push({ n: x.n, who: x.who, what: x.what, at: x.at, t })
  }
  const s = find(no)
  if (!s) return
  const mine = new Set(rows.filter((x) => x.who === me).map((x) => x.id))
  set(no, { talk: [...(s.talk || []), ...more], outs: (s.outs || []).filter((x) => !mine.has(x.id)) })
  if (mine.size) await db.remove('live', [...mine].map((id) => row(no, id))).catch(() => {})
}
const fetchMore = async (no) => { if (find(no)) await add(no, (await call(find(no), 'GET', `talk?from=${lastOf(no)}`)).rows) }
// 서버에 n 번까지 있다. 모자라면 받아 온다
export const upTo = (no, n) => queue(no, () => (n > lastOf(no) ? fetchMore(no) : undefined))
// 막 온 것. 사이에 빠진 것이 있으면 함께 받아 온다
export const heard = (no, x) => queue(no, () => (x.n > lastOf(no) + 1 ? fetchMore(no) : add(no, [x])))

// 지난번에 못 보낸 글
export async function load(no) {
  const outs = (await db.getAll('live', row(no))).map(({ k, at, t }) => ({ id: k, at, t })).sort((a, b) => a.at - b.at)
  if (outs.length) set(no, { outs })
}
export async function tell(no, t) {
  const x = { id: random(8), at: Date.now(), t }
  set(no, { outs: [...(find(no).outs || []), x] })
  await db.put('live', [{ id: row(no, x.id), k: x.id, at: x.at, t }]).catch(() => {}) // 못 적어도 보내기는 한다
  return push(no)
}
const busy = new Set()
export async function push(no) {
  if (busy.has(no)) return
  busy.add(no)
  let again = false
  try {
    for (let s = find(no); s?.outs?.length && !s.over; s = find(no)) {
      const x = s.outs[0]
      const r = await call(s, 'POST', 'talk', JSON.stringify({ id: x.id, b: await sealText(s.key, x.t, about(no, s.id, x.id)) }))
      await queue(no, () => (r.row.n > lastOf(no) + 1 ? fetchMore(no) : add(no, [r.row])))
      if (find(no)?.outs?.[0] === x) { again = true; break }
    }
  } catch (e) {
    again = e.message !== 'END'
  } finally {
    busy.delete(no)
  }
  if (again) setTimeout(() => push(no), AGAIN)
}

// 어디까지 읽었나와 치던 글. 창을 닫아도 남는다
const seenKey = (no) => `hgdesk-seen-${no}`
const draftKey = (no) => `hgdesk-say-${no}`
const put = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k) } catch { /* 자리가 없다 */ } }
export const draftOf = (no) => localStorage.getItem(draftKey(no)) || ''
export const keepDraft = (no, t) => put(draftKey(no), t)
export function read(no) {
  const n = lastOf(no)
  if (n <= +(localStorage.getItem(seenKey(no)) || 0)) return
  put(seenKey(no), String(n))
  set(no, {}) // 새 글 수를 다시 센다
}
export const fresh = (s) => {
  const seen = +(localStorage.getItem(seenKey(s.no)) || 0)
  return (s.talk || []).filter((x) => x.what === 'say' && x.n > seen && x.who !== s.id).length
}
export async function clear(no) {
  put(seenKey(no), '')
  put(draftKey(no), '')
  await db.swap('live', [[row(no)]], [])
}
