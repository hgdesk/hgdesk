// 작성 중인 문서들. 브라우저 보관함에 두어 창이 닫혀도 남는다. 폴더에 저장한 것이 확인된 뒤에만 지운다
import * as db from '../공통/db.js'
import { bare, isExcel, isMd, isPdf, isWord, sheetExt } from '../공통/kind.js'
import { decode } from '../마크다운/text.js'
import { govBytes } from '../정부서식/gov.js'
import { desk } from './desk.js'
import { kindOf, print, printOf, sealed } from './file.js'

// 있던 파일을 고치는 것은 edit = true, 처음부터 target·saved 가 그 파일이다. n·of·at = 모아 둔 파일이면 고르던 건
// { id, title, sub, ext, fid, root(폴더), dir, fromName, bytes, dirty, target?(만들던 파일), saved?: { name }, at }
// PDF 면 srcs = 든 파일들 [{ name, bytes }], pages = 쪽들 [{ id, s, i, r }], texts = 바꾼 글 [{ s, i, k, was, to }], marks·cut·pics = 표시(PdfEdit.jsx), count = 처음 쪽 수. bytes 는 저장할 때 만든다
// 정부 서식으로 쓰는 것이면 gov = 그 서식의 id
// 옛 엑셀(.xls)이나 워드(.doc)를 바꾼 것이면 base = 처음 보일 파일 이름, src = 그 파일의 지문
// mem = 아직 고치지 않아 보관함에는 넣지 않은 것, mt = 연 파일의 시각, fine = 저장해도 되는 모양인지 살핀 것
// 엑셀과 워드면 lost = 저장할 때 함께 달라지는 것 [{ sheet, what, n }], told = 그것을 알려 준 것까지
let list = []
const subs = new Set()
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
export const getDrafts = () => list
const set = (l) => { list = l; subs.forEach((f) => f()) }

export async function loadDrafts() {
  const all = await db.getAll('drafts')
  const left = []
  for (const d of all) {
    if (!d.dirty && Date.now() - d.at < 5000) continue // 다른 탭이 막 열고 있을 수 있다
    // 폴더에 저장이 끝났거나 아무것도 쓰지 않은 것은 치운다. 다른 탭이 쓰고 있으면 두고, 잠근 뒤 다시 확인한다
    const free = !d.dirty ? await hold(d.id) : null
    const now = free ? await db.get('drafts', d.id) : d
    if (free && now && !now.dirty) await db.remove('drafts', [d.id])
    else if (now) left.push(now)
    free?.()
  }
  set([...list.filter((d) => !left.some((x) => x.id === d.id)), ...left.sort((a, b) => b.at - a.at)]) // 그 사이 연 문서는 둔다
  return list
}

// 암호를 건 엑셀과 워드는 속이 zip 이 아니다
function open(buf) {
  const b = new Uint8Array(buf)
  if (b[0] !== 0x50 || b[1] !== 0x4B) throw new Error('LOCKED')
  return b
}

// UTF-8 이 아닌 md 는 원래 글자 형식으로 돌려놓지 못하므로 고치지 않는다
function plain(buf) {
  const b = new Uint8Array(buf)
  if (!decode(b).utf8) throw new Error('CODE')
  return b
}

async function add(d) {
  if (!d.mem) await db.put('drafts', [d])
  set([d, ...list])
  return d
}

// 고치던 한글 파일(from, 지금 내용 bytes)에서 고른 페이지만 떼어 새 문서로. some = 고른 페이지들(0부터). 표나 글이 이어져 있으면 pages 가 고른 수보다 많다
export async function pageDraft(from, bytes, some) {
  const r = await desk('page', { buf: bytes.slice().buffer, ext: from.ext, pages: some }, 60000)
  navigator.storage.persist?.().catch(() => {}) // 디스크가 모자라도 브라우저가 지우지 않게 부탁한다
  const d = await add({
    id: crypto.randomUUID(), title: r.title || bare(from.fromName), sub: r.sub, ext: 'hwpx', fid: from.fid, root: from.root, dir: from.dir, fromName: from.fromName,
    bytes: r.bytes, dirty: true, target: null, saved: null, at: Date.now(),
  })
  return { d, pages: r.pages }
}

