// 연결한 폴더와 그 안의 문서 파일(한글·엑셀·PDF·md). 여기서는 읽기만 하고 바꾸지 않는다
import { READ_VERSION } from '../config.js'
import * as db from '../공통/db.js'
import { isDoc } from '../공통/kind.js'
import { readAll } from '../읽기/pool.js'
import { HIST } from '../이력/history.js'
import { addFile, copyFile, moveFile } from '../파일/move.js'
import { listTrash, restore, toTrash, TRASH, wipe } from '../휴지통/trash.js'

const state = {
  phase: 'load', // load | blocked(옛 판을 연 탭이 있음) | empty(폴더 없음) | ask(다시 허락 필요) | ready
  folders: [], // { id, name, handle, gone? }
  dirs: new Map(), // 폴더 id → 그 안의 하위 폴더들 [[이름, 이름], …]. 문서가 없는 폴더도 보이게
  files: new Map(), // key → { key, fid, dir: [하위 폴더 이름들], name, size, mtime, h, pages, items | bad }
  trash: [], // 휴지통에 든 문서들. 나중에 지운 것부터 { fid, day, path, name, at }
  scan: null, // { step: 'find' | 'read', all, done }
  error: '',
  version: 0, // 파일 목록이 바뀔 때마다 오른다
}
let snap = { ...state }
const subs = new Set()
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
export const getState = () => snap
const emit = (o) => { Object.assign(state, o); snap = { ...state }; subs.forEach((f) => f()) }

// 많이 읽는 동안에는 1초에 한 번만 목록을 다시 그린다
let pending = 0
let last = 0
const changed = (now) => {
  clearTimeout(pending)
  const go = () => { last = Date.now(); emit({ version: state.version + 1 }) }
  if (now) go()
  else pending = setTimeout(go, Math.max(0, 1000 - (Date.now() - last)))
}

export async function start() {
  db.onBlocked(() => emit({ phase: 'blocked' }))
  try {
    const [folders, files] = await Promise.all([db.getAll('folders'), db.getAll('files')])
    state.files = new Map(files.filter((f) => f.v === READ_VERSION).map((f) => [f.key, f]))
    folders.sort((a, b) => a.added - b.added)
    if (!folders.length) return emit({ phase: 'empty' })
    const p = await Promise.all(folders.map((f) => f.handle.queryPermission({ mode: 'read' })))
    emit({ folders, phase: p.every((x) => x === 'granted') ? 'ready' : 'ask', version: 1 })
    if (state.phase === 'ready') scan()
  } catch (e) {
    emit({ phase: 'empty', error: '기억해 둔 폴더를 열지 못했습니다: ' + e.message })
  }
}

// [다시 열기]를 눌렀을 때
export async function reopen() {
  let any = false
  for (const f of state.folders) {
    try {
      if (await f.handle.requestPermission({ mode: 'read' }) === 'granted') any = true
    } catch { /* 거절 */ }
  }
  if (any) {
    emit({ phase: 'ready' })
    scan()
  }
  return any
}

// 폴더를 넣는다. 이미 든 폴더 안이면 넣지 않고, 이미 든 폴더를 품으면 그것을 대신한다
export async function addFolder(handle) {
  const inside = []
  for (const f of state.folders) {
    if (await f.handle.resolve(handle).catch(() => null)) return '이미 들어 있습니다. 다른 폴더를 골라 주세요'
    if (await handle.resolve(f.handle).catch(() => null)) inside.push(f.id)
  }
  const row = { id: crypto.randomUUID(), name: handle.name, handle, added: Date.now() }
  await db.put('folders', [row])
  emit({ folders: [...state.folders, row], phase: 'ready' }) // 먼저 넣어야 폴더가 하나도 없는 순간이 안 생긴다
  for (const id of inside) await dropFolder(id)
  scan()
  return ''
}

// 폴더에 쓰기 허락을 받는다. 누른 직후에 불러야 크롬이 묻는다
export async function allowWrite(handle) {
  const o = { mode: 'readwrite' }
  return await handle.queryPermission(o) === 'granted' || await handle.requestPermission(o) === 'granted'
}

// 폴더가 하나도 없으면 편집기가 닫히므로, 그 앞에 쓰던 것을 보관하게 한다
const beforeClose = new Set()
export const onBeforeClose = (f) => { beforeClose.add(f); return () => beforeClose.delete(f) }

export async function dropFolder(id) {
  for (const f of beforeClose) await f()
  const keys = [...state.files.values()].filter((f) => f.fid === id).map((f) => f.key)
  await db.remove('folders', [id])
  await db.remove('files', keys)
  keys.forEach((k) => state.files.delete(k))
  const folders = state.folders.filter((f) => f.id !== id)
  emit({ folders, trash: state.trash.filter((x) => x.fid !== id), phase: folders.length ? state.phase : 'empty' })
  changed(true)
}

