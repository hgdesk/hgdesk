// 앱 안에서 뜨는 창. 모든 창과 확인창이 이 모양을 쓴다. 열린 동안 뒤 화면은 눌리지 않는다
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// busy = 일하는 중이라 닫을 수 없음. foot = 아래 줄(단추)
export default function Dialog({ title, onClose, onSubmit, busy, wide, mid, role, foot, children }) {
  const box = useRef(null)
  useLayoutEffect(() => { // 화면에서 빠지기 전에 닫아야 자판이 열기 전 자리로 돌아간다
    const d = box.current
    d.showModal()
    d.querySelector('[data-first]')?.focus()
    return () => d.close()
  }, [])
  const shut = () => { if (!busy) onClose() }
  return createPortal( // 부른 자리의 모양을 물려받지 않게 화면 맨 바깥에 둔다
    <dialog ref={box} role={role} className={wide ? 'dlg wide' : mid ? 'dlg mid' : 'dlg'} aria-label={title} onCancel={(e) => { if (e.target === box.current) { e.preventDefault(); shut() } }} onClose={(e) => { if (e.target === box.current) onClose() }}
      onPointerDown={(e) => { if (e.target === box.current) shut() }}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit?.(e) }} noValidate>
        <h2>{title}</h2>
        {children && <div className="body">{children}</div>}
        <div className="act">{foot}</div>
      </form>
    </dialog>, document.body)
}

let open = null
// 확인창. 눌러서 정할 때까지 기다린다 → true 또는 false. { title: 묻는 말, text: 알릴 것, yes: 하는 단추, no: 그만두는 단추, danger: 되돌릴 수 없는 일 }
export const sure = (q) => (open ? open(q) : Promise.resolve(false))
export function Sure() {
  const [q, setQ] = useState(null)
  const now = useRef(null)
  useEffect(() => {
    open = (x) => {
      if (now.current) return Promise.resolve(false) // 두 번 눌러도 창은 하나
      return new Promise((done) => { now.current = done; setQ(x) })
    }
    return () => { open = null }
  }, [])
  const end = (v) => {
    const done = now.current
    now.current = null
    setQ(null)
    done?.(v)
  }
  if (!q) return null
  return (
    <Dialog role="alertdialog" title={q.title} onClose={() => end(false)} onSubmit={() => end(true)}
      foot={<><button type="button" onClick={() => end(false)} {...(q.danger ? { 'data-first': '' } : {})}>{q.no || '취소'}</button><button className={q.danger ? 'danger' : 'primary'} {...(q.danger ? {} : { 'data-first': '' })}>{q.yes}</button></>}>
      {q.text && <p>{q.text}</p>}
    </Dialog>
  )
}

// 고칠 자리 바로 곁에 뜨는 말풍선. 꼬리가 그 자리를 가리킨다
export function Tip({ text, children }) {
  return <span className="tipped">{children}{text && <span className="tip" role="alert">{text}</span>}</span>
}
