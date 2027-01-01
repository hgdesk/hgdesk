// PDF 표시: 글을 끌어 형광펜과 밑줄을 긋고, 누른 자리에 메모를, 보던 쪽에 도장을 놓는다
// 새로 한 것은 쪽 그림 위에 덧그려 보여 준다. 저장하면 PDF 의 주석이 된다(../PDF/marks.js)
import { useEffect, useRef, useState } from 'react'
import { MEMO, quadOf } from '../PDF/marks.js'
import { corners, rectsIn } from '../PDF/pick.js'
import { addStamp, bytesOf, forget, stamps } from '../PDF/stamps.js'
import { toast } from '../공통/ui.jsx'

const WIDE = 900 // 100% 일 때 한 쪽의 폭
const ZOOMS = [50, 75, 100, 125, 150, 200]
const COLORS = [['노랑', '#FFE666'], ['초록', '#B9EFB0'], ['분홍', '#FFC4D6'], ['파랑', '#BFE0FF']]
const RED = '#D62828'
const STAMP = 62 // 처음 놓는 도장의 폭(포인트, 22mm)
const pct = (a, b) => a / b * 100 + '%'
const minmax = (v, a, b) => Math.max(a, Math.min(v, b))
const dayText = (d) => { const t = new Date(d); return d && !Number.isNaN(+t) ? `${t.getFullYear()}. ${t.getMonth() + 1}. ${t.getDate()}.` : '' }
const MemoIcon = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 1h18v13H9.5L4 18.5V14H1z" fill="#FFC93C" stroke="#D69E00" /><path d="M4.5 5h11M4.5 8h11M4.5 11H11" stroke="#4A3600" strokeWidth="1.4" /></svg>

// 보이는 쪽의 좌표로 바꾼 네모 { l, t, r, b }
function boxOf(one, pts) {
  const v = []
  for (let i = 0; i < pts.length; i += 2) v.push(one.convertToViewportPoint(pts[i], pts[i + 1]))
  return { l: Math.min(...v.map((q) => q[0])), t: Math.min(...v.map((q) => q[1])), r: Math.max(...v.map((q) => q[0])), b: Math.max(...v.map((q) => q[1])) }
}
// 표시가 보이는 네모. 메모는 쪽을 돌려도 똑바로 선다
function spot(one, m) {
  if (m.kind === 'memo') { const [x, y] = one.convertToViewportPoint(...m.at); return { l: x, t: y, r: x + MEMO, b: y + MEMO } }
  return boxOf(one, m.kind === 'stamp' && m.at ? quadOf(m.at, m.w, m.h, m.r) : m.quads?.length ? m.quads.flat() : [m.rect[0], m.rect[1], m.rect[2], m.rect[3], m.rect[0], m.rect[3], m.rect[2], m.rect[1]])
}

