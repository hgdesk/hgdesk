// 쪽 수정한 PDF 를 만든다(일꾼 안에서 돈다). 첫 파일을 바탕으로 쪽을 다시 줄 세우므로 책갈피·양식 칸이 남는다
// 지운 쪽은 보이지 않게만 하지 않고 파일에서 완전히 뺀다
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFNull, PDFRef, PDFStream } from '@cantoo/pdf-lib'
import { marksOf, setMarks } from './marks.js'
import { pageLines } from './read.js'
import { look, single, texter } from './text.js'

const N = PDFName.of
const FROM_TREE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'].map(N)

async function load(bytes) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false, preserveXFA: true })
  } catch (e) {
    throw new Error(e.name === 'EncryptedPDFError' || /encrypt/i.test(e.message) ? 'PDFLOCK' : 'PDFBAD', { cause: e })
  }
}

// 묶음에서 물려받던 것을 쪽마다 적어 둔다. 그래야 자리를 옮겨도 모양이 같다
function settle(p) {
  for (const k of FROM_TREE) {
    const v = p.node.get(k) || p.node.getInheritableAttribute(k)
    if (v) p.node.set(k, v)
  }
}

// 지울 쪽과 거기 놓인 양식 칸을 없앤다
function drop(doc, gone) {
  if (!gone.length) return
  const c = doc.context
  for (const p of gone) {
    const notes = p.node.lookupMaybe(N('Annots'), PDFArray)?.asArray() || []
    notes.forEach((r) => { if (r instanceof PDFRef) c.delete(r) })
    c.delete(p.ref)
  }
  const form = doc.catalog.lookupMaybe(N('AcroForm'), PDFDict)
  const seen = new Set()
  const alive = (r) => {
    const f = c.lookup(r)
    if (!(f instanceof PDFDict) || seen.has(f)) return false
    seen.add(f)
    const kids = f.lookupMaybe(N('Kids'), PDFArray)
    if (!kids) return true
    const left = kids.asArray().filter(alive)
    if (left.length) f.set(N('Kids'), c.obj(left))
    else if (r instanceof PDFRef) c.delete(r)
    return left.length > 0
  }
  const fields = form?.lookupMaybe(N('Fields'), PDFArray)
  if (fields) form.set(N('Fields'), c.obj(fields.asArray().filter(alive)))
  doc.catalog.delete(N('StructTreeRoot')) // 화면 읽기용 표에 지운 쪽의 글이 남을 수 있다
  doc.catalog.delete(N('MarkInfo'))
}

// 어디서도 쓰지 않는 것을 파일에서 빼고, 지운 쪽을 가리키던 것(링크·책갈피)은 비운다
function sweep(doc) {
  const c = doc.context
  const lost = (v) => v instanceof PDFRef && !c.lookup(v)
  const seen = new Set()
  const todo = Object.values(c.trailerInfo).filter(Boolean)
  while (todo.length) {
    const x = todo.pop()
    if (x instanceof PDFRef) {
      if (seen.has(x)) continue
      seen.add(x)
      const o = c.lookup(x)
      if (o) todo.push(o)
    } else if (x instanceof PDFStream) todo.push(x.dict)
    else if (x instanceof PDFDict) {
      for (const [k, v] of x.entries()) if (lost(v)) x.delete(k); else todo.push(v)
    } else if (x instanceof PDFArray) x.asArray().forEach((v, i) => { if (lost(v)) x.set(i, PDFNull); else todo.push(v) })
  }
  for (const [ref] of c.enumerateIndirectObjects()) if (!seen.has(ref)) c.delete(ref)
}

// 바꾼 글 [{ s, i, k: 몇 번째 조각, was: 원래 글, to: 새 글 }] 가운데 한 파일 것을 쪽마다 모은다
const ofPage = (texts, s, i) => texts.filter((t) => t.s === s && t.i === i)