// 빈 문서. ext = hwpx·xlsx, where = 저장할 폴더 { fid, root, dir }. 아무것도 쓰지 않고 떠나면 사라진다
export async function blankDraft(ext, where) {
  let bytes
  if (ext !== 'hwpx') {
    const r = await fetch(`/blank.${ext}`)
    if (!r.ok) throw new Error('FETCH')
    bytes = open(await r.arrayBuffer())
  } else bytes = (await desk('blank', {})).bytes
  return add({ id: crypto.randomUUID(), title: '새 문서', sub: '', ext, ...where, fromName: '', bytes, dirty: false, target: null, saved: null, at: Date.now(), mem: true })
}

// 정부 서식 x 로 새 문서를 연다. 빈 문서처럼 아무것도 쓰지 않고 떠나면 사라진다
export const govDraft = async (x, where) => add({
  id: crypto.randomUUID(), gov: x.id, title: x.title, sub: '', ext: 'hwpx', ...where, fromName: '', bytes: await govBytes(x.id), dirty: false, target: null, saved: null, at: Date.now(), mem: true,
})

// 옛 엑셀(.xls)이나 워드(.doc)를 새 형식(ext)으로 바꾼 내용으로 새 문서를 연다. 원래 파일은 그대로 둔다. 같은 파일에서 바꿔 쓰던 것이 있으면 그것을 돌려준다
export async function modernDraft(doc, root, ext, make) {
  const { fid, dir, h } = doc.file
  const src = await printOf(h)
  const mine = (d) => d.src === src && d.fid === fid && d.dir.join('/') === dir.join('/') && d.fromName === doc.name && !d.saved && !dropping.has(d.id)
  const old = list.find(mine) || (await db.getAll('drafts')).find(mine)
  if (old) {
    if (!list.some((d) => d.id === old.id)) set([old, ...list])
    return old
  }
  const { bytes, lost } = await make()
  if (await printOf(h) !== src) throw new Error('CHANGED')
  navigator.storage.persist?.().catch(() => {})
  const base = bare(doc.name)
  return add({ id: crypto.randomUUID(), title: doc.title, sub: '', ext, fid, root, dir, fromName: doc.name, base, src, bytes, lost, dirty: true, target: null, saved: null, at: Date.now() })
}

// 치우는 중인 문서. 다 지워지기 전에 같은 파일을 다시 열어도 되살아나지 않게 한다
const dropping = new Set()
// 그 파일을 고치던 것
export const editing = (all, fid, dir, name) => all.find((d) => d.dirty && !dropping.has(d.id) && d.target?.name === name && d.fid === fid && d.dir.join('/') === dir.join('/'))

// 다른 탭에서 고치던 것까지 본다
export const editingAny = async (fid, dir, name) => editing(list, fid, dir, name) || editing(await db.getAll('drafts'), fid, dir, name)

// 있던 파일을 고칠 수 있게 연다. 고치던 것이 있으면 그것을 돌려준다. 고칠 수 없는 파일이면 오류(LOCKED·DIST·CODE)
// ok(what) = 그래도 할지 묻는 함수(기다린다). OLD 고치던 사이 파일이 바뀜, SIGN 전자 서명이 든 PDF
export async function editDraft(doc, root, ok) {
  const { fid, dir } = doc.file
  const old = await editingAny(fid, dir, doc.name)
  if (old) {
    const cur = await printOf(doc.file.h).catch(() => null)
    if (!old.target.was.includes(cur) && !await ok('OLD')) return null
    if (!list.some((d) => d.id === old.id)) set([old, ...list])
    return old
  }
  const f = await doc.file.h.getFile()
  if (f.size !== doc.file.size || f.lastModified !== doc.file.mtime) throw new Error('CHANGED')
  const bytes = new Uint8Array(await f.arrayBuffer())
  const ext = isExcel(doc.name) ? sheetExt(doc.name) : isMd(doc.name) ? 'md' : isPdf(doc.name) ? 'pdf' : isWord(doc.name) ? 'docx' : kindOf(bytes)
  let more = {}
  if (ext.startsWith('xls') || ext === 'docx') open(bytes)
  else if (ext === 'md') plain(bytes)
  else if (ext === 'pdf') {
    const { sign, n } = await desk('pdf', { what: 'look', buf: bytes.slice().buffer }, 120000)
    if (sign && !await ok('SIGN')) return null
    more = { srcs: [{ name: doc.name, bytes }], pages: Array.from({ length: n }, (_, i) => ({ id: '0-' + i, s: 0, i, r: 0 })), count: n }
  }
  else if (ext === 'hwp' && sealed(bytes)) throw new Error(sealed(bytes))
  const base = bare(doc.name)
  const d = {
    id: crypto.randomUUID(), edit: true, n: doc.n, of: doc.of, at0: doc.at, title: doc.of > 1 ? base : doc.title, sub: doc.of > 1 ? '' : doc.sub, ext,
    fid, root, dir, fromName: doc.name, bytes, dirty: false,
    target: { name: doc.name, base, was: [await print(bytes)] }, saved: { name: doc.name }, at: Date.now(), mt: doc.file.mtime, mem: ext !== 'pdf', ...more,
  }
  return add(d) // 한글·엑셀·워드·md 는 누르기만 해도 열리므로, 고친 뒤에야 보관한다
}

