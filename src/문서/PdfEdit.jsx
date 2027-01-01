// PDF 고치기. 쪽 수정(순서 바꾸기, 페이지 회전, 지우기, PDF 파일 추가, 고른 쪽만 잘라내기), 글자 수정, 표시
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'
import { printPdf } from '../인쇄/print.js'
import { desk } from '../새로쓰기/desk.js'
import { equal } from '../새로쓰기/file.js'
import { useKeep } from '../새로쓰기/useKeep.js'
import PdfMark from './PdfMark.jsx'
import PdfTabs from './PdfTabs.jsx'
import PdfText from './PdfText.jsx'
import PdfView from './PdfView.jsx'

const WIDE = 170 // 작은 그림의 긴 쪽
const LIMIT = 120000 // 쪽이 많은 PDF

// 내용 v = { srcs: [{ name, bytes }], pages: [{ id, s: 몇 번째 파일, i: 그 안의 쪽, r: 더 돌린 각도 }], texts: 바꾼 글 [{ s, i, k: 몇 번째 조각, was, to }],
//   marks: 한 표시 [{ id, s, i, kind, … }], cut: 지운 표시 [{ s, i, n: 몇 번째 주석 }], pics: 도장 그림 [{ id, url, bytes }] }
const NONE = []
const MORE = ['texts', 'marks', 'cut', 'pics']
const load = (d) => ({ srcs: d.srcs, pages: d.pages, ...Object.fromEntries(MORE.map((k) => [k, d[k] || NONE])) })
const patch = (d, v) => { const now = load(d); return Object.keys(now).every((k) => now[k] === v[k]) ? null : load(v) }
const print = (d, ready) => printPdf(d.bytes, ready)
// 남아 있는 쪽에서 바꾼 것
const editsOf = (d) => {
  const left = (l) => (l || NONE).filter((t) => d.pages.some((p) => p.s === t.s && p.i === t.i))
  const marks = left(d.marks)
  return { texts: left(d.texts), marks, cut: left(d.cut), pics: (d.pics || NONE).filter((x) => marks.some((m) => m.pic === x.id)).map(({ id, bytes }) => ({ id, bytes })) }
}
// 하나도 바꾸지 않은 것은 원래 파일 그대로 쓴다
const plain = (d, e) => !e.texts.length && !e.marks.length && !e.cut.length && d.srcs.length === 1 && d.pages.length === d.count && d.pages.every((p, k) => p.i === k && !p.r)

const on1 = (l, p) => l.filter((t) => t.s === p.s && t.i === p.i) // 그 쪽의 것

