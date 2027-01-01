// PDF 의 쪽을 이미지로 만들어 폴더에 저장한다. 다 만든 뒤에 한꺼번에 쓰고, 쓰다 실패하면 만든 폴더를 치운다
import { print, write } from '../새로쓰기/file.js'
import { freeName } from '../새로쓰기/save.js'
import { canCopy, open } from './lib.js'

const DPI = 200
const MOST = 4e7 // 아주 큰 도면은 이 넓이까지 줄인다

export async function toImages(bytes, pages, ext, onStep) {
  const task = open(bytes)
  try {
    const doc = await task.promise
    if (!await canCopy(doc)) throw new Error('PDFLOCK')
    const out = []
    for (const n of pages) {
      const p = await doc.getPage(n)
      const one = p.getViewport({ scale: 1 })
      const viewport = p.getViewport({ scale: Math.min(DPI / 72, Math.sqrt(MOST / (one.width * one.height))) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await p.render({ canvas, viewport, intent: 'print' }).promise
      const blob = await new Promise((r) => { canvas.toBlob(r, ext === 'png' ? 'image/png' : 'image/jpeg', 0.92) })
      canvas.width = 0
      p.cleanup()
      if (!blob) throw new Error('IMAGE')
      out.push({ n, blob })
      onStep(out.length)
    }
    return { list: out, all: doc.numPages }
  } finally {
    await task.destroy()
  }
}

async function put(dir, name, blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const h = await dir.getFileHandle(name, { create: true })
  await write(h, bytes, await print(bytes), '')
}

// 한 쪽이면 파일 하나, 여러 쪽이면 새 폴더에. 저장한 이름을 돌려준다
export function saveImages({ root, path, base, ext, list, all }) {
  return navigator.locks.request('hgdesk-save', async () => {
    let dir = root
    for (const p of path) dir = await dir.getDirectoryHandle(p)
    const no = (n) => String(n).padStart(String(all).length, '0')
    if (list.length === 1) {
      const name = await freeName(dir, all > 1 ? `${base} ${no(list[0].n)}쪽` : base, ext)
      try {
        await put(dir, name, list[0].blob)
      } catch (e) {
        await dir.removeEntry(name).catch(() => {}) // 방금 만든 것
        throw e
      }
      return name
    }
    let name = ''
    for (let i = 1; !name; i++) {
      const t = `${base} 이미지${i > 1 ? ` (${i})` : ''}`
      const there = await dir.getDirectoryHandle(t).then(() => true, (e) => e.name !== 'NotFoundError')
      if (!there) name = t
      else if (i > 500) throw new Error('NAME')
    }
    const to = await dir.getDirectoryHandle(name, { create: true })
    try {
      for (const { n, blob } of list) await put(to, `${base} ${no(n)}.${ext}`, blob)
    } catch (e) {
      await dir.removeEntry(name, { recursive: true }).catch(() => {}) // 방금 만든 폴더
      throw e
    }
    return name
  })
}
