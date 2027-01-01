// 이력: 파일을 바꾸기 전의 것을 연결한 폴더 안 「한결데스크 이력」에 그대로 남긴다
// 자리: 한결데스크 이력/<하위 폴더>/<파일 이름>/<그것이 저장된 시각>.hwp (엑셀은 .xlsx, 워드는 .docx, md 는 .md, PDF 는 .pdf)
import { find, print, write } from '../새로쓰기/file.js'

export const HIST = '한결데스크 이력'
const two = (n) => String(n).padStart(2, '0')
export const stamp = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`
}
const NAME = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d)(?: \((\d+)\))?\.(?:hwpx?|xls[xm]?|docx|md|pdf)$/

async function place(root, path, name, create) {
  let dir = root
  for (const p of [HIST, ...path, name]) dir = await dir.getDirectoryHandle(p, { create })
  return dir
}

// hash = 지금 파일의 지문. 남기지 못하면 오류를 내어 파일을 바꾸지 않게 한다
export async function backup({ root, path, name, handle, hash }) {
  const f = await handle.getFile()
  const bytes = new Uint8Array(await f.arrayBuffer())
  if (await print(bytes) !== hash) throw new Error('RACE')
  try {
    const dir = await place(root, path, name, true)
    const ext = name.match(/\.\w+$/)[0].toLowerCase()
    for (let i = 1; i < 500; i++) {
      const to = `${stamp(f.lastModified)}${i > 1 ? ` (${i})` : ''}${ext}`
      const old = await find(dir, to)
      const was = old ? await print(await (await old.getFile()).arrayBuffer()) : ''
      if (was === hash) return // 다시 저장할 때. 이미 남긴 것
      if (old && (await old.getFile()).size) continue // 같은 때의 다른 내용
      await write(old || await dir.getFileHandle(to, { create: true }), bytes, hash, '')
      return
    }
    throw new Error('NAME')
  } catch (e) {
    if (e.name === 'QuotaExceededError') throw e
    throw new Error('BACKUP', { cause: e })
  }
}

// 남긴 것들. 새것부터 [{ name, at, h }]
export async function versions(root, path, name) {
  let dir
  try {
    dir = await place(root, path, name, false)
  } catch (e) {
    if (e.name === 'NotFoundError') return []
    throw e
  }
  const out = []
  for await (const h of dir.values()) {
    const m = h.kind === 'file' && h.name.match(NAME)
    if (m && (await h.getFile()).size) out.push({ name: h.name, h, at: new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]).getTime(), no: +(m[7] || 1) })
  }
  return out.sort((a, b) => b.at - a.at || b.no - a.no)
}

// 파일이 옮겨 가거나 이름이 바뀌면 이력도 따라간다. 여기서는 베끼기만 하고, 파일을 옮긴 뒤 done() 이 원래 이력을 치운다. 못 옮겼으면 undo()
export async function follow(from, to) {
  const list = await versions(from.root, from.path, from.name)
  const made = []
  const drop = async (at, names) => {
    const up = [HIST, ...at.path, at.name]
    try {
      const dir = await place(at.root, at.path, at.name, false)
      for (const n of names) await dir.removeEntry(n).catch(() => {})
      for (let n = up.length; n > 1; n--) { // 비게 된 폴더를 안쪽부터. 무엇이 들어 있으면 거기서 멈춘다
        let d = at.root
        for (const p of up.slice(0, n - 1)) d = await d.getDirectoryHandle(p)
        await d.removeEntry(up[n - 1])
      }
    } catch { /* 남아도 해가 없다 */ }
  }
  const undo = () => drop(to, made)
  if (!list.length) return { undo, done: async () => {} }
  try {
    const dir = await place(to.root, to.path, to.name, true)
    for (const v of list) {
      const bytes = new Uint8Array(await (await v.h.getFile()).arrayBuffer())
      const hash = await print(bytes)
      const [, base, ext] = v.name.match(/^(.*?)(?: \(\d+\))?(\.\w+)$/)
      for (let i = 1; ; i++) {
        const as = `${base}${i > 1 ? ` (${i})` : ''}${ext}`
        const old = await find(dir, as)
        const was = old ? await print(await (await old.getFile()).arrayBuffer()) : ''
        if (was === hash) break // 옮기다 끊겨 이미 있는 것
        if (was) continue
        made.push(as)
        await write(old || await dir.getFileHandle(as, { create: true }), bytes, hash, '')
        break
      }
    }
  } catch (e) {
    await undo()
    if (e.name === 'QuotaExceededError') throw e
    throw new Error('BACKUP', { cause: e })
  }
  return { undo, done: () => drop(from, list.map((v) => v.name)) }
}

export const when = (t) => {
  const d = new Date(t)
  const y = d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '.'
  return `${y}${d.getMonth() + 1}.${d.getDate()}. ${two(d.getHours())}:${two(d.getMinutes())}`
}
