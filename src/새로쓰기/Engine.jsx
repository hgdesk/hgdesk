// 엑셀과 워드 고치기의 바탕. 고치는 동안 내용을 저절로 보관한다. 고친 곳만 원본에 넣은 것을 보관하므로, 저장할 때는 보관한 것을 그대로 쓴다
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'
import { onBeforeClose } from '../폴더/store.js'
import { dropDraft, getDrafts, hold, isFailed, refresh, update } from './drafts.js'
import { equal } from './file.js'

const PAUSE = 1200 // 이만큼 손을 멈추면 보관한다
const LONG = 8000 // 쉬지 않고 고쳐도 이만큼마다 보관한다
const AGAIN = 10000 // 보관하지 못하면 이만큼 뒤에 다시 한다

// kit = 그 프로그램을 다루는 법
//   boot(box, hear, save) → 프로그램. hear({ rev: 고칠 때마다 달라지는 번호, typing: 칸에 입력하던 중 }) = 고쳤다고 알림, save() = 프로그램 안에서 Ctrl+S 를 누름
//   open(app, 이름, bytes) = 넣기, take(app, ext, soft) → { bytes, doc } = 꺼내기(soft = 입력하던 것은 건드리지 않는다, doc = 지금 든 문서의 번호), focus(app), print(app, ready)
//   settle(app, { o, a, b }, full) → { kind: 'none' | 'part' | 'whole', bytes, lost } = 고친 것을 원본에 넣기, reason(오류) = 못 연 까닭
export default function Engine({ kit, draft, tick, ref }) {
  const id = draft?.id || ''
  const box = useRef(null)
  const app = useRef(null)
  const want = useRef('')
  // 지금 들어 있는 것. o = 연 파일, a = 그것을 그대로 다시 저장한 것, b = 앞서 보관할 때 저장한 것, doc·rev = 그 안의 번호
  const now = useRef({ id: '' })
  const seen = useRef({ rev: 0, typing: false }) // 프로그램이 마지막에 알린 것
  const timer = useRef(0)
  const since = useRef(0) // 아직 보관하지 않은 첫 고침의 시각
  const cost = useRef(0) // 앞서 보관하는 데 걸린 시간. 큰 파일은 드문드문 한다
  const free = useRef(null) // 고치는 문서를 다른 탭에 놓아주는 함수
  const mine = useRef('')
  const busy = useRef(Promise.resolve()) // 폴더에 저장하는 중. 끝날 때까지 놓아주지 않는다
  const keeping = useRef(false)
  const failing = useRef(false)
  const save = useRef(() => {}) // Ctrl+S 를 눌렀을 때
  const line = useRef(Promise.resolve())
  const [state, setState] = useState('')
  const [at, setAt] = useState('') // 여는 일이 끝난 것
  const late = state === 'open' || at !== id

  const run = (fn) => {
    const job = line.current.then(fn)
    line.current = job.catch(() => {})
    return job
  }
  const wait = () => {
    clearTimeout(timer.current)
    const pause = Math.max(PAUSE, Math.min(LONG, cost.current * 5))
    timer.current = setTimeout(auto, failing.current ? AGAIN : Math.max(0, Math.min(pause, since.current + LONG - Date.now())))
  }
  const hear = (m) => {
    seen.current = m
    if (!now.current.id || m.rev === now.current.rev) return
    now.current.rev = m.rev
    since.current ||= Date.now()
    wait()
  }

  const pressSave = () => { if (want.current) save.current() }
  // 프로그램 밖에서 누른 Ctrl+S
  const keys = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyS' || !want.current) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) pressSave()
  }

  // full = 저장하거나 떠날 때. 입력하던 칸도 마무리한다
  async function keep(full) {
    clearTimeout(timer.current)
    const { id, o, a, b, doc, lost } = now.current
    const d = id && getDrafts().find((x) => x.id === id)
    if (!d) {
      since.current = 0
      return null
    }
    if (!full && !since.current && !isFailed(id)) return d
    const from = since.current || Date.now()
    since.current = 0
    keeping.current = true
    const t = Date.now()
    try {
      const grid = await app.current
      const x = await kit.take(grid, d.ext, !full)
      if (x.doc !== doc) throw new Error('OTHER') // 연 파일의 내용이 아니다
      if (b && equal(b, x.bytes) && !isFailed(id)) return d
      const r = await kit.settle(grid, { o, a, b: x.bytes }, full)
      const bytes = r.kind === 'none' ? o : r.bytes
      const all = r.kind === 'whole' ? [...lost, ...r.lost.filter((p) => !lost.some((q) => q.sheet === p.sheet && q.what === p.what))] : lost
      const same = equal(d.bytes, bytes) // 보관함에 못 썼던 것이면 같아도 다시 쓴다. 저장이 끝난 표시는 건드리지 않는다
      const row = same && !isFailed(id) ? d : await update(id, same ? {} : { bytes, lost: all, dirty: true })
      now.current.b = x.bytes
      failing.current = false
      return row
    } catch (e) {
      since.current = from // 아직 보관하지 못했다
      timer.current = setTimeout(auto, AGAIN)
      if (e.message !== 'KEEP') await update(id, { dirty: true }).catch(() => {}) // 고친 내용을 받지 못했다. 저장이 끝난 것으로 보고 치우지 않게
      throw e
    } finally {
      cost.current = Date.now() - t
      keeping.current = false
    }
  }
  const auto = () => run(() => keep(false)).catch(() => {
    if (!failing.current) toast('고친 내용을 보관하지 못했습니다. [저장]을 눌러 주세요')
    failing.current = true
  })

  useImperativeHandle(ref, () => ({
    // 지금 내용을 보관하고 그 문서를 돌려준다. 보관함에 못 써도 고친 내용은 돌려준다
    flush: (id) => run(() => {
      if (now.current.id !== id) throw new Error('NOTOPEN')
      return keep(true).catch((e) => {
        if (e.message === 'KEEP') return getDrafts().find((d) => d.id === id)
        throw e
      })
    }),
    print: (ready) => run(async () => {
      if (!now.current.id || now.current.id !== want.current) throw new Error('NOTOPEN')
      await kit.print(await app.current, ready)
    }),
    until: (job) => { busy.current = job.catch(() => {}) },
    forget: (id) => {
      if (now.current.id !== id) return
      clearTimeout(timer.current)
      since.current = 0
      now.current = { id: '' }
    },
    own: (id) => run(() => (mine.current === id ? () => {} : hold(id))),
    onSave: (f) => { save.current = f },
  }))

  // 창을 떠날 때는 기다리지 않고 바로 보관한다. 입력하던 칸은 돌아와 이어 쓰게 둔다
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'hidden') run(() => keep(false)).catch(() => {}) }
    const stop = (e) => {
      if (!now.current.id || !(since.current || keeping.current || seen.current.typing)) return
      run(() => keep(true)).catch(() => {})
      e.preventDefault()
    }
    const off = onBeforeClose(() => run(() => keep(true)))
    document.addEventListener('visibilitychange', f)
    window.addEventListener('keydown', keys, true)
    window.addEventListener('beforeunload', stop)
    return () => {
      off()
      clearTimeout(timer.current)
      free.current?.()
      document.removeEventListener('visibilitychange', f)
      window.removeEventListener('keydown', keys, true)
      window.removeEventListener('beforeunload', stop)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 고치던 것을 보관하고 자리를 비운다. 못 하면 까닭을 돌려준다
  async function leave() {
    let left
    try {
      left = await keep(true)
    } catch {
      left = getDrafts().find((d) => d.id === now.current.id)
      if (!left?.saved || left.dirty) return '고치던 내용을 보관하지 못해 다른 문서를 열지 않았습니다. 고치던 문서로 돌아가 [저장]을 눌러 주세요'
      since.current = 0
      clearTimeout(timer.current)
    }
    now.current = { id: '' }
    const open = free.current
    if (open) busy.current.then(open)
    free.current = null
    mine.current = ''
    if (left && !left.dirty) dropDraft(left.id).catch(() => {}) // 폴더에 저장이 끝났거나 아무것도 쓰지 않은 것은 치운다
    return ''
  }

  async function put(id) {
    let release = null
    try {
      await busy.current
      release = await hold(id)
      if (!release) return '다른 탭에서 쓰고 있는 문서입니다. 그 탭에서 이어 써 주세요'
      const row = await refresh(id)
      if (!row) return '저장했거나 취소한 문서입니다. 목록에서 다른 문서를 골라 주세요'
      app.current ||= kit.boot(box.current, hear, pressSave).catch((e) => { app.current = null; throw e })
      const grid = await app.current
      if (want.current !== id) return 'skip'
      const no = await leave()
      if (no) return no
      const o = row.bytes.slice()
      await kit.open(grid, (row.edit ? row.target?.name : '') || `${row.title || '새 문서'}.${row.ext}`, o)
      const { bytes: a, doc } = await kit.take(grid, row.ext)
      await new Promise((r) => { setTimeout(r, 100) }) // 막 열었다는 알림이 고친 것으로 보이지 않게
      now.current = { id, o, a, b: a, doc, rev: seen.current.rev, lost: row.lost || [] }
      seen.current = { ...seen.current, typing: false }
      since.current = 0
      free.current = release
      mine.current = id
      release = null
      kit.focus(grid)
      return ''
    } catch (e) {
      return kit.reason(e)
    } finally {
      release?.()
    }
  }

  useEffect(() => {
    want.current = id
    if (!id) {
      if (now.current.id) run(() => (want.current ? '' : leave())).then((no) => { if (no) toast('고치던 내용을 보관하지 못했습니다. 고치던 문서로 돌아가 [저장]을 눌러 주세요') }).catch(() => {})
      return
    }
    setState('open')
    run(async () => {
      if (want.current !== id) return
      const no = now.current.id === id ? '' : await put(id)
      if (want.current !== id || no === 'skip') return
      setAt(id)
      setState(no)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tick])

  return (
    <div className={id ? 'sheet-view' : 'sheet-view off'} inert={!id || !!state || late}>
      <div className="sheet" ref={box} />
      {id && (state || late) && <div className="cover" role="status">{late ? '여는 중' : state}</div>}
    </div>
  )
}