// 쪽 수정하던 PDF 에서 고른 쪽만으로 새 문서를 만든다
export async function pickDraft(from, srcs, some, { texts = [], marks = [], cut = [], pics = [] }) {
  const use = [...new Set(some.map((p) => p.s))]
  const mine = (l) => l.filter((t) => some.some((p) => p.s === t.s && p.i === t.i)).map((t) => ({ ...t, s: use.indexOf(t.s) }))
  const d = {
    id: crypto.randomUUID(), title: from.title, sub: '', ext: 'pdf', fid: from.fid, root: from.root, dir: from.dir, fromName: from.fromName, bytes: new Uint8Array(),
    srcs: use.map((s) => srcs[s]), pages: some.map((p) => ({ ...p, id: `${use.indexOf(p.s)}-${p.i}`, s: use.indexOf(p.s) })),
    texts: mine(texts), marks: mine(marks), cut: mine(cut), pics,
    dirty: true, target: null, saved: null, at: Date.now(),
  }
  return add(d)
}

// 쓰는 차례가 뒤바뀌지 않게 줄을 세운다
let line = Promise.resolve()
const queue = (fn) => {
  const job = line.then(fn)
  line = job.catch(() => {})
  return job
}

// 보관함에 못 쓴 문서. 화면의 목록(메모리)에는 최신 내용이 있다
const failed = new Set()
export const isFailed = (id) => failed.has(id)

// 고친 내용을 보관한다. 보관함에 못 쓰면 KEEP 오류를 낸다(폴더에 저장하는 것은 그래도 할 수 있게). more = 바꿀 것, 또는 지금 것을 받아 바꿀 것을 돌려주는 함수
export const update = (id, more) => queue(async () => {
  const old = list.find((d) => d.id === id)
  if (!old) return null
  const d = { ...old, ...(typeof more === 'function' ? more(old) : more), at: Date.now(), mem: false }
  set(list.map((x) => (x.id === id ? d : x)))
  try {
    await db.put('drafts', [d])
    failed.delete(id)
  } catch {
    if (old.mem) set(list.map((x) => (x.id === id ? { ...x, mem: true } : x)))
    failed.add(id)
    throw new Error('KEEP')
  }
  return d
})

// 모아 둔 파일에서 보던 건이 바뀜. 보관함에는 쓰지 않는다
export const aim = (id, x) => set(list.map((d) => (d.id === id ? { ...d, n: x.n, of: x.of } : d)))

export const dropDraft = (id) => {
  dropping.add(id)
  return queue(async () => {
    await db.remove('drafts', [id])
    set(list.filter((d) => d.id !== id))
  }).catch((e) => { dropping.delete(id); throw e })
}

// 다른 탭에서 고치거나 치웠을 수 있어, 열 때 보관함의 것으로 맞춘다. 없으면 null
export const refresh = (id) => queue(async () => {
  const mem = list.find((x) => x.id === id && x.mem)
  if (mem) return mem
  const d = await db.get('drafts', id)
  set(d ? list.map((x) => (x.id === id ? d : x)) : list.filter((x) => x.id !== id))
  return d || null
})

// 한 문서는 한 탭에서만 쓴다. 다른 탭이 쓰는 중이면 null, 아니면 놓아주는 함수를 돌려준다
export const hold = (id) => new Promise((ok) => {
  navigator.locks.request('hgdesk-draft-' + id, { ifAvailable: true }, (l) => {
    if (!l) return ok(null)
    return new Promise((free) => ok(free))
  }).catch(() => ok(null))
})
