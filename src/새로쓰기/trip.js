// 고쳐 저장해도 되는 문서인지 보고, 이력에서 견줄 글을 꺼낸다(일꾼 안에서 돈다)
const text = (d) => d.getTextFileUnicode().replace(/\\[rnt]|[\s"]/g, '')

// 고쳐 저장해도 되는 문서인지: 고치지 않고 꺼낸 것이 원래와 같은지 본다
export function trip(Doc, { buf, ext }) {
  const d = new Doc(new Uint8Array(buf))
  try {
    if (JSON.parse(d.convertToEditable()).converted) throw new Error('DIST')
    const out = ext === 'hwpx' ? d.exportHwpxWithReport() : d.exportHwpWithReport()
    const { count } = JSON.parse(out.contentLoss())
    const e = new Doc(out.takeBytes())
    out.free()
    try {
      return { loss: count > 0 || e.pageCount() !== d.pageCount() || text(e) !== text(d) }
    } finally {
      e.free()
    }
  } finally {
    d.free()
  }
}

export function lines(Doc, { buf }) {
  const d = new Doc(new Uint8Array(buf))
  try {
    const t = d.getTextFileUnicode()
    let s = t
    try { s = JSON.parse(t) } catch { /* 글 그대로 온 것 */ }
    return { lines: String(s?.text ?? s).split(/[\r\n]+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean) }
  } finally {
    d.free()
  }
}
