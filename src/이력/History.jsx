// 문서 오른쪽의 이력 칸. 누르면 그때 것을 보여 준다
import { useEffect, useState } from 'react'
import { isExcel, isMd, isPdf, isWord } from '../공통/kind.js'
import { linesOf as linesMd } from '../마크다운/text.js'
import { desk } from '../새로쓰기/desk.js'
import { changes, near } from './diff.js'
import { versions, when } from './history.js'

const LOOK = 30 // 바뀐 곳까지 견주는 것은 최근 것부터 이만큼
const texts = new Map() // 남긴 것은 바뀌지 않으므로 한 번만 읽는다
async function linesOf(key, h) {
  if (!texts.has(key) && isMd(h.name)) texts.set(key, linesMd(new Uint8Array(await (await h.getFile()).arrayBuffer())))
  if (!texts.has(key)) texts.set(key, (await desk(isExcel(h.name) ? 'textXlsx' : isWord(h.name) ? 'textWord' : isPdf(h.name) ? 'pdf' : 'text', { what: 'text', buf: await (await h.getFile()).arrayBuffer() })).lines)
  return texts.get(key)
}

// file = { root, dir, name, key }, now = { h, mtime } 폴더에 있는 지금 파일
export default function History({ file, now, openName, onOpen, onClose }) {
  const [list, setList] = useState(null)
  const [fail, setFail] = useState(false)
  const [diff, setDiff] = useState({})
  const { root, dir, name, key } = file
  const { h, mtime } = now || {}
  const path = dir.join('/')

  useEffect(() => {
    let alive = true
    ;(async () => {
      const l = await versions(root, path ? path.split('/') : [], name).catch(() => null)
      if (!alive) return
      setFail(!l)
      setList(l || [])
      if (!l) return
      const all = [...(h ? [{ name: '', h, id: key + '@' + mtime }] : []), ...l.map((v) => ({ ...v, id: key + '/' + v.name }))].slice(0, LOOK + 1)
      for (let i = 0; i + 1 < all.length && alive; i++) {
        try {
          const [b, a] = [await linesOf(all[i].id, all[i].h), await linesOf(all[i + 1].id, all[i + 1].h)]
          if (alive) setDiff((d) => ({ ...d, [all[i].name]: changes(a, b) }))
        } catch { /* 못 견주면 시각만 보인다 */ }
      }
    })()
    return () => { alive = false }
  }, [root, path, name, key, h, mtime])

  const say = (n, first) => {
    const c = diff[n]
    if (first) return <span>처음</span>
    if (!c) return null
    if (!c.length) return <span>모양만 바뀜</span>
    return (
      <>
        {c.slice(0, 2).map((p) => near(...p)).map(([a, b], i) => <span key={i}>{a && <s>{a}</s>} {b}</span>)}
        {c.length > 2 && <span className="more">외 {c.length - 2}곳</span>}
      </>
    )
  }
  return (
    <aside className="hist" aria-label="이력">
      <div className="head"><h2>이력</h2><button onClick={onClose} aria-label="이력 닫기">×</button></div>
      <div className="scroll">
        <button className="ver" aria-pressed={!openName} onClick={() => onOpen(null)}><b>지금</b>{list?.length > 0 && say('', false)}</button>
        {list?.map((v, i) => (
          <button key={v.name} className="ver" aria-pressed={openName === v.name} onClick={() => onOpen(v)}><b>{when(v.at)}</b>{say(v.name, i === list.length - 1)}</button>
        ))}
        {list && !list.length && <p className="none">{fail ? '이력을 읽지 못했습니다' : '이력 없음'}</p>}
      </div>
    </aside>
  )
}
