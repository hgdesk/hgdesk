// PDF 글자 수정: 글을 누르면 그 자리에서 고친다. 고친 쪽은 저장될 모습 그대로 다시 그린다
import { useEffect, useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'

const WIDE = 900 // 한 쪽을 그리는 폭

// 한 쪽. shot(p, 바꾼 글) → { page: pdf.js 의 쪽, list: 글 조각들 }
function Sheet({ p, no, mine, shot, onChange }) {
  const box = useRef(null)
  const pic = useRef(null)
  const [near, setNear] = useState(false) // 화면 가까이 왔는지
  const [now, setNow] = useState(null) // { w, h, list: [{ k, was, t, 자리와 크기(%) }] }
  const [bad, setBad] = useState('')
  const [on, setOn] = useState(null) // 고치는 조각 { k, at: 커서 자리 }
  const [tip, setTip] = useState('')
  const [busy, setBusy] = useState(false)
  const sig = JSON.stringify(mine)

  useEffect(() => {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect() } }, { root: box.current.parentElement, rootMargin: '900px' })
    io.observe(box.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!near) return undefined
    let alive = true
    let task = null
    ;(async () => {
      try {
        const { page, list } = await shot(p, mine)
        const at = (scale) => page.getViewport({ scale, rotation: (page.rotate + p.r) % 360 })
        const one = at(1)
        const viewport = at(WIDE * devicePixelRatio / one.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        if (!alive) return
        task = page.render({ canvas, viewport })
        await task.promise
        if (!alive) return
        pic.current.replaceChildren(canvas)
        setNow({
          w: one.width, h: one.height,
          list: list.map((x) => {
            const c = x.box.map(([a, b]) => one.convertToViewportPoint(a, b))
            const [l, r] = [Math.min(...c.map((q) => q[0])), Math.max(...c.map((q) => q[0]))]
            const [t, b] = [Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[1]))]
            return { ...x, style: { left: l / one.width * 100 + '%', top: t / one.height * 100 + '%', width: (r - l) / one.width * 100 + '%', height: (b - t) / one.height * 100 + '%' }, font: x.size / one.width * 100 + 'cqw' }
          }),
        })
        setBad('')
      } catch { if (alive) setBad('이 쪽은 열지 못했습니다') }
    })()
    return () => { alive = false; task?.cancel() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, sig, p.r, shot])

  const close = () => { setOn(null); setTip('') }
  const put = async (x, to) => {
    if (busy) return
    if (to === x.t) return close()
    const next = [...mine.filter((t) => t.k !== x.k), ...(to === x.was ? [] : [{ s: p.s, i: p.i, k: x.k, was: x.was, to }])].sort((a, b) => a.k - b.k)
    setBusy(true)
    try {
      await shot(p, next) // 넣을 수 있는 글자인지 여기서 안다
      onChange(p, next)
      close()
    } catch (e) {
      if (e.message.startsWith('PDFCHAR')) setTip(`「${e.message.slice(7)}」 대신 다른 글자를 입력해 주세요`)
      else if (e.message === 'PDFFONT') setTip('인터넷 연결을 확인하고 다시 Enter를 눌러 주세요')
      else { close(); toast('이 글은 바꾸지 못했습니다') }
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="sheet1" ref={box} style={{ aspectRatio: now ? `${now.w} / ${now.h}` : '1 / 1.414' }} aria-label={`${no}쪽`} aria-busy={busy || !now}>
      <div className="pic" ref={pic} />
      {now?.list.map((x) => (on?.k === x.k ? (
        <span key={x.k} className="fix" style={{ ...x.style, fontSize: x.font }}>
          <input defaultValue={x.t} aria-label="바꿀 글" autoFocus spellCheck={false} readOnly={busy}
            style={{ width: `calc(100% + ${Math.max(4, x.t.length * 0.3)}em)` }}
            ref={(el) => { if (el && !el.dataset.set) { el.dataset.set = 1; el.setSelectionRange(on.at, on.at) } }}
            onChange={() => setTip('')} onBlur={(e) => { if (!tip) put(x, e.target.value) }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') { e.preventDefault(); put(x, e.target.value) }
              if (e.key === 'Escape') { e.stopPropagation(); close() }
            }} />
          {tip && <span className="tip" role="alert">{tip}</span>}
        </span>
      ) : (
        <button key={x.k} className={x.t === x.was ? 'bit' : 'bit new'} style={x.style} aria-label={x.t || '지운 글'}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip(''); setOn({ k: x.k, at: e.detail ? Math.round((e.clientX - r.left) / r.width * x.t.length) : x.t.length }) }} />
      )))}
      {(bad || (now && !now.list.length)) && <span className="none">{bad || '바꿀 수 있는 글자가 없는 쪽입니다'}</span>}
    </li>
  )
}

export default function PdfText({ pages, texts, shot, onChange }) {
  return (
    <ul className="sheets1">
      {pages.map((p, k) => <Sheet key={p.id} p={p} no={k + 1} mine={texts.filter((t) => t.s === p.s && t.i === p.i)} shot={shot} onChange={onChange} />)}
    </ul>
  )
}
