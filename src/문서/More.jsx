// 위 줄의 [더 보기]: 가끔 쓰는 것을 접어 둔다. 하나뿐이면 단추로 바로 보인다
import { useRef, useState } from 'react'
import Menu from '../공통/Menu.jsx'
import { Icon } from '../공통/ui.jsx'
import { usePdf } from '../PDF저장/usePdf.js'

// pdf = [PDF로 저장] { load, to }, cut = [페이지 골라 새 파일로] { run, off: 누를 수 없음 }. 없는 것은 비운다
export default function More({ pdf, cut }) {
  const { press, busy } = usePdf(pdf)
  const [at, setAt] = useState(null)
  const was = useRef(false) // 누르는 순간 열려 있었으면 닫기만 한다
  const items = [pdf && { name: 'PDF로 저장', run: press, off: busy }, cut && { name: '페이지 골라 새 파일로', ...cut }].filter(Boolean)
  const toggle = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(was.current ? null : { x: r.left, y: r.bottom + 6 })
    was.current = false
  }
  if (items.length < 2) return items.map((i) => <button key={i.name} onClick={i.run} disabled={i.off}>{i.name}</button>)
  return (
    <>
      <button className="more" aria-haspopup="menu" aria-expanded={!!at} onPointerDown={() => { was.current = !!at }} onClick={toggle}>더 보기<Icon name="down" size={16} /></button>
      {at && <Menu {...at} items={items} onClose={() => setAt(null)} />}
    </>
  )
}