// srcs = 파일들의 내용, pages = [{ s: 몇 번째 파일, i: 그 안의 쪽, r: 더 돌린 각도 }], texts = 바꾼 글
// marks = 넣을 표시 [{ s, i, kind, … }], cut = 없앨 표시 [{ s, i, n: 몇 번째 주석 }], pics = 도장 그림(marks.js)
// told = 글을 바꾼 쪽마다 [원래 글, 새 글, 몇 번] 을, noted = 표시를 고친 쪽마다 있어야 할 표시를 적어 둘 곳
async function make(srcs, pages, { texts = [], marks = [], cut = [], pics = [] } = {}, told = new Map(), noted = new Map()) {
  const at = new Map() // 파일-쪽 → 새 문서의 쪽
  let base = null
  for (const [s, bytes] of srcs.entries()) {
    const use = [...new Set(pages.filter((p) => p.s === s).map((p) => p.i))].sort((a, b) => a - b)
    if (s && !use.length) continue
    const doc = await load(bytes)
    const all = doc.getPages()
    all.forEach(settle)
    const t = texter(doc)
    const embedded = new Map()
    for (const i of use) {
      const mine = ofPage(texts, s, i)
      if (mine.length) {
        const { times } = await t.swap(i, mine)
        told.set(s + '-' + i, mine.map(({ was, to }, k) => [was, to, times[k]]))
      }
      const [put, gone] = [ofPage(marks, s, i), ofPage(cut, s, i).map((x) => x.n)]
      if (put.length || gone.length) {
        noted.set(s + '-' + i, [...marksOf(all[i]).filter((m) => !gone.includes(m.n)), ...put].map(brief))
        await setMarks(all[i], { cut: gone, marks: put }, pics, embedded)
      }
    }
    drop(doc, all.filter((_, i) => !use.includes(i)))
    if (!s) base = doc
    const got = s ? await base.copyPages(doc, use) : use.map((i) => all[i])
    use.forEach((i, k) => at.set(s + '-' + i, got[k]))
  }
  await base.flush()
  const c = base.context
  const tree = c.nextRef()
  const kids = pages.map((p) => {
    const x = at.get(p.s + '-' + p.i)
    if (p.r) x.setRotation(degrees((x.getRotation().angle + p.r) % 360))
    x.node.set(N('Parent'), tree)
    return x.ref
  })
  c.assign(tree, c.obj({ Type: 'Pages', Count: kids.length, Kids: kids }))
  base.catalog.set(N('Pages'), tree)
  base.catalog.delete(N('PageLabels')) // 옛 순서의 쪽 이름
  sweep(base)
  return base.save({ addDefaultPage: false, updateFieldAppearances: false })
}

const brief = ({ kind, text }) => kind + ' ' + (text || '')
// 만든 것을 다시 열어, 쪽마다 글·크기·방향이 원래 쪽과 같은지 본다. 글을 바꾼 쪽은 바꾼 글자만 달라졌는지, 표시를 고친 쪽은 있어야 할 표시가 다 있는지 본다
async function check(srcs, pages, bytes, told = new Map(), noted = new Map()) {
  const from = await Promise.all(srcs.map((b) => pageLines(b)))
  const { pages: out } = await pageLines(bytes)
  const say = (p, r = 0) => JSON.stringify([p.lines, p.view, (p.rotate + r) % 360])
  const bare = (t) => t.normalize('NFC').replace(/\s/g, '')
  const letters = (p) => bare(p.lines.map((l) => l.t).join(''))
  const good = (p, k) => {
    const a = from[p.s].pages[p.i]
    const mine = told.get(p.s + '-' + p.i)
    if (!mine) return say(a, p.r) === say(out[k])
    const n = new Map() // 글자마다의 차이. 모두 0 이어야 한다
    const add = (l, by) => { for (const c of l) n.set(c, (n.get(c) || 0) + by) }
    add(letters(out[k]), 1)
    add(letters(a), -1)
    for (const [was, to, times] of mine) {
      add(bare(was), times)
      add(bare(to), -times)
    }
    return [...n.values()].every((x) => !x) && say({ ...a, lines: 0 }, p.r) === say({ ...out[k], lines: 0 })
  }
  if (out.length !== pages.length || !pages.every(good)) throw new Error('PDFBAD')
  if (!noted.size) return
  const now = (await load(bytes)).getPages()
  if (!pages.every((p, k) => { const m = noted.get(p.s + '-' + p.i); return !m || JSON.stringify(m) === JSON.stringify(marksOf(now[k]).map(brief)) })) throw new Error('PDFBAD')
}

const JOBS = {
  // 고칠 수 있는 파일인지. 그대로 한 번 만들어 본다. sign = 전자 서명이 들어 있음
  async look({ buf }) {
    const bytes = new Uint8Array(buf)
    const doc = await load(bytes)
    const sign = doc.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFDict && o.has(N('ByteRange')))
    const pages = doc.getPages().map((_, i) => ({ s: 0, i, r: 0 }))
    await check([bytes], pages, await make([bytes], pages))
    return { sign, n: pages.length }
  },
  async build({ srcs, pages, ...edits }) {
    const told = new Map()
    const noted = new Map()
    const bytes = await make(srcs, pages, edits, told, noted)
    await check(srcs, pages, bytes, told, noted)
    return { bytes }
  },
  // 한 쪽의 글 조각들(list)과 이미 있는 표시(notes). 고친 것이 있으면 고친 모습도(그 쪽만 든 PDF)
  async page({ buf, i, texts = [], marks = [], cut = [], pics = [] }) {
    const doc = await load(new Uint8Array(buf))
    const page = doc.getPages()[i]
    const notes = marksOf(page)
    const list = await look(doc, i, texts)
    if (!texts.length && !marks.length && !cut.length) return { list, notes }
    await setMarks(page, { cut: cut.map((x) => x.n), marks }, pics)
    return { list, notes, bytes: await single(doc, i) }
  },
  // 이력에서 견줄 줄들
  text: async ({ buf }) => ({ lines: (await pageLines(new Uint8Array(buf))).pages.flatMap((p) => p.lines.map((l) => l.t)) }),
}
export const run = (q) => JOBS[q.what](q)