// 휴지통에 든 것을 다시 센다. 못 여는 폴더의 것은 빼고 센다
let turn = 0
async function loadTrash() {
  const me = ++turn
  const all = await Promise.all(state.folders.map((f) => listTrash(f.handle).then((l) => l.map((x) => ({ ...x, fid: f.id })), () => [])))
  if (me === turn) emit({ trash: all.flat().filter((x) => state.folders.some((f) => f.id === x.fid)).sort((a, b) => b.at - a.at || a.name.localeCompare(b.name, 'ko', { numeric: true })) })
}

async function writable(fid) {
  const root = state.folders.find((f) => f.id === fid).handle
  if (!await allowWrite(root)) throw new Error('NOTOPEN')
  return root
}

// 목록에서 뺀다. 남아도 다음에 훑을 때 빠진다
async function forget(key) {
  state.files.delete(key)
  await db.remove('files', [key]).catch(() => {})
  if (running) again = true
  changed(true)
}

// 파일을 휴지통으로 옮긴다. done = 옮긴 바로 뒤, 목록에서 빠지기 전에 할 일
export async function trashFile(key, done) {
  const { fid, dir, name } = state.files.get(key)
  await toTrash({ root: await writable(fid), path: dir, name })
  done()
  await forget(key)
}
export const countTrash = loadTrash

const born = new Set() // 훑는 사이 앱이 만든 파일. 훑기가 못 보고 지나가도 없어진 것으로 치지 않는다
const placeOf = async (at) => ({ root: await writable(at.fid), path: at.dir })

// 파일을 목록에 바로 넣는다. old = 원래 파일의 줄, at = 베낄 때 그 파일의 시각. 읽어 둔 것과 같은 내용이면 다시 읽지 않는다
async function addRow(to, name, h, old, at) {
  const f = await h.getFile()
  const key = [to.fid, ...to.dir, name].join('/')
  if (old && old.size === f.size && old.mtime === at) {
    const row = { ...old, key, fid: to.fid, dir: to.dir, name, h, size: f.size, mtime: f.lastModified }
    state.files.set(key, row)
    await db.put('files', [row]).catch(() => {}) // 못 적어도 다음에 켤 때 다시 읽는다
  }
  born.add(key)
  if (running) again = true
  changed(true)
  return key
}
const root = (fid) => state.folders.find((f) => f.id === fid)?.handle

// 폴더에 쓰기 허락을 미리 받는다. 여러 파일을 옮기다 중간에 묻지 않게
export async function askWrite(fids) {
  for (const fid of new Set(fids)) await writable(fid)
}

// from = { fid, dir, name, size, mtime }, to = { fid, dir } → { key, name }
export async function copyTo(from, to) {
  const old = state.files.get([from.fid, ...from.dir, from.name].join('/'))
  const r = await copyFile({ from: { root: root(from.fid), path: from.dir, name: from.name }, to: await placeOf(to) })
  return { name: r.name, key: await addRow(to, r.name, r.h, old, r.at) }
}

// 옮긴다. stem 이 있으면 이름만 바꾼다. done(새 key) = 목록에 새 자리가 생기고 원래 자리가 빠지기 전에 할 일
export async function moveTo(from, to, done, stem) {
  const key = [from.fid, ...from.dir, from.name].join('/')
  const old = state.files.get(key)
  const src = await placeOf(from)
  const r = await moveFile({ from: { ...src, name: from.name }, to: await placeOf(to), stem, seen: stem ? null : from })
  if (r.stay) return { key, name: r.name, stay: true }
  const now = await addRow(to, r.name, r.h, old, r.at)
  done(now)
  await forget(key)
  return { key: now, name: r.name }
}

// 밖에서 복사해 온 파일(File)을 넣는다
export async function bringTo(file, to) {
  const r = await addFile({ file, name: file.name, to: await placeOf(to) })
  return { name: r.name, key: await addRow(to, r.name, r.h) }
}

export async function restoreFile(x) {
  try {
    return await restore({ ...x, root: await writable(x.fid) })
  } finally {
    await loadTrash()
    scan()
  }
}

// 보여 준 것만 비운다. 지우지 못한 수를 돌려준다
export async function emptyTrash(items) {
  let left = 0
  for (const fid of new Set(items.map((x) => x.fid))) {
    const mine = items.filter((x) => x.fid === fid)
    left += await writable(fid).then((root) => wipe(root, mine)).catch(() => mine.length)
  }
  await loadTrash()
  return left
}

// 폴더 안의 문서 파일을 모두 찾고 하위 폴더는 dirs 에 적는다. 못 연 곳이 있으면 miss 를 올린다
async function* walk(dirHandle, dir, miss, dirs) {
  try {
    for await (const c of dirHandle.values()) {
      if (c.kind === 'directory') {
        if (hidden(c.name)) continue
        dirs.push([...dir, c.name])
        yield* walk(c, [...dir, c.name], miss, dirs)
      } else if (isDoc(c.name)) yield { h: c, dir, name: c.name }
    }
  } catch {
    miss.n++
  }
}

