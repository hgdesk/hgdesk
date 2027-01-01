// 오른쪽 단추로 여는 작은 차림표. 바깥을 누르거나 Esc, 다른 창으로 가면 닫힌다
import { useEffect, useLayoutEffect, useRef } from 'react'

// items = [{ name, key: 옆에 흐리게 보일 글, run, off: 누를 수 없음 }]
export default function Menu({ x, y, items, onClose }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    const m = box.current
    m.showPopover()
    const r = m.getBoundingClientRect()
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'
    m.style.top = Math.max(4, y + r.height > innerHeight - 4 ? y - r.height : y) + 'px'
    m.querySelector('button:enabled')?.focus({ preventScroll: true })
  }, [x, y])
  useEffect(() => {
    window.addEventListener('blur', onClose)
    return () => window.removeEventListener('blur', onClose)
  }, [onClose])
  const move = (e) => {
    const all = [...box.current.querySelectorAll('button:enabled')]
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus()
  }
  return (
    <div className="menu" role="menu" popover="auto" ref={box} onKeyDown={move} onToggle={(e) => { if (e.newState === 'closed') onClose() }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((i) => (
        <button key={i.name} role="menuitem" disabled={i.off} onClick={() => { box.current.hidePopover(); i.run() }}><span>{i.name}</span>{i.key && <span className="k">{i.key}</span>}</button>
      ))}
    </div>
  )
}
