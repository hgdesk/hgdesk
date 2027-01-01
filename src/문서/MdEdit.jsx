// md 고치기. 왼쪽에 글을 쓰면 오른쪽에 모양이 보인다
import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
import { writing } from '../공통/field.js'
import { printMd } from '../인쇄/print.js'
import { toHtml } from '../마크다운/html.js'
import { decode, encode } from '../마크다운/text.js'
import { equal } from '../새로쓰기/file.js'
import { cleanName } from '../새로쓰기/save.js'
import { useKeep } from '../새로쓰기/useKeep.js'

// 내용 v = { o: 연 파일, text }
const load = (d) => ({ o: d.bytes.slice(), text: decode(d.bytes).text })
const patch = (d, { o, text }) => {
  const bytes = encode(o, text)
  return equal(d.bytes, bytes) ? null : { bytes }
}
const print = (d, ready) => printMd(decode(d.bytes).text, cleanName(d.target?.base || d.title), ready)

export default function MdEdit({ draft, tick, ref }) {
  const { id, v, state, change } = useKeep({ draft, tick, ref, load, patch, print })
  const box = useRef(null)
  const look = useRef(null)
  const late = useDeferredValue(v?.text || '')
  const html = useMemo(() => toHtml(late), [late])
  const open = !!v

  useEffect(() => {
    if (!open) return
    if (!writing()) box.current.focus()
    box.current.setSelectionRange(0, 0)
    box.current.scrollTop = 0
  }, [open, id])

  if (!id) return null
  if (!open) return <div className="cover" role="status">{state}</div>
  // 글을 내리면 모양도 같은 만큼 내린다
  const roll = (e) => {
    const [a, b] = [e.currentTarget, look.current]
    b.scrollTop = a.scrollTop / Math.max(1, a.scrollHeight - a.clientHeight) * (b.scrollHeight - b.clientHeight)
  }
  return (
    <div className="md-edit">
      <textarea key={id} ref={box} value={v.text} onChange={(e) => change({ o: v.o, text: e.target.value })} onScroll={roll} aria-label="글" spellCheck={false} />
      <div className="look" ref={look} tabIndex={0} role="region" aria-label="모양"><article className="md" dangerouslySetInnerHTML={{ __html: html }} /></div>
    </div>
  )
}
