// md 보기. 제목·표·목록을 모양대로 보여 준다
import { useEffect, useState } from 'react'
import { toHtml } from '../마크다운/html.js'
import { decode } from '../마크다운/text.js'

const why = (e) => (e.message === 'UNSUPPORTED' ? '글자를 읽을 수 없는 파일입니다. 메모장에서 열리는지 확인해 주세요' : '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요')

// doc = 고른 md(다른 문서를 보고 있으면 null). tick = 목록을 누른 횟수
export default function MdView({ doc, tick }) {
  const key = doc ? doc.file.key + '@' + doc.file.mtime : ''
  const [now, setNow] = useState({ key: '' }) // { key, html } 또는 { key, no: 못 연 까닭 }
  useEffect(() => {
    if (!key) return undefined
    let alive = true
    doc.file.h.getFile().then((f) => f.arrayBuffer()).then((b) => ({ html: toHtml(decode(new Uint8Array(b)).text) }))
      .catch((e) => ({ no: why(e) })).then((r) => { if (alive) setNow({ key, ...r }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  if (!doc) return null
  const say = now.key === key ? now.no : '여는 중'
  if (say) return <div className="cover" role="status">{say}</div>
  return <div className="md-view" key={key} tabIndex={0} role="region" aria-label="문서"><article className="md" dangerouslySetInnerHTML={{ __html: now.html }} /></div>
}
