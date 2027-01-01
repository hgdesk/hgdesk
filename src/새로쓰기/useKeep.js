// 고치는 화면(md·PDF)의 바탕: 고치는 동안 저절로 보관하고, 한 탭에서만 고치게 하고, 다른 문서로 옮겨도 잃지 않게 한다
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'
import { onBeforeClose } from '../폴더/store.js'
import { dropDraft, getDrafts, hold, isFailed, refresh, update } from './drafts.js'

const PAUSE = 1200 // 이만큼 손을 멈추면 보관한다
const LONG = 8000 // 쉬지 않고 고쳐도 이만큼마다 보관한다
const AGAIN = 10000 // 보관하지 못하면 이만큼 뒤에 다시 한다
const row = (id) => getDrafts().find((d) => d.id === id)
const past = (e) => { if (e.message !== 'KEEP') throw e } // 보관함에 못 써도 고친 내용은 메모리에 있다

// load(d) = 문서에서 화면에 넣을 내용, patch(d, v) = 내용 v 를 보관할 때 바꿀 것(같으면 null)
// finish(d) = 폴더에 저장하기 전에 더 바꿀 것(없으면 null), print(d, ready) = 인쇄
// 돌려주는 것: v = 지금 내용(아직 못 열었으면 null), state = 못 연 까닭, change(v) = 고침, get() = 가장 새 내용
export function useKeep({ draft, tick, ref, load, patch, finish, print }) {
  const id = draft?.id || ''
  const want = useRef('')
  const now = useRef({ id: '' }) // 지금 들어 있는 것 { id, v, free: 다른 탭에 놓아주는 함수 }
  const timer = useRef(0)
  const since = useRef(0) // 아직 보관하지 않은 첫 고침의 시각
  const failing = useRef(false)
  const busy = useRef(Promise.resolve()) // 폴더에 저장하는 중. 끝날 때까지 놓아주지 않는다
  const save = useRef(() => {}) // Ctrl+S 를 눌렀을 때
  const line = useRef(Promise.resolve())
  const [shown, setShown] = useState({ id: '', v: null })
  const [state, setState] = useState('')

  const run = (fn) => {
    const job = line.current.then(fn)
    line.current = job.catch(() => {})
    return job
  }

  const change = (v) => {
    now.current.v = v
    setShown({ id: now.current.id, v })
    since.current ||= Date.now()
    clearTimeout(timer.current)
    timer.current = setTimeout(auto, failing.current ? AGAIN : Math.max(0, Math.min(PAUSE, since.current + LONG - Date.now())))
  }

  async function keep() {
    clearTimeout(timer.current)
    const { id, v } = now.current
    const d = id && row(id)
    if (!d) return null
    const more = patch(d, v)
    if (!more && !isFailed(id)) {
      since.current = 0
      return d
    }
    try {
      const r = await update(id, more ? { ...more, dirty: true } : {})
      if (now.current.v === v) since.current = 0 // 보관하는 사이 더 고친 것이 있으면 아직이다
      failing.current = false
      return r
    } catch (e) {
      since.current ||= Date.now()
      clearTimeout(timer.current)
      timer.current = setTimeout(auto, AGAIN)
      throw e
    }
  }
  const auto = () => run(keep).catch(() => {
    if (!failing.current) toast('고친 내용을 보관하지 못했습니다. [저장]을 눌러 주세요')
    failing.current = true
  })

  // 지금 내용을 보관하고 그 문서를 돌려준다. 보관함에 못 써도 고친 내용은 돌려준다
  const flush = (id) => run(async () => {
    if (now.current.id !== id) throw new Error('NOTOPEN')
    await keep().catch(past)
    const more = await finish?.(row(id))
    if (more) await update(id, more).catch(past)
    return row(id)
  })

  useImperativeHandle(ref, () => ({
    flush,
    print: async (ready) => {
      if (!now.current.id || now.current.id !== want.current) throw new Error('NOTOPEN')
      await print(await flush(now.current.id), ready)
    },
    until: (job) => { busy.current = job.catch(() => {}) },
    forget: (id) => {
      if (now.current.id !== id) return
      clearTimeout(timer.current)
      since.current = 0
      now.current = { id: '', free: now.current.free } // 치울 때까지 다른 탭에 놓아주지 않는다
    },
    own: (id) => run(() => (now.current.id === id ? () => {} : hold(id))),
    onSave: (f) => { save.current = f },
  }))

  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') run(keep).catch(() => {}) }
    const stop = (e) => {
      if (!now.current.id || !since.current) return
      run(keep).catch(() => {})
      e.preventDefault()
    }
    const keys = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyS' || !want.current) return
      e.preventDefault()
      if (!e.repeat) save.current()
    }
    const off = onBeforeClose(() => run(keep))
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('keydown', keys)
    window.addEventListener('beforeunload', stop)
    return () => {
      off()
      clearTimeout(timer.current)
      now.current.free?.()
      now.current = { id: '' }
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('beforeunload', stop)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 고치던 것을 보관하고 자리를 비운다. 못 하면 까닭을 돌려준다
  async function leave() {
    let left = null
    try {
      if (now.current.id) left = await keep()
    } catch {
      return '고치던 내용을 보관하지 못해 다른 문서를 열지 않았습니다. 고치던 문서로 돌아가 [저장]을 눌러 주세요'
    }
    const { free } = now.current
    now.current = { id: '' }
    if (free) busy.current.then(free)
    if (left?.saved && !left.dirty) dropDraft(left.id).catch(() => {}) // 폴더에 저장이 끝난 것은 치운다
    return ''
  }

  async function put(id) {
    await busy.current
    const free = await hold(id)
    if (!free) return '다른 탭에서 쓰고 있는 문서입니다. 그 탭에서 이어 써 주세요'
    let done = false
    try {
      const d = await refresh(id)
      if (!d) return '저장했거나 취소한 문서입니다. 목록에서 다른 문서를 골라 주세요'
      if (want.current !== id) return 'skip'
      const no = await leave()
      if (no) return no
      const v = load(d)
      now.current = { id, v, free }
      since.current = 0
      done = true
      setShown({ id, v })
      return ''
    } catch {
      return '문서를 열지 못했습니다. 목록에서 다시 눌러 주세요'
    } finally {
      if (!done) free()
    }
  }

  useEffect(() => {
    want.current = id
    if (!id) {
      if (now.current.free) run(() => (want.current ? '' : leave())).then((no) => { if (no) toast('고치던 내용을 보관하지 못했습니다. 고치던 문서로 돌아가 [저장]을 눌러 주세요') }).catch(() => {})
      return
    }
    setState('open')
    run(async () => {
      if (want.current !== id) return
      const no = now.current.id === id ? '' : await put(id)
      if (want.current === id && no !== 'skip') setState(no)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tick])

  const open = !!id && !state && shown.id === id
  return { id, v: open ? shown.v : null, state: !state || state === 'open' ? '여는 중' : state, change, get: () => (now.current.id === id ? now.current.v : null) }
}
