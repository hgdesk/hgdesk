// PDF 의 글자 수정(일꾼 안에서 돈다). 원래 글꼴에 든 글자는 그 글꼴로, 없는 글자는 나눔 글꼴로 쓴다
import fontkit from '@cantoo/fontkit'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { glyphs, pieces, rewrite } from './glyph.js'

const N = PDFName.of
const files = new Map() // 받아 둔 글꼴 { 이름: 약속 }
const fetchFont = (name) => {
  if (!files.has(name)) {
    files.set(name, fetch(`${self.location.origin}${import.meta.env?.BASE_URL ?? '/'}fonts/${name}.ttf`).then((r) => { if (!r.ok) throw new Error('FONT'); return r.arrayBuffer() }).catch(() => { files.delete(name); throw new Error('PDFFONT') }))
  }
  return files.get(name)
}
// 글꼴 이름은 한글이 깨진 채 적혀 있기도 하다
const readName = (s) => {
  const b = Uint8Array.from(s, (c) => c.charCodeAt(0) & 255)
  for (const k of ['utf-8', 'euc-kr']) try { return new TextDecoder(k, { fatal: true }).decode(b) } catch { /* 다음 방식으로 */ }
  return s
}
function like(name, tr) {
  const n = readName(name)
  const serif = /batang|myeong|myung|gungsuh|serif(?!.*sans)|times|roman|garamond|song|ming|바탕|명조|궁서/i.test(n) && !/sans/i.test(n)
  const bold = tr === 2 || /bold|heavy|black|extrab|굵은|견/i.test(n)
  return `Nanum${serif ? 'Myeongjo' : 'Gothic'}-${bold ? 'Bold' : 'Regular'}`
}

const boxOf = (p) => { const { x, y, width, height } = p.getCropBox(); return [x, y, x + width, y + height] }

// 문서 하나의 글자 수정. page(i) = 그 쪽의 조각들, swap(i, texts) = 조각 k 의 글을 to 로
// → { ends: 조각마다의 새 자리, times: 겹쳐 쓴 것까지 몇 번 바꿨는지 }
export function texter(doc) {
  const fonts = new Map()
  const pages = doc.getPages()
  const seen = new Map()
  const read = (i) => {
    if (!seen.has(i)) {
      const g = glyphs(pages[i], fonts)
      seen.set(i, { g, list: pieces(g.list, boxOf(pages[i])) })
    }
    return seen.get(i)
  }
  // 문서에서 실제로 쓰인 글자들. 글꼴에는 쓴 글자만 들어 있는 것이 보통이다
  const used = new Map()
  const count = new Set()
  const learn = (i) => {
    if (count.has(i)) return
    count.add(i)
    for (const { c, t, st } of read(i).g.list) {
      if (!used.has(st.f.key)) used.set(st.f.key, new Map())
      if (t && !used.get(st.f.key).has(t)) used.get(st.f.key).set(t, c)
    }
  }
  const ours = new Map() // 새로 넣은 나눔 글꼴
  return {
    page: (i) => read(i).list,
    async swap(i, texts) {
      const { g, list } = read(i)
      const changes = texts.map(({ k, was, to }) => {
        if (list[k]?.t !== was) throw new Error('PDFBAD')
        return { piece: list[k], text: to }
      })
      learn(i)
      const looks = (piece) => new Set(piece.at.filter(([x]) => x >= 0).map(([x]) => g.list[x].st))
      const lack = () => changes.flatMap(({ piece, text }) => [...looks(piece)].flatMap(({ f, tr }) => [...text].filter((c) => c !== ' ' && !used.get(f.key)?.has(c)).map((c) => [c, like(f.name, tr), f.name])))
      if (lack().length) for (let p = 0; p < pages.length; p++) learn(p)
      const need = lack()
      if (need.length) doc.registerFontkit(fontkit)
      for (const name of new Set(need.map((x) => x[1]))) if (!ours.has(name)) ours.set(name, { font: await doc.embedFont(await fetchFont(name), { subset: true }), at: new Map() })
      const no = need.find(([c, name]) => !ours.get(name).font.getCharacterSet().includes(c.codePointAt(0)))
      if (no) throw new Error('PDFCHAR' + no[0])
      const pick = new Map(need.map(([, name, from]) => [from, name]))
      const spare = (c, from) => {
        const o = ours.get(pick.get(from))
        if (!o.at.has(i)) o.at.set(i, pages[i].node.newFontDictionary('Hg', o.font.ref).decodeText())
        return { name: o.at.get(i), code: o.font.encodeText(c).asBytes(), w: o.font.widthOfTextAtSize(c, 1000) }
      }
      const { bytes, ends } = rewrite(g, changes, used, spare)
      pages[i].node.set(N('Contents'), doc.context.register(doc.context.flateStream(bytes)))
      return { ends, times: changes.map(({ piece }) => 1 + piece.twins.length) }
    },
  }
}

// 한 쪽의 조각들. 바꿀 글이 있으면 doc 에 바꿔 넣고 새 자리를 준다
export async function look(doc, i, texts) {
  const t = texter(doc)
  const list = t.page(i).map(({ t, box, size }, k) => ({ k, was: t, t, box, size }))
  if (!texts.length) return list
  const { ends } = await t.swap(i, texts)
  texts.forEach(({ k, to }, n) => { list[k] = { ...list[k], t: to, box: ends[n] } })
  return list
}
// 그 쪽만 든 PDF(미리 보기)
export async function single(doc, i) {
  const one = await PDFDocument.create({ updateMetadata: false })
  await doc.flush()
  one.addPage((await one.copyPages(doc, [i]))[0])
  return one.save({ updateFieldAppearances: false })
}
