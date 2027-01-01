// 여러 화면이 같이 쓰는 작은 부품
import { useEffect, useRef, useState } from 'react'

// 그림들(그림/*.png). 원본은 시안/아이콘_20261229 의 3번. 화살표만 선으로 그린다
const PIC = Object.fromEntries(Object.entries(import.meta.glob('./그림/*.png', { eager: true, import: 'default' })).map(([k, v]) => [k.slice(5, -4), v]))
const PATH = {
  left: 'M12 4l-6 6 6 6',
  right: 'M7.5 5l5 5-5 5',
  down: 'M5 7.5l5 5 5-5',
}
export function Icon({ name, size = PIC[name] ? 24 : 20, label }) {
  if (PIC[name]) return <img src={PIC[name]} width={size} height={size} className={name} alt={label || ''} draggable={false} />
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={name} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <path d={PATH[name]} />
    </svg>
  )
}

let show = () => {}
let timer = 0
export const toast = (t) => show(t)
export function Toast() {
  const [text, setText] = useState({ t: '' })
  const box = useRef(null)
  useEffect(() => {
    show = (t) => {
      setText({ t })
      clearTimeout(timer)
      timer = setTimeout(() => setText({ t: '' }), 3000)
    }
    return () => { show = () => {} }
  }, [])
  // 앱 창이 떠 있어도 그 위에 보이게 맨 위에 새로 띄운다
  useEffect(() => {
    if (box.current.matches(':popover-open')) box.current.hidePopover()
    if (text.t) box.current.showPopover()
  }, [text])
  return <div className="toast" role="status" popover="manual" ref={box}>{text.t}</div>
}
