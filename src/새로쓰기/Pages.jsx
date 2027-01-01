// 페이지 고르는 창. 고른 페이지만 새 파일로 연다
import { useCallback, useEffect, useRef, useState } from 'react'
import Dialog, { Tip } from '../공통/Dialog.jsx'
import { ask, hire } from '../읽기/pool.js'

// 한 페이지의 작은 그림. 보일 때 그린다
function Thumb({ n, draw }) {
  const box = useRef(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let alive = true
    let made = ''
    let seen = false
    const io = new IntersectionObserver((es) => {
      const was = seen
      seen = es.at(-1).isIntersecting
      if (!seen || was || made) return
      draw(n, () => alive && seen).then((svg) => {
        if (!svg || !alive || made) return
        made = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setUrl(made)
      })
    }, { rootMargin: '300px' })
    io.observe(box.current)
    return () => { alive = false; io.disconnect(); if (made) URL.revokeObjectURL(made) }
  }, [n, draw])
  return <span className="pic" ref={box}>{url && <img src={url} alt="" draggable={false} />}</span>
}

// load() = { bytes: 지금 내용, at: 보던 페이지 }. onPick(bytes, 고른 페이지들) = 새 파일로 연다
export default function Pages({ load, onPick, onClose }) {
  const [count, setCount] = useState(0)
  const [state, setState] = useState('여는 중')
  const [on, setOn] = useState(new Set())
  const [tip, setTip] = useState('')
  const [busy, setBusy] = useState(false)
  const last = useRef(-1) // Shift 로 이어 고를 때의 처음
  const bytes = useRef(null)
  const job = useRef(null) // 그림을 그리는 일꾼과 줄
  const list = useRef(null)
  const first = useRef(load)

  useEffect(() => {
    let alive = true
    let w = null
    ;(async () => {
      try {
        const got = await first.current()
        w = await hire()
        if (!alive) return w.terminate()
        const r = await ask(w, { op: 'peek', buf: got.bytes.slice().buffer }, 60000)
        if (!r.ok) throw new Error(r.err)
        if (!alive) return undefined
        bytes.current = got.bytes
        job.current = { w, line: Promise.resolve() }
        setCount(r.pages)
        if (r.pages === 1) setOn(new Set([0]))
        setState('')
        requestAnimationFrame(() => { // 보던 페이지가 보이게
          const li = list.current?.children[Math.min(got.at, r.pages - 1)]
          if (li) list.current.scrollTop = li.offsetTop - list.current.offsetTop - 16
        })
      } catch {
        if (alive) setState('페이지를 불러오지 못했습니다. 창을 닫고 다시 눌러 주세요')
      }
      return undefined
    })()
    return () => { alive = false; job.current = null; w?.terminate() }
  }, [])
  // 한 장씩 차례로. 그 사이 지나친 페이지는 건너뛴다
  const draw = useCallback((page, still) => {
    const j = job.current
    if (!j) return Promise.resolve('')
    const r = j.line.then(async () => (still() && job.current === j ? (await ask(j.w, { op: 'peek', page }, 20000)) : {})).then((x) => { if (x.dead) job.current = null; return x.svg || '' })
    j.line = r.catch(() => {})
    return r.catch(() => '')
  }, [])

  const click = (e, n) => {
    const next = new Set(on)
    if (e.shiftKey && last.current >= 0) for (let i = Math.min(last.current, n); i <= Math.max(last.current, n); i++) next.add(i)
    else if (!next.delete(n)) next.add(n)
    last.current = n
    setTip('')
    setOn(next)
  }
  const go = async () => {
    if (busy || !count) return
    if (!on.size) return setTip('페이지를 골라 주세요')
    setBusy(true)
    await onPick(bytes.current, [...on].sort((a, b) => a - b))
    setBusy(false)
  }
  return (
    <Dialog wide title="새 파일로 만들 페이지" onClose={onClose} onSubmit={go} busy={busy} foot={(
      <>
        <span className="cnt num">{count > 0 && (on.size ? `${count}페이지 중 ${on.size}장 고름` : `모두 ${count}페이지`)}</span>
        <button type="button" onClick={onClose} disabled={busy}>취소</button>
        <Tip text={tip}><button className="primary" disabled={busy}>{busy ? '여는 중' : '새 파일로 열기'}</button></Tip>
      </>
    )}>
      {state ? <p className="wait" role="status">{state}</p> : (
        <ul className="cards" ref={list}>
          {Array.from({ length: count }, (_, n) => (
            <li key={n}>
              <button type="button" aria-pressed={on.has(n)} aria-label={`${n + 1}페이지`} onClick={(e) => click(e, n)}>
                <Thumb n={n} draw={draw} />
                <span className="no num">{n + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
