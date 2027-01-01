// 읽기 일꾼. 파일 하나를 받아 글과 건을 돌려준다. 화면이 멈추지 않게 따로 돈다
import { extract } from './extract.js'
import { readExcel } from './excel.js'
import { summarize } from './summarize.js'
import { linesWord, readWord } from './word.js'
import { readMd } from '../마크다운/text.js'
import { check } from '../새로쓰기/make.js'
import { blank, cutPages, peek } from '../새로쓰기/page.js'
import { lines, trip } from '../새로쓰기/trip.js'
import { pages } from '../인쇄/pages.js'
import { checkXlsx, linesXlsx, settleOp } from '../엑셀/ops.js'
import { checkWord, settleWord } from '../워드/ops.js'

const OPS = { page: cutPages, peek, blank, check, trip, text: lines, print: pages, settle: settleOp, checkXlsx, settleWord, checkWord, textXlsx: linesXlsx, textWord: (_, q) => ({ lines: linesWord(new Uint8Array(q.buf)) }),
  pdf: async (_, q) => (await import('../PDF/build.js')).run(q) }

const ctx = new OffscreenCanvas(1, 1).getContext('2d')
globalThis.measureTextWidth = (font, text) => {
  ctx.font = font
  return ctx.measureText(text).width
}

let engine = null

onmessage = async (e) => {
  const q = e.data
  try {
    if (q.js) {
      engine = await import(/* @vite-ignore */ q.js)
      await engine.default({ module_or_path: q.mod })
      postMessage({ ready: 1 })
      return
    }
    if (q.op) {
      const r = await OPS[q.op](engine.HwpDocument, q)
      postMessage({ ok: 1, ...r }, r.bytes ? [r.bytes.buffer] : [])
      return
    }
    if (q.excel) return postMessage({ ok: 1, ...readExcel(new Uint8Array(q.buf)) })
    if (q.word) return postMessage({ ok: 1, ...readWord(new Uint8Array(q.buf)) })
    if (q.md) return postMessage({ ok: 1, ...readMd(new Uint8Array(q.buf)) })
    if (q.pdf) return postMessage({ ok: 1, ...await (await import('../PDF/read.js')).readPdf(new Uint8Array(q.buf)) })
    const d = new engine.HwpDocument(new Uint8Array(q.buf))
    try {
      postMessage({ ok: 1, ...summarize(extract(d)) })
    } finally {
      d.free()
    }
  } catch (x) {
    postMessage({ err: String(x?.message || x) })
  }
}
