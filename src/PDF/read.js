// 읽기 일꾼에서 도는 PDF 읽기
import { findBiz, findDate } from '../읽기/facts.js'
import { open } from './lib.js'
import { linesOf, titleOf } from './page.js'

const TEXT = 1e6 // 찾기에 쓰는 글은 여기까지
const TIME = 12000 // 아주 긴 PDF 는 이만큼만 읽고 앞부분으로 찾는다

async function load(bytes) {
  const task = open(bytes)
  try {
    return { task, doc: await task.promise }
  } catch (e) {
    await task.destroy().catch(() => {})
    throw new Error(e.name === 'PasswordException' ? '암호' : '깨짐', { cause: e })
  }
}

// 쪽마다의 줄들
export async function pageLines(bytes, stop = () => false) {
  const { task, doc } = await load(bytes)
  try {
    const pages = []
    for (let i = 1; i <= doc.numPages && !stop(pages); i++) {
      const p = await doc.getPage(i)
      pages.push({ lines: linesOf((await p.getTextContent()).items), view: p.view, rotate: p.rotate })
      p.cleanup()
    }
    return { n: doc.numPages, pages }
  } finally {
    await task.destroy()
  }
}

export async function readPdf(bytes) {
  const end = Date.now() + TIME
  let size = 0
  const { n, pages } = await pageLines(bytes, (l) => {
    size += (l.at(-1)?.lines || []).reduce((s, x) => s + x.t.length, 0)
    return Date.now() > end || size > TEXT
  })
  const lines = pages.flatMap((p) => p.lines.map((l) => l.t))
  const head = (pages[0]?.lines || []).map((l) => l.t)
  return {
    pages: n,
    items: [{
      n: 1, of: 1, pg: 1, at: null, lab: [], k: '', ht: '', lt: '', sub: '', title: titleOf(pages[0]?.lines || []),
      date: findDate(head, true), biz: findBiz(head), won: 0, text: lines.join('\n').slice(0, TEXT),
    }],
  }
}
