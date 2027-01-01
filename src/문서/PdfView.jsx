// PDF 보기. 처음 PDF 를 누를 때 프로그램을 받는다. 찾는 말이 있으면 그 자리로 가서 표시한다
import { useEffect, useRef, useState } from 'react'

const why = (e) => (e.name === 'PasswordException' ? '암호가 걸린 PDF입니다' : e.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요' : 'PDF를 열지 못했습니다. 다른 프로그램에서 열리는지 확인해 주세요')

// doc = 고른 PDF(다른 문서를 보고 있으면 null). tick = 목록을 누른 횟수, find = 찾는 말들, tabs = 고치기로 가는 탭
export default function PdfView({ doc, tick, find, tabs }) {
  const key = doc ? doc.file.key + '@' + doc.file.mtime : ''
  const box = useRef(null)
  const view = useRef(null) // { viewer, seek }
  const words = useRef([])
  const [state, setState] = useState({ key: '' }) // { key, no: 못 연 까닭 }
  const [at, setAt] = useState({ page: 1, of: 0, zoom: 100 })
  const q = find.join('\n')
  words.current = find

  useEffect(() => {
    if (!key) return undefined
    let alive = true
    let end = () => {}
    ;(async () => {
      try {
        const [{ open }, { show }, file] = await Promise.all([import('../PDF/lib.js'), import('../PDF/show.js'), doc.file.h.getFile()])
        const task = open(new Uint8Array(await file.arrayBuffer()))
        end = () => { task.destroy().catch(() => {}) }
        const pdf = await task.promise
        if (!alive) return end()
        const v = show(box.current, pdf, (x) => { if (alive) setAt(x) })
        view.current = v
        end = () => { v.close().then(() => task.destroy()).catch(() => {}) }
        v.seek(words.current)
        setState({ key })
      } catch (e) {
        end()
        if (alive) setState({ key, no: why(e) })
      }
    })()
    return () => { alive = false; view.current = null; end() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])
  useEffect(() => { view.current?.seek(words.current) }, [q])

  if (!doc) return null
  const say = state.key === key ? state.no : '여는 중'
  return (
    <div className="pdf-view">
      <div className="tools num">
        {tabs}
        <span>{at.page} / {at.of}쪽</span>
        <span className="gap" />
        <button onClick={() => view.current?.zoom(-1)} aria-label="작게">−</button>
        <span className="pct">{at.zoom}%</span>
        <button onClick={() => view.current?.zoom(1)} aria-label="크게">+</button>
        <button onClick={() => view.current?.fit()}>폭 맞춤</button>
      </div>
      <div className="sheets" key={key + tick} ref={box} tabIndex={0} role="region" aria-label="문서"><div className="pdfViewer" /></div>
      {say && <div className="cover" role="status">{say}</div>}
    </div>
  )
}
