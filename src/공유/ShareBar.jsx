// 공동작업 문서의 위 줄. 쓰는 대로 저장되므로, 방 연 사람의 [저장]은 내 폴더의 파일을 맞추는 것이다
import { useEffect } from 'react'
import More from '../문서/More.jsx'
import Where from '../문서/Where.jsx'
import PrintButton from '../인쇄/PrintButton.jsx'

// x = useShare 가 준 것, viewer = 문서가 든 화면, print = 마감이 지나 보기로 연 것의 인쇄, dirs = 있는 곳, onMail = [메일첨부](방 연 사람만)
export default function ShareBar({ x, dirs, viewer, print, onMail }) {
  const { s, busy } = x
  const { owner, place } = s
  const hwp = s.file.ext.startsWith('hwp')
  useEffect(() => { viewer.current?.onSave?.(x.keep) }) // 문서 화면의 Ctrl+S
  return (
    <>
      <Where dirs={dirs} name={owner ? place.target.name : s.file.name} />
      {owner ? <button onClick={onMail} disabled={busy}>메일첨부</button> : <button onClick={x.take} disabled={busy}>내 컴퓨터에 받기</button>}
      <PrintButton load={x.load} run={hwp ? undefined : print || ((ready) => viewer.current.print(ready))} />
      {owner && hwp && <More pdf={{ load: x.load, to: { fid: place.fid, dir: place.dir } }} />}
      <i className="ln" />
      {owner && !s.over && !s.lost && <button className="primary" onClick={x.keep} disabled={busy}>저장</button>}
    </>
  )
}
