// 이 브라우저 안의 보관함(IndexedDB). 연결한 폴더와 읽은 결과를 기억한다. 밖으로 나가지 않는다
import { SHARE } from '../config.js'

let opening = null
// 옛 판을 연 다른 탭이 보관함을 놓지 않을 때 부른다
let blocked = () => {}
export const onBlocked = (f) => { blocked = f }
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('hgdesk', SHARE ? 4 : 2)
  r.onupgradeneeded = () => {
    for (const [name, keyPath] of [['folders', 'id'], ['files', 'key'], ['drafts', 'id'], ...(SHARE ? [['shares', 'no'], ['live', 'id']] : [])]) {
      if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath })
    }
  }
  r.onblocked = () => blocked()
  r.onsuccess = () => {
    r.result.onversionchange = () => { r.result.close(); opening = null } // 새 판을 연 다른 탭을 막지 않는다
    r.result.onclose = () => { opening = null } // 브라우저가 끊으면 다음에 다시 연다
    ok(r.result)
  }
  r.onerror = () => { opening = null; no(r.error) }
}))

async function run(store, mode, fn) {
  const db = await open()
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode, { durability: store === 'drafts' ? 'strict' : 'default' })
    const r = fn(t.objectStore(store))
    t.oncomplete = () => ok(r?.result)
    t.onerror = t.onabort = () => no(t.error)
  })
}

// from 으로 시작하는 이름들
const under = (from) => IDBKeyRange.bound(from, from + '\uffff')
export const getAll = (store, from) => run(store, 'readonly', (s) => s.getAll(from && under(from)))
export const get = (store, key) => run(store, 'readonly', (s) => s.get(key))
export const put = (store, rows) => run(store, 'readwrite', (s) => { rows.forEach((r) => s.put(r)) })
export const remove = (store, keys) => run(store, 'readwrite', (s) => { keys.forEach((k) => s.delete(k)) })
// 지우고 넣기를 한 묶음으로. 도중에 끊기면 둘 다 안 한 것이 된다
export const swap = (store, gone, rows) => run(store, 'readwrite', (s) => { gone.forEach(([a, b]) => s.delete(b ? IDBKeyRange.bound(a, b) : under(a))); rows.forEach((r) => s.put(r)) })
