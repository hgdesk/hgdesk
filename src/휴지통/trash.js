// 휴지통: 지운 파일을 연결한 폴더 안 「한결데스크 휴지통」으로 옮겨 두고, 되살리거나 비운다
// 자리: 한결데스크 휴지통/<지운 시각>/<있던 하위 폴더>/<파일 이름>. 따로 적어 두는 것이 없어 탐색기에서 꺼내거나 지워도 어긋나지 않는다
import { isDoc } from '../공통/kind.js'
import { find, printOf } from '../새로쓰기/file.js'
import { freeName } from '../새로쓰기/save.js'
import { stamp } from '../이력/history.js'
import { carry, go, one } from '../파일/carry.js'

export const TRASH = '한결데스크 휴지통'
const NAME = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d)(?: \(\d+\))?$/

const missing = (dir, name) => dir.getDirectoryHandle(name).then(() => false, (e) => {
  if (e.name === 'NotFoundError') return true
  throw e
})
// 비게 된 폴더를 안쪽부터 치운다. 무엇이 들어 있으면 지워지지 않으므로 거기서 멈춘다
async function tidy(root, dirs) {
  const path = [TRASH, ...dirs]
  try {
    for (let n = path.length; n; n--) await (await go(root, path.slice(0, n - 1))).removeEntry(path[n - 1])
  } catch { /* 비어 있지 않음 */ }
}

export const toTrash = ({ root, path, name }) => one(async () => {
  const from = await go(root, path)
  await from.getFileHandle(name) // 없는 파일이면 휴지통 폴더를 만들기 전에 그만둔다
  const bin = await root.getDirectoryHandle(TRASH, { create: true })
  const base = stamp(Date.now())
  let day = base
  for (let i = 2; !await missing(bin, day); i++) day = `${base} (${i})`
  const dirs = [day, ...path]
  try {
    await carry(from, name, await go(bin, dirs, true), name)
  } catch (e) {
    await tidy(root, dirs)
    throw e
  }
})

// 휴지통에 든 문서들. 나중에 지운 것부터 [{ day, path: 있던 하위 폴더, name, at }]
export async function listTrash(root) {
  if (await missing(root, TRASH)) return []
  const out = []
  const walk = async (dir, day, at, path) => {
    for await (const h of dir.values()) {
      if (h.kind === 'directory') await walk(h, day, at, [...path, h.name])
      else if (isDoc(h.name)) out.push({ day, path, name: h.name, at })
    }
  }
  for await (const d of (await root.getDirectoryHandle(TRASH)).values()) {
    const m = d.kind === 'directory' && d.name.match(NAME)
    if (m) await walk(d, d.name, new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]).getTime(), [])
  }
  return out
}

// 있던 자리로 되살리고 그 이름을 돌려준다. 같은 이름이 있으면 (2)를 붙인다
export const restore = ({ root, day, path, name }) => one(async () => {
  const from = await go(root, [TRASH, day, ...path])
  const src = await from.getFileHandle(name)
  const to = await go(root, path, true)
  const here = await find(to, name).catch(() => null)
  let as = name
  if (here && await printOf(here) === await printOf(src)) await from.removeEntry(name) // 지우거나 되살리다 끊겨 양쪽에 있는 같은 파일
  else {
    const dot = name.lastIndexOf('.')
    as = await freeName(to, name.slice(0, dot), name.slice(dot + 1))
    await carry(from, name, to, as)
  }
  await tidy(root, [day, ...path])
  return as
})

// 보여 준 것만 완전히 지운다. 지우지 못한 수를 돌려준다
export const wipe = (root, items) => one(async () => {
  let left = 0
  for (const { day, path, name } of items) {
    try {
      await (await go(root, [TRASH, day, ...path])).removeEntry(name)
    } catch (e) {
      if (e.name !== 'NotFoundError') left++
    }
    await tidy(root, [day, ...path])
  }
  return left
})
