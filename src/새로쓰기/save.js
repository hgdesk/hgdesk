// 문서를 폴더에 저장한다. 있던 파일은 우리가 아는 내용일 때만, 사본을 이력에 남긴 뒤에 바꾼다
import { backup } from '../이력/history.js'
import { find, print, printOf, write } from './file.js'

export const cleanName = (t) => t.replace(/[\\/:*?"<>|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[.\s]+$/g, '').slice(0, 80) || '새 문서'
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// 아직 없는 이름. 같은 이름이 있으면 (2), (3)을 붙인다
export async function freeName(dir, base, ext) {
  for (let i = 1; i < 500; i++) {
    const name = `${base}${i > 1 ? ` (${i})` : ''}.${ext}`
    try {
      if (!await find(dir, name)) return name
    } catch (e) {
      if (e.name !== 'TypeMismatchError') throw e // 같은 이름의 폴더
    }
  }
  throw new Error('NAME')
}

// root = 폴더, path = 하위 폴더 이름들, base = 새로 만들 때의 이름
// last() = 이 문서로 만들던 파일 { name, base, was: 그 파일이 가질 수 있는 지문들 } 또는 null, note(t) = 그것을 보관함에 적는다
// 쓰기 전에 이름과 지문을 먼저 적어 두므로, 도중에 끊기고 다시 저장해도 같은 파일에 쓴다
// 같은 브라우저의 다른 탭과 겹치지 않게 한 번에 하나씩 저장한다
export function saveNew(q) {
  return navigator.locks.request('hgdesk-save', async () => {
    for (let i = 0; ; i++) {
      try {
        return await once(q)
      } catch (e) {
        if (e.message !== 'RACE' || i > 3) throw e // 다른 PC 와 겹쳤으면 새 이름으로 다시
      }
    }
  })
}

// 있던 파일의 내용을 통째로 바꾼다(되돌리기). seen = 우리가 읽은 때의 지문. 그 사이 바뀌었으면 RACE
export function replace({ root, path, name, bytes, seen }) {
  return navigator.locks.request('hgdesk-save', async () => {
    let dir = root
    for (const p of path) dir = await dir.getDirectoryHandle(p)
    const handle = await dir.getFileHandle(name)
    const hash = await print(bytes)
    const now = await printOf(handle)
    if (now === hash) return
    if (now !== seen) throw new Error('RACE')
    await backup({ root, path, name, handle, hash: now })
    await write(handle, bytes, hash, now)
  })
}

async function once({ root, path, base, ext, bytes, last, note }) {
  let dir = root
  for (const p of path) dir = await dir.getDirectoryHandle(p)
  const hash = await print(bytes)
  const t = last()
  let other = false
  if (t && t.base === base) {
    const handle = await find(dir, t.name)
    const now = handle ? await printOf(handle) : null
    if (now === hash) return { name: t.name, hash, other }
    // 우리가 쓴 내용 그대로일 때만 이어 쓴다. 다른 프로그램이 고쳤으면 새 이름으로
    if (now === '' || t.was.includes(now)) {
      await note({ ...t, was: [now, hash].filter(Boolean) })
      if (now) await backup({ root, path, name: t.name, handle, hash: now })
      await write(handle, bytes, hash, now)
      return { name: t.name, hash, other }
    }
    other = !!handle
  }
  const name = await freeName(dir, base, ext)
  await note({ name, base, was: [hash] })
  const handle = await dir.getFileHandle(name, { create: true })
  if (await printOf(handle)) throw new Error('RACE') // 그 사이 다른 프로그램이 만든 파일
  try {
    await write(handle, bytes, hash, '')
  } catch (e) {
    // 만들다 만 빈 파일만 치운다
    if (await printOf(handle).catch(() => 'x') === '') await dir.removeEntry(name).catch(() => {})
    throw e
  }
  return { name, hash, other }
}