// 한 쪽의 작은 그림. 보일 때 그린다
function Thumb({ page: { s, i, r }, get, mine, shot }) {
  const box = useRef(null)
  const sig = JSON.stringify(mine)
  useEffect(() => {
    let alive = true
    let task = null
    const io = new IntersectionObserver(async (es) => {
      if (!es.some((e) => e.isIntersecting)) return
      io.disconnect()
      try {
        const p = Object.values(mine).some((l) => l.length) ? (await shot({ s, i }, mine)).page : await (await get(s)).getPage(i + 1)
        const at = (scale) => p.getViewport({ scale, rotation: (p.rotate + r) % 360 })
        const one = at(1)
        const viewport = at(WIDE * devicePixelRatio / Math.max(one.width, one.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        canvas.style.width = canvas.width / devicePixelRatio + 'px'
        if (!alive) return
        task = p.render({ canvas, viewport })
        await task.promise
        if (alive) box.current.replaceChildren(canvas)
      } catch { /* 그만둔 것, 못 그리는 쪽은 번호만 보인다 */ }
    }, { rootMargin: '400px' })
    io.observe(box.current)
    return () => { alive = false; io.disconnect(); task?.cancel() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, i, r, get, shot, sig])
  return <span className="pic" ref={box} />
}

// tab = pages(쪽 수정)·text(글자 수정)·mark(표시)·view(고친 대로 보기). onTab(탭, 고친 것이 있나). onPick(파일들, 쪽들, { texts, marks, cut, pics }) = 고른 쪽으로 새 문서를 만든다. 원래 PDF 는 그대로
export default function PdfEdit({ draft, tick, tab, onTab, onPick, ref }) {
  const built = useRef(NONE) // 마지막에 만든 것
  const finish = async (d) => {
    const now = [d.id, d.pages, d.texts, d.marks, d.cut]
    if (now.every((x, k) => x === built.current[k])) return null
    const e = editsOf(d)
    const bytes = plain(d, e) ? d.srcs[0].bytes : (await desk('pdf', { what: 'build', srcs: d.srcs.map((s) => s.bytes), pages: d.pages.map(({ s, i, r }) => ({ s, i, r })), ...e }, LIMIT)).bytes
    built.current = now
    return equal(d.bytes, bytes) ? null : { bytes }
  }
  const { id, v, state, change, get: latest } = useKeep({ draft, tick, ref, load, patch, finish, print })
  const [on, setOn] = useState(new Set()) // 고른 쪽들의 id
  const [last, setLast] = useState('') // Shift 로 이어 고를 때의 처음
  const [past, setPast] = useState([]) // 실행 취소
  const [to, setTo] = useState(-1) // 끌어다 놓을 자리
  const [busy, setBusy] = useState(false)
  const docs = useRef(new Map()) // 파일마다 켜 둔 것. 작은 그림을 그린다
  const shots = useRef(new Map()) // 글을 바꾼 쪽들 { 쪽: { sig, job } }
  const dragging = useRef(false)

  useEffect(() => {
    setOn(new Set())
    setPast([])
    setLast('')
    return () => {
      docs.current.forEach((t) => t.then((x) => x.destroy()).catch(() => {}))
      docs.current.clear()
      shots.current.forEach((x) => x.end())
      shots.current.clear()
    }
  }, [id])
  const get = useCallback(async (s) => {
    const src = latest().srcs[s]
    if (!docs.current.has(src)) docs.current.set(src, import('../PDF/lib.js').then(({ open }) => open(src.bytes)))
    return (await docs.current.get(src)).promise
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // 고친 그 쪽의 모습과 글 조각들, 이미 있던 표시 { page, list, notes }. mine = { texts, marks, cut }
  const shot = useCallback((p, mine) => {
    const key = p.s + '-' + p.i
    const sig = JSON.stringify(mine)
    const old = shots.current.get(key)
    if (old?.sig === sig) return old.job
    let task = null
    const job = (async () => {
      const v = latest()
      const { bytes, list, notes } = await desk('pdf', { what: 'page', buf: v.srcs[p.s].bytes.slice().buffer, i: p.i, ...mine, pics: v.pics.map(({ id, bytes }) => ({ id, bytes })) }, LIMIT)
      if (!bytes) return { list, notes, page: await (await get(p.s)).getPage(p.i + 1) }
      task = (await import('../PDF/lib.js')).open(bytes)
      return { list, notes, page: await (await task.promise).getPage(1) }
    })()
    const end = () => { job.catch(() => {}).then(() => task?.destroy()).catch(() => {}) }
    // 넣을 수 없는 글자였으면 앞의 모습을 둔다
    job.then(() => {
      const last = shots.current.get(key)
      shots.current.set(key, { sig, job, end })
      if (last && last.sig !== sig) setTimeout(last.end, 3000) // 그리던 중일 수 있다
    }).catch(() => {})
    return job
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const { marks, cut } = v || {}
  const textShot = useCallback((p, texts) => shot(p, { texts, marks: on1(marks, p), cut: on1(cut, p) }), [shot, marks, cut])

  if (!id) return null
  if (!v) return <div className="cover" role="status">{state}</div>
  const { srcs, pages, texts } = v
  const mineOf = (p) => ({ texts: on1(texts, p), marks: on1(marks, p), cut: on1(cut, p) })
  const some = pages.filter((p) => on.has(p.id))

  const put = (next, files = srcs) => {
    setPast([...past.slice(-49), v])
    change({ ...v, srcs: files, pages: next })
  }
  const write = (p, next) => {
    const now = latest()
    if (!now) return
    setPast((l) => [...l.slice(-49), now])
    change({ ...now, texts: [...now.texts.filter((t) => t.s !== p.s || t.i !== p.i), ...next] })
  }
  // 표시를 고친다. fn(지금 내용) = 바꿀 것. same = 앞의 고침에 이어진 것(실행 취소 한 번에 함께 돌아간다)
  const mark = (fn, same) => {
    const now = latest()
    if (!now) return
    if (!same) setPast((l) => [...l.slice(-49), now])
    change({ ...now, ...fn(now) })
  }
  const undo = () => {
    if (!past.length) return toast('취소할 것이 없습니다')
    const v = past.at(-1)
    setPast(past.slice(0, -1))
    setOn(new Set([...on].filter((x) => v.pages.some((p) => p.id === x))))
    change(v)
  }
  // 고른 쪽이 있어야 하는 일
  const need = (fn) => () => (some.length ? fn() : toast('쪽을 먼저 골라 주세요'))
  // 쪽들을 k 번째 앞으로 옮긴다
  const move = (ids, k) => {
    const pick = pages.filter((p) => ids.has(p.id))
    const rest = pages.filter((p) => !ids.has(p.id))
    const n = pages.slice(0, k).filter((p) => !ids.has(p.id)).length
    const next = [...rest.slice(0, n), ...pick, ...rest.slice(n)]
    if (next.some((p, i) => p !== pages[i])) put(next)
  }
  const first = pages.findIndex((p) => on.has(p.id))
  const end = pages.findLastIndex((p) => on.has(p.id))
  const turn = need(() => put(pages.map((p) => (on.has(p.id) ? { ...p, r: (p.r + 90) % 360 } : p))))
  const remove = need(() => {
    if (some.length === pages.length) return toast('한 쪽은 남겨 주세요')
    put(pages.filter((p) => !on.has(p.id)))
    setOn(new Set())
  })
  const click = (e, p) => {
    const next = new Set(on)
    const a = pages.findIndex((x) => x.id === last)
    const b = pages.indexOf(p)
    if (e.shiftKey && a >= 0) pages.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => next.add(x.id))
    else if (!next.delete(p.id)) next.add(p.id)
    setOn(next)
    setLast(p.id)
  }

  const add = async () => {
    if (busy) return
    const hs = await window.showOpenFilePicker({ multiple: true, startIn: draft.root, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }).catch(() => null)
    if (!hs) return
    setBusy(true)
    try {
      const got = []
      for (const h of hs.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))) {
        const bytes = new Uint8Array(await (await h.getFile()).arrayBuffer())
        try {
          got.push({ name: h.name, bytes, n: (await desk('pdf', { what: 'look', buf: bytes.slice().buffer }, LIMIT)).n })
        } catch (e) {
          toast(e.message === 'PDFLOCK' ? `「${h.name}」에 암호나 제한이 걸려 있어 추가할 수 없습니다` : `「${h.name}」 파일을 읽지 못해 추가하지 않았습니다`)
          return
        }
      }
      const now = latest() // 읽는 사이 고친 것까지
      if (!now) return
      setPast((l) => [...l.slice(-49), now])
      change({
        ...now,
        srcs: [...now.srcs, ...got.map(({ name, bytes }) => ({ name, bytes }))],
        pages: [...now.pages, ...got.flatMap((g, k) => Array.from({ length: g.n }, (_, i) => ({ id: `${now.srcs.length + k}-${i}`, s: now.srcs.length + k, i, r: 0 })))],
      })
      toast(`${got.reduce((s, g) => s + g.n, 0)}쪽을 맨 뒤에 더했습니다`)
    } catch {
      toast('파일을 읽지 못했습니다. 다시 눌러 주세요')
    } finally {
      setBusy(false)
    }
  }

  const keys = (e) => {
    if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
    const c = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey
    if (c && e.code === 'KeyZ') undo()
    else if (tab !== 'pages') return
    else if (e.key === 'Delete') remove()
    else if (c && e.code === 'KeyA') setOn(new Set(pages.map((p) => p.id)))
    else return
    e.preventDefault()
  }
  const drag = {
    start: (e, p) => {
      dragging.current = true
      if (!on.has(p.id)) setOn(new Set([p.id]))
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', '')
    },
    over: (e, k) => {
      if (!dragging.current) return // 바깥에서 끌어온 폴더
      e.preventDefault()
      e.stopPropagation()
      const r = e.currentTarget.getBoundingClientRect()
      setTo(k + (e.clientX > r.left + r.width / 2 ? 1 : 0))
    },
    drop: (e) => {
      if (!dragging.current) return
      e.preventDefault()
      e.stopPropagation()
      if (to >= 0) move(on, to)
      setTo(-1)
    },
    end: () => {
      dragging.current = false
      setTo(-1)
    },
  }
  // 보기로 갈 때는 방금 고친 것까지 담아 본다
  const go = async (k) => onTab(k, k === 'view' && await ref.current.flush(id).then((d) => d.dirty || !d.saved, () => true))
  const tabs = <PdfTabs tab={tab} onTab={go} />
  if (tab === 'view') return <PdfView doc={{ file: { key: id, mtime: 0, h: { getFile: async () => new Blob([(await ref.current.flush(id)).bytes]) } } }} tick={0} find={NONE} tabs={tabs} />
  if (tab === 'mark') return <div className="pdf-edit" onKeyDown={keys}><PdfMark key={id} tabs={tabs} v={v} shot={shot} edit={mark} undo={undo} /></div>
  return (
    <div className="pdf-edit" onKeyDown={keys}>
      <div className="tools num">
        {tabs}
        {tab === 'text' && <button onClick={undo}>실행 취소</button>}
        {tab === 'pages' && <>
        <button onClick={add} disabled={busy}>{busy ? '읽는 중' : 'PDF 파일 추가'}</button>
        <button onClick={need(() => move(on, Math.max(0, first - 1)))}>앞으로</button>
        <button onClick={need(() => move(on, Math.min(pages.length, end + 2)))}>뒤로</button>
        <button onClick={turn}>페이지 회전</button>
        <button onClick={remove}>지우기</button>
        <button onClick={need(() => onPick(srcs, some, { texts, marks, cut, pics: v.pics }))}>잘라내기</button>
        <button onClick={undo}>실행 취소</button>
        <span className="gap" />
        <span>{some.length ? `${pages.length}쪽 중 ${some.length}쪽 고름` : `${pages.length}쪽`}</span>
        <button onClick={() => setOn(some.length ? new Set() : new Set(pages.map((p) => p.id)))}>{some.length ? '고르기 풀기' : '모두 고르기'}</button>
        </>}
      </div>
      {tab === 'text' ? <PdfText key={id} pages={pages} texts={texts} shot={textShot} onChange={write} /> : <ul className="cards" onDragOver={(e) => e.preventDefault()} onDrop={drag.drop}>
        {pages.map((p, k) => (
          <li key={p.id} className={to === k ? 'here' : to === k + 1 && k === pages.length - 1 ? 'after' : ''} draggable
            onDragStart={(e) => drag.start(e, p)} onDragOver={(e) => drag.over(e, k)} onDragEnd={drag.end}>
            <button aria-pressed={on.has(p.id)} aria-label={`${k + 1}쪽`} onClick={(e) => click(e, p)}>
              <Thumb page={p} get={get} mine={mineOf(p)} shot={shot} />
              <span className="no">{k + 1}</span>
              {srcs.length > 1 && <span className="from" title={srcs[p.s].name}>{srcs[p.s].name}</span>}
            </button>
          </li>
        ))}
      </ul>}
    </div>
  )
}
