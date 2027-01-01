// 함께 쓰는 엑셀과 워드의 화면. live = { id, no, round } 공유 문서(live.js). 연 문서마다 프로그램을 새로 띄우고, 떠나면 치운다
// kit = { boot(box, 번호, 알림 받기, 자판 받기, 저장 누름): 프로그램을 띄워 { ed 이음쇠, focus, print } 를 준다, reason: 못 띄운 까닭, stuck: 자꾸 멈출 때의 말 }
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { join } from './live.js'

export default function LiveEngine({ kit, live, tick, ref }) {
  const key = live ? live.id + '@' + live.round : ''
  const box = useRef(null)
  const want = useRef('')
  const now = useRef({ key: '', no: '', sit: null, app: null }) // 지금 띄운 것
  const line = useRef(Promise.resolve())
  const save = useRef(() => {})
  const fail = useRef('') // 고른 문서를 못 연 까닭
  const died = useRef({}) // 프로그램이 멈춘 자리 { no, n, times }
  const [state, setState] = useState('')
  const [veil, setVeil] = useState(false) // 바탕을 가는 중. 치던 글이 이어지게 초점은 둔 채 가리기만 한다
  const [at, setAt] = useState('') // 여는 일이 끝난 것
  const late = state === 'open' || at !== key

  const run = (fn) => {
    const job = line.current.then(fn)
    line.current = job.catch(() => {})
    return job
  }

  const press = () => { if (now.current.sit && !document.querySelector('dialog[open]')) save.current() }
  // Ctrl+S 는 엑셀 칸에 입력하던 중에도 되게 프로그램보다 먼저 받는다
  const keys = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyS' || !want.current) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) press()
  }

  const clear = () => {
    now.current = { key: '', no: '', sit: null, app: null }
    box.current?.replaceChildren()
  }
  // 치던 것까지 올리고 떠난다
  const leave = async () => {
    await now.current.sit?.leave()
    clear()
  }
  // 프로그램이 멈추면 새로 띄워 같은 문서를 되살린다. 같은 자리에서 자꾸 멈추면 그만둔다
  const crash = (no, n) => {
    const d = died.current
    died.current = { no, n, times: d.no === no && d.n === n ? d.times + 1 : 1 }
    clear()
    if (died.current.times > 2) return setState(kit.stuck)
    setState('open')
    return run(() => show(want.current))
  }

  // 고른 문서를 띄운다. 못 하면 까닭을 돌려준다
  async function put(me) {
    await leave()
    const no = me.slice(6, me.indexOf('@')) // share:번호@횟수
    let app = null
    try {
      app = await kit.boot(box.current, no, (m) => app?.ed.hear(m), keys, press)
    } catch (e) {
      clear()
      return kit.reason(e)
    }
    if (want.current !== me) { clear(); return 'skip' }
    try {
      const sit = await join(no, app.ed, { onDead: (n) => crash(no, n), onCover: setVeil })
      now.current = { key: me, no, sit, app }
      app.focus()
      return ''
    } catch (e) {
      clear()
      return e.say || '문서를 열지 못했습니다. 새로고침해 주세요'
    }
  }
  async function show(me) {
    if (!me || want.current !== me || now.current.key === me) return
    setState('open')
    fail.current = ''
    const why = await put(me)
    if (want.current !== me || why === 'skip') return
    fail.current = why
    setAt(me)
    setState(why)
  }

  useImperativeHandle(ref, () => ({
    onSave: (f) => { save.current = f },
    // 공유 문서가 다 열리면 그것을 준다
    live: async (no) => {
      for (let i = 0; i < 600; i++) {
        if (now.current.sit && now.current.no === no) return now.current.sit
        if (fail.current && want.current.startsWith('share:' + no)) throw Object.assign(new Error(''), { say: fail.current })
        await new Promise((ok) => { setTimeout(ok, 50) })
      }
      throw new Error('NOTOPEN')
    },
    print: async (ready) => {
      if (!now.current.app || now.current.key !== want.current) throw new Error('NOTOPEN')
      await now.current.app.print(ready)
    },
  }))

  useEffect(() => {
    want.current = key
    if (key) run(() => show(key))
    else if (now.current.key) run(() => (want.current ? undefined : leave()))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  useEffect(() => {
    const f = () => now.current.sit?.flush()
    const stop = (e) => { if (now.current.sit?.unsent) { f(); e.preventDefault() } } // 아직 올리지 못했으면 닫기 전에 묻는다
    document.addEventListener('visibilitychange', f)
    window.addEventListener('keydown', keys, true)
    window.addEventListener('beforeunload', stop)
    return () => {
      document.removeEventListener('visibilitychange', f)
      window.removeEventListener('keydown', keys, true)
      window.removeEventListener('beforeunload', stop)
      now.current.sit?.drop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={key ? 'sheet-view' : 'sheet-view off'} inert={!key || !!state || late}>
      <div className="sheet" ref={box} />
      {key && (state || late || veil) && <div className="cover" role="status">{late || veil ? '여는 중' : state}</div>}
    </div>
  )
}
