// 파일을 복사하고, 옮기고, 이름을 바꾼다. 있던 파일은 덮어쓰지 않는다
// 자리 = { root: 연결한 폴더, path: 하위 폴더 이름들, name }
import { find, print, printOf } from '../새로쓰기/file.js'
import { freeName } from '../새로쓰기/save.js'
import { follow } from '../이력/history.js'
import { carry, go, one, put } from './carry.js'

const cut = (name) => [name.slice(0, name.lastIndexOf('.')), name.slice(name.lastIndexOf('.') + 1)]
const same = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()

// 새 파일로 넣는다. 같은 이름이 있으면 (2). file = 읽을 것(File) → { name, h, at: 원래 것의 시각 }
export const addFile = ({ file, name, to }) => one(async () => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const hash = await print(bytes)
  const dir = await go(to.root, to.path)
  for (let i = 0; ; i++) {
    const as = await freeName(dir, ...cut(name))
    try {
      return { name: as, h: await put(dir, as, bytes, hash), at: file.lastModified }
    } catch (e) {
      if (e.message !== 'RACE' || i > 3) throw e
    }
  }
})

export async function copyFile({ from, to }) {
  const h = await (await go(from.root, from.path)).getFileHandle(from.name)
  return addFile({ file: await h.getFile(), name: from.name, to })
}

// stem 이 있으면 이름 바꾸기, 없으면 옮기기. seen = 잘라낼 때 본 { size, mtime }. 이력도 따라간다
// → { name, h, at }. 이미 그 폴더에 있으면 stay
export const moveFile = ({ from, to, stem, seen }) => one(async () => {
  const a = await go(from.root, from.path)
  const src = await a.getFileHandle(from.name)
  const f = await src.getFile()
  if (seen && (f.size !== seen.size || f.lastModified !== seen.mtime)) throw new Error('CHANGED')
  const b = await go(to.root, to.path)
  const [base, ext] = cut(from.name)
  let as = stem ? `${stem}.${ext}` : from.name
  if (stem && same(as, from.name)) throw new Error('CASE') // 윈도우에서는 같은 파일이다
  const here = await find(b, as).catch((e) => {
    if (e.name === 'TypeMismatchError') return 'dir' // 같은 이름의 폴더
    throw e
  })
  if (here && stem) throw new Error('HAVE')
  if (here && here !== 'dir' && await here.isSameEntry(src)) return { name: as, h: src, stay: true }
  // 옮기다 끊겨 양쪽에 있는 같은 파일이면 원래 것만 지운다
  const twin = here && here !== 'dir' && await printOf(here) === await printOf(src)
  if (here && !twin) as = await freeName(b, base, ext)
  const hist = await follow(from, { ...to, name: as })
  let h = here
  try {
    if (twin) await a.removeEntry(from.name)
    else h = await carry(a, from.name, b, as)
  } catch (e) {
    await hist.undo()
    throw e
  }
  await hist.done()
  return { name: as, h, at: f.lastModified }
})