// 한 쪽. items = 이 쪽에 새로 한 표시, cut = 지운 것, on = 고른 표시의 이름
function Sheet({ p, no, zoom, items, cut, texts, pics, shot, tool, color, on, setOn, edit, reg }) {
  const li = useRef(null)
  const pic = useRef(null)
  const words = useRef(null)
  const laid = useRef('') // 글을 얹은 모습
  const typing = useRef('')
  const [near, setNear] = useState(false)
  const [now, setNow] = useState(null) // { one: 100% 로 본 쪽, notes: 파일에 있던 표시, bare: 글자가 없는 쪽 }
  const [bad, setBad] = useState('')
  const [fresh, setFresh] = useState(null) // 아직 아무것도 안 쓴 새 메모
  const [drag, setDrag] = useState(null) // 끄는 도장, 글자 없는 쪽에서 긋는 네모
  const sig = JSON.stringify([cut.map((x) => x.n), texts, p.r, zoom])

  useEffect(() => {
    const io = new IntersectionObserver((es) => setNear(es.at(-1).isIntersecting), { root: li.current.parentElement, rootMargin: '900px' })
    io.observe(li.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!near) { // 멀어진 쪽의 그림은 놓아준다. 글은 그대로 둔다(끌어 고르는 중일 수 있다)
      pic.current.replaceChildren()
      return undefined
    }
    let alive = true
    let task = null
    ;(async () => {
      try {
        const [{ page, notes }, { TextLayerBuilder }] = await Promise.all([shot(p, { texts, marks: [], cut }), import('../PDF/show.js')])
        const at = (scale) => page.getViewport({ scale, rotation: (page.rotate + p.r) % 360 })
        const one = at(1)
        const viewport = at(WIDE * zoom / 100 * devicePixelRatio / one.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        if (!alive) return
        task = page.render({ canvas, viewport })
        const layer = laid.current === sig ? null : new TextLayerBuilder({ pdfPage: page })
        await Promise.all([task.promise, layer?.render({ viewport: at(WIDE * zoom / 100 / one.width) })])
        if (!alive) return
        pic.current.replaceChildren(canvas)
        setBad('')
        if (!layer) return
        laid.current = sig
        words.current.replaceChildren(layer.div)
        setNow({ one, notes, r: (page.rotate + p.r) % 360, bare: !layer.div.querySelector('span:not(:empty)') })
      } catch { if (alive) setBad('이 쪽은 열지 못했습니다') }
    })()
    return () => { alive = false; task?.cancel() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, sig, shot])

  const one = now?.one
  const scale = one ? WIDE * zoom / 100 / one.width : 1
  const notes = (now?.notes || []).filter((x) => !cut.some((c) => c.n === x.n)).map((x) => ({ ...x, id: 'n' + x.n, at: x.kind === 'memo' ? [x.rect[0], x.rect[3]] : null }))
  const all = [...notes, ...items]
  const pdfAt = (x, y) => one.convertToPdfPoint(x, y)
  const viewAt = (e) => { const b = li.current.getBoundingClientRect(); return [(e.clientX - b.left) / scale, (e.clientY - b.top) / scale] }
  const make = (more) => ({ id: crypto.randomUUID(), s: p.s, i: p.i, day: new Date().toISOString(), ...more })
  const ink = (list) => make({ kind: tool, color: tool === 'hi' ? color : RED, quads: list.map((q) => q.flatMap(([x, y]) => pdfAt(x, y))) })
  // 부모가 부른다: 고른 글에 긋기, 도장 놓기, 지우기
  const does = {
    li,
    pick: (range) => {
      if (!one || !words.current) return null
      const b = li.current.getBoundingClientRect()
      const list = corners(rectsIn(range, words.current).map((q) => ({ a: q.a, l: (q.l - b.left) / scale, r: (q.r - b.left) / scale, t: (q.t - b.top) / scale, b: (q.b - b.top) / scale })))
      return list.length ? ink(list) : null
    },
    stamp: (x, mid) => {
      if (!one) return null
      const w = Math.min(STAMP, one.width / 2)
      const h = w * x.h / x.w
      const t = (mid - li.current.getBoundingClientRect().top) / scale
      return make({ kind: 'stamp', pic: x.id, w, h, r: now.r, at: pdfAt((one.width - w) / 2, minmax(t - h / 2, 0, Math.max(0, one.height - h))) })
    },
    drop: (id) => {
      const m = all.find((x) => x.id === id)
      if (!m) return
      edit((v) => (m.n === undefined ? { marks: v.marks.filter((x) => x.id !== id) } : { cut: [...v.cut, { s: p.s, i: p.i, n: m.n }] }))
      setOn(null)
    },
  }
  useEffect(() => { reg.current.set(p.id, does) })

  const sel = on ? all.find((x) => x.id === on || (x.from !== undefined && 'n' + x.from === on)) : null
  const memo = fresh || (sel?.kind === 'memo' ? sel : null)
  useEffect(() => {
    typing.current = ''
    setFresh((m) => (m?.id === on ? m : null)) // 아무것도 안 쓰고 떠난 새 메모
  }, [on])
  const write = (text) => {
    const day = new Date().toISOString()
    const same = typing.current === on // 이어서 치는 글은 [실행 취소] 한 번에 되돌린다
    typing.current = on
    if (fresh) {
      if (!text.trim()) return
      edit((v) => ({ marks: [...v.marks, { ...fresh, text, day }] }))
      setFresh(null)
    } else if (memo.n !== undefined) { // 파일에 있던 메모는 지우고 새로 넣는다
      edit((v) => ({ cut: [...v.cut, { s: p.s, i: p.i, n: memo.n }], marks: [...v.marks, make({ kind: 'memo', from: memo.n, at: memo.at, text })] }))
    } else edit((v) => ({ marks: v.marks.map((x) => (x.id === memo.id ? { ...x, text, day } : x)) }), same)
  }

  const down = (e) => {
    if (e.button || !one) return
    const from = viewAt(e)
    const box = (q) => { const [x, y] = viewAt(q); return { l: minmax(Math.min(from[0], x), 0, one.width), r: minmax(Math.max(from[0], x), 0, one.width), t: minmax(Math.min(from[1], y), 0, one.height), b: minmax(Math.max(from[1], y), 0, one.height) } }
    const draw = now.bare && (tool === 'hi' || tool === 'line') // 스캔한 쪽은 고를 글이 없어 네모로 긋는다
    if (draw) e.preventDefault()
    const move = (q) => { if (draw) setDrag({ box: box(q) }) }
    const up = (q) => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      setDrag(null)
      const b = box(q)
      if (Math.hypot(q.clientX - e.clientX, q.clientY - e.clientY) > 4) {
        if (draw && b.r - b.l > 3 && b.b - b.t > 3) edit((v) => ({ marks: [...v.marks, ink(corners([{ ...b, a: 0 }]))] }))
        return
      }
      if (!getSelection().isCollapsed) return // 두 번 눌러 낱말을 골랐다
      const [x, y] = from
      if (tool === 'memo') {
        const m = make({ kind: 'memo', text: '', at: pdfAt(minmax(x - MEMO / 2, 0, one.width - MEMO), minmax(y - MEMO / 2, 0, one.height - MEMO)) })
        setFresh(m)
        return setOn(p.id, m.id)
      }
      const hit = all.findLast((m) => { const b = spot(one, m); return x >= b.l - 1 && x <= b.r + 1 && y >= b.t - 1 && y <= b.b + 1 })
      setOn(hit ? p.id : null, hit?.id)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }
  // 도장을 끌어 옮기거나(k = -1) 모서리 k 를 끌어 키운다. 맞은편 모서리는 그대로 있다
  const pull = (e, m, k = -1) => {
    if (e.button) return
    e.preventDefault()
    e.stopPropagation()
    const [x0, y0] = viewAt(e)
    const q = quadOf(m.at, m.w, m.h, m.r)
    const b = spot(one, m)
    const far = [3, 2, 1, 0][k]
    const act = (x) => {
      const [vx, vy] = viewAt(x)
      if (k < 0) {
        const [dx, dy] = [minmax(vx - x0, -b.l, one.width - b.r), minmax(vy - y0, -b.t, one.height - b.b)]
        const [[ax, ay], [bx, by]] = [pdfAt(0, 0), pdfAt(dx, dy)]
        return { ...m, at: [m.at[0] + bx - ax, m.at[1] + by - ay] }
      }
      const [o, c] = [far, k].map((n) => one.convertToViewportPoint(q[n * 2], q[n * 2 + 1]))
      const d = [c[0] - o[0], c[1] - o[1]]
      const size = ((vx - o[0]) * d[0] + (vy - o[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)
      const s = minmax(size, 12 / Math.min(m.w, m.h), Math.min(one.width / (b.r - b.l), one.height / (b.b - b.t)))
      const fix = [q[far * 2], q[far * 2 + 1]]
      return { ...m, w: m.w * s, h: m.h * s, at: [fix[0] + (m.at[0] - fix[0]) * s, fix[1] + (m.at[1] - fix[1]) * s] }
    }
    const move = (x) => setDrag({ stamp: act(x) })
    const up = (x) => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      setDrag(null)
      if (Math.hypot(x.clientX - e.clientX, x.clientY - e.clientY) > 2) { const next = act(x); edit((v) => ({ marks: v.marks.map((o) => (o.id === m.id ? next : o)) })) }
    }
    setOn(p.id, m.id)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }

  const shown = items.map((m) => (drag?.stamp?.id === m.id ? drag.stamp : m))
  const at = (b) => ({ left: pct(b.l, one.width), top: pct(b.t, one.height), width: pct(b.r - b.l, one.width), height: pct(b.b - b.t, one.height) })
  const line = (m) => m.quads.map((q, n) => {
    const v = [0, 2, 6, 4].map((k) => one.convertToViewportPoint(q[k], q[k + 1]))
    return m.kind === 'hi' ? <polygon key={m.id + n} points={v.join(' ')} fill={m.color} /> : <line key={m.id + n} x1={v[3][0]} y1={v[3][1]} x2={v[2][0]} y2={v[2][1]} stroke={m.color} strokeWidth="1.2" />
  })
  const picked = sel && !memo && (shown.find((x) => x.id === sel.id) || sel)
  const mb = memo && one && spot(one, memo)
  return (
    <li className={`sheet1 mark t-${tool}`} ref={li} aria-label={`${no}쪽`} aria-busy={!now} onPointerDown={down}
      style={{ width: WIDE * zoom / 100, aspectRatio: one ? `${one.width} / ${one.height}` : '1 / 1.414', '--total-scale-factor': scale, '--scale-round-x': '1px', '--scale-round-y': '1px' }}>
      <div className="pic" ref={pic} />
      {one && (
        <svg className="ink" viewBox={`0 0 ${one.width} ${one.height}`} preserveAspectRatio="none" aria-hidden="true">
          {shown.map((m) => {
            if (m.kind === 'hi' || m.kind === 'line') return line(m)
            if (m.kind !== 'stamp') return null
            const [a, b, c] = [0, 2, 4].map((k) => { const q = quadOf(m.at, m.w, m.h, m.r); return one.convertToViewportPoint(q[k], q[k + 1]) })
            return <image key={m.id} href={pics.find((x) => x.id === m.pic)?.url} width="1" height="1" preserveAspectRatio="none" transform={`matrix(${[b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1], ...a]})`} />
          })}
          {drag?.box && <rect x={drag.box.l} y={tool === 'hi' ? drag.box.t : drag.box.b - 1} width={drag.box.r - drag.box.l} height={tool === 'hi' ? drag.box.b - drag.box.t : 1.2} fill={tool === 'hi' ? color : RED} />}
        </svg>
      )}
      <div className="words" ref={words} />
      {one && [...all, ...(fresh ? [fresh] : [])].filter((m) => m.kind === 'memo').map((m) => (
        <button key={m.id} className={m.n === undefined ? 'pin' : 'pin old'} style={at(spot(one, m))} aria-label={`메모 ${m.text}`} title={m.text} aria-pressed={memo?.id === m.id}
          onPointerDown={(e) => e.stopPropagation()} onClick={() => setOn(p.id, m.id)}><MemoIcon /></button>
      ))}
      {one && shown.filter((m) => m.kind === 'stamp').map((m) => <div key={m.id} className="seal" style={at(spot(one, m))} onPointerDown={(e) => pull(e, m)} />)}
      {picked && one && (
        <div className="pick" style={at(spot(one, picked))}>
          {picked.kind === 'stamp' && picked.at && [0, 1, 2, 3].map((k) => {
            const q = quadOf(picked.at, picked.w, picked.h, picked.r)
            const [x, y] = one.convertToViewportPoint(q[k * 2], q[k * 2 + 1])
            const b = spot(one, picked)
            return <i key={k} className={(x - b.l < 1) === (y - b.t < 1) ? 'nw' : 'ne'} style={{ left: pct(x - b.l, b.r - b.l), top: pct(y - b.t, b.b - b.t) }} onPointerDown={(e) => pull(e, picked, k)} />
          })}
          <button onPointerDown={(e) => e.stopPropagation()} onClick={() => does.drop(picked.id)}>지우기</button>
        </div>
      )}
      {mb && (
        <div key={memo.from === undefined ? memo.id : 'n' + memo.from} className="memo" onPointerDown={(e) => e.stopPropagation()} style={{ left: minmax(mb.l * scale, 0, Math.max(0, one.width * scale - 290)), top: mb.b * scale + 6 }}>
          <textarea defaultValue={memo.text} aria-label="메모" placeholder="메모" autoFocus spellCheck={false} onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); setOn(null) } }} />
          <small>{dayText(memo.day)}<button onClick={() => (fresh ? setOn(null) : does.drop(memo.id))}>지우기</button></small>
        </div>
      )}
      {bad && <span className="none">{bad}</span>}
    </li>
  )
}