// 목록에 보이지 않는 폴더
const hidden = (name) => name === HIST || name === TRASH || /^(\.|node_modules$|\$)/.test(name)

// 폴더(파일) 이름으로 쓸 수 없으면 할 일을 알려 준다
export function badName(name, what = '폴더') {
  if (!name) return what + ' 이름을 입력해 주세요'
  if (/[\\/:*?"<>|]/.test(name)) return '\\ / : * ? " < > | 를 빼 주세요'
  if (name.length > 100) return '이름을 짧게 줄여 주세요'
  // eslint-disable-next-line no-control-regex
  return hidden(name) || name.startsWith('~$') || /[\x00-\x1f]|\.$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '다른 이름을 입력해 주세요' : ''
}

// 연결한 폴더(fid) 안의 dir 에 새 폴더를 만든다. 같은 이름이 있으면 HAVE, 쓰기를 허락하지 않으면 NOTOPEN 오류
export async function makeFolder(fid, dir, name) {
  let at = await writable(fid)
  for (const d of dir) at = await at.getDirectoryHandle(d)
  const none = await at.getDirectoryHandle(name).then(() => false, (e) => {
    if (e.name === 'NotFoundError') return true
    if (e.name === 'TypeMismatchError') return false // 같은 이름의 파일
    throw e
  })
  if (!none) throw new Error('HAVE')
  await at.getDirectoryHandle(name, { create: true })
  state.dirs.set(fid, [...(state.dirs.get(fid) || []), [...dir, name]])
  if (running) again = true // 훑던 중이면 새 폴더를 못 보고 지나갔을 수 있다
  changed(true)
}

let running = null
let again = false
export function scan() {
  if (running) {
    again = true
    return running
  }
  running = work().catch((e) => emit({ error: '읽다가 멈췄습니다: ' + e.message })).finally(() => {
    running = null
    emit({ scan: null })
    changed(true)
    if (again) {
      again = false
      scan()
    }
  })
  return running
}

async function work() {
  emit({ scan: { step: 'find', all: 0, done: 0 }, error: '' })
  born.clear()
  const jobs = []
  for (const folder of state.folders) {
    const miss = { n: 0 }
    const dirs = []
    const seen = new Set()
    let batch = []
    const look = async () => {
      await Promise.all(batch.map(async (c) => {
        const key = [folder.id, ...c.dir, c.name].join('/')
        seen.add(key)
        const old = state.files.get(key)
        try {
          const f = await c.h.getFile()
          if (old && old.size === f.size && old.mtime === f.lastModified) old.h = c.h
          else jobs.push({ key, fid: folder.id, dir: c.dir, name: c.name, h: c.h, size: f.size, mtime: f.lastModified })
        } catch {
          miss.n++
        }
      }))
      batch = []
      emit({ scan: { step: 'find', all: jobs.length, done: 0 } })
    }
    for await (const c of walk(folder.handle, [], miss, dirs)) {
      batch.push(c)
      if (batch.length >= 40) await look()
    }
    await look()
    if (!miss.n || !state.dirs.has(folder.id)) state.dirs.set(folder.id, dirs)
    folder.gone = miss.n > 0 && !seen.size
    // 다 훑었을 때만, 없어진 파일을 목록에서 뺀다(드라이브가 잠깐 끊긴 것일 수 있어서)
    if (!miss.n) {
      const lost = [...state.files.values()].filter((f) => f.fid === folder.id && !seen.has(f.key) && !born.has(f.key)).map((f) => f.key)
      if (lost.length) {
        lost.forEach((k) => state.files.delete(k))
        await db.remove('files', lost)
      }
    }
  }
  changed(true)
  loadTrash()
  if (!jobs.length) return

  jobs.sort((a, b) => b.mtime - a.mtime) // 최근 파일부터
  let done = 0
  emit({ scan: { step: 'read', all: jobs.length, done } })
  const alive = (id) => state.folders.some((f) => f.id === id)
  await readAll(jobs, async (job, r) => {
    done++
    if (alive(job.fid)) {
      const { retry, ...rest } = r
      const row = { ...job, ...rest, v: READ_VERSION }
      state.files.set(row.key, row)
      if (!retry) await db.put('files', [row])
    }
    emit({ scan: { step: 'read', all: jobs.length, done } })
    changed(false)
  }, () => !state.folders.length)
}

// 창으로 돌아왔을 때 바뀐 파일만 다시 읽는다
let lastScan = Date.now()
export function rescanLater() {
  if (state.phase !== 'ready' || running || Date.now() - lastScan < 60000) return
  lastScan = Date.now()
  scan()
}