// v = { pages, texts, marks, cut, pics }. edit(바꿀 것을 돌려주는 함수, 앞의 고침에 이어진 것인지)
export default function PdfMark({ tabs, v, shot, edit, undo }) {
  const [tool, setTool] = useState('hi')
  const [color, setColor] = useState(COLORS[0][1])
  const [on, pick] = useState(null) // 고른 표시 { page, id }
  const [zoom, setZoom] = useState(100)
  const [list, setList] = useState(null) // 도장 고르는 칸이 열려 있으면 기억한 도장들
  const box = useRef(null)
  const reg = useRef(new Map())
  const held = useRef(false) // 쪽 위에서 누르고 있는 중
  const { pages, texts, marks, cut, pics } = v
  const setOn = (page, id) => {
    // 비운 메모는 지운다
    if (on && on.id !== id && marks.some((m) => m.kind === 'memo' && !m.text.trim())) edit((x) => ({ marks: x.marks.filter((m) => m.kind !== 'memo' || m.text.trim()) }), true)
    pick(page ? { page, id } : null)
    if (page && !marks.some((m) => m.id === id && m.kind === 'memo')) box.current.focus({ preventScroll: true })
  }

  // 글을 끌어 고르고 손을 떼면 긋는다. 여러 쪽에 걸쳐도 된다
  useEffect(() => {
    if (tool !== 'hi' && tool !== 'line') return undefined
    const up = () => held.current && setTimeout(() => {
      if (held.current) return // 그사이 새로 끌기 시작했다
      const s = getSelection()
      if (s.isCollapsed || !s.rangeCount || !box.current?.contains(s.anchorNode) || document.activeElement?.tagName === 'TEXTAREA') return
      const range = s.getRangeAt(0)
      const got = pages.map((p) => reg.current.get(p.id)?.pick(range)).filter(Boolean)
      s.removeAllRanges()
      if (got.length) edit((x) => ({ marks: [...x.marks, ...got] }))
    })
    document.addEventListener('pointerup', up)
    return () => document.removeEventListener('pointerup', up)
  })
  useEffect(() => {
    const off = () => { held.current = false }
    addEventListener('pointerup', off) // 위의 것이 먼저 본 뒤에 끈다
    addEventListener('pointercancel', off)
    return () => { removeEventListener('pointerup', off); removeEventListener('pointercancel', off) }
  }, [])

  const stamp = (x) => {
    setList(null)
    const b = box.current.getBoundingClientRect()
    const mid = (b.top + b.bottom) / 2
    const see = pages.map((p) => [p, reg.current.get(p.id)]).find(([, s]) => s?.li.current?.getBoundingClientRect().bottom > mid) || [pages.at(-1), reg.current.get(pages.at(-1).id)]
    const m = see[1]?.stamp(x, mid)
    if (!m) return toast('쪽이 열린 뒤 다시 눌러 주세요')
    edit((o) => ({ marks: [...o.marks, m], pics: o.pics.some((q) => q.id === x.id) ? o.pics : [...o.pics, { id: x.id, url: x.url, bytes: bytesOf(x.url) }] }))
    setTool('')
    setOn(see[0].id, m.id)
  }
  const file = async () => {
    const [h] = await window.showOpenFilePicker({ types: [{ description: '그림', accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'] } }] }).catch(() => [])
    if (!h) return
    try { stamp(await addStamp(await h.getFile())) } catch { toast('그림을 읽지 못했습니다. png나 jpg 파일을 골라 주세요') }
  }
  const openStamps = () => {
    const all = stamps()
    if (all.length) setList(list ? null : all)
    else file()
  }
  const keys = (e) => {
    if (e.target.tagName === 'TEXTAREA') return
    if (e.key === 'Escape') { setList(null); return setOn(null) }
    if (e.key !== 'Delete' || !on) return
    e.preventDefault()
    reg.current.get(on.page)?.drop(on.id)
  }
  const use = (t) => { setTool(tool === t ? '' : t); setOn(null); setList(null) }
  const mine = (l, p) => l.filter((x) => x.s === p.s && x.i === p.i)
  return (
    <>
      <div className="tools num">
        {tabs}
        <span className="inks">
          <button aria-pressed={tool === 'hi'} onClick={() => use('hi')}>형광펜</button>
          {COLORS.map(([name, c]) => <button key={c} className="c" aria-label={name} title={name} aria-pressed={tool === 'hi' && color === c} style={{ background: c }} onClick={() => { setColor(c); setTool('hi'); setOn(null) }} />)}
        </span>
        <button aria-pressed={tool === 'line'} onClick={() => use('line')}>밑줄</button>
        <button aria-pressed={tool === 'memo'} onClick={() => use('memo')}>메모</button>
        <span className="seals">
          <button aria-expanded={!!list} onClick={openStamps}>도장</button>
          {list && (
            <div className="box">
              <ul>{list.map((x, k) => (
                <li key={x.id}><button onClick={() => stamp(x)} aria-label={`도장 ${k + 1}`}><img src={x.url} alt="" /></button>
                  <button className="x" aria-label={`도장 ${k + 1} 지우기`} onClick={() => { forget(x.id); const l = stamps(); setList(l.length ? l : null) }}>×</button></li>
              ))}</ul>
              <button onClick={file}>그림 파일 고르기</button>
            </div>
          )}
        </span>
        <button onClick={() => { setOn(null); undo() }}>실행 취소</button>
        <span className="gap" />
        <button onClick={() => setZoom(ZOOMS.findLast((z) => z < zoom) || zoom)} aria-label="작게">−</button>
        <span className="pct">{zoom}%</span>
        <button onClick={() => setZoom(ZOOMS.find((z) => z > zoom) || zoom)} aria-label="크게">+</button>
      </div>
      <ul className="sheets1 marks" ref={box} tabIndex={-1} onKeyDown={keys} onPointerDown={(e) => { held.current = !e.button; setList(null); if (e.target === e.currentTarget) setOn(null) }}>
        {pages.map((p, k) => (
          <Sheet key={p.id} p={p} no={k + 1} zoom={zoom} items={mine(marks, p)} cut={mine(cut, p)} texts={mine(texts, p)} pics={pics} shot={shot}
            tool={tool} color={color} on={on?.page === p.id ? on.id : ''} setOn={setOn} edit={edit} reg={reg} />
        ))}
      </ul>
    </>
  )
}
