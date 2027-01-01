// 한결 편집기를 화면 안에 띄우고 고른 문서를 넣는다
// view = { kind: 'doc', doc } 있던 문서(보기) | { kind: 'draft', draft } 새로 쓰는 문서(고치면 보관함에 저절로 남는다) | { kind: 'live', live: { id, no, ext, round } } 공유 문서(공유/live.js)
import { createEditor } from '@rhwp/editor'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { EDITOR_BASE, SHARE } from '../config.js'
import { join } from '../공유/live.js'
import { writing } from '../공통/field.js'
import { toast } from '../공통/ui.jsx'
import { onBeforeClose } from '../폴더/store.js'
import { desk } from '../새로쓰기/desk.js'
import { dropDraft, getDrafts, hold, isFailed, refresh, update } from '../새로쓰기/drafts.js'
import { equal } from '../새로쓰기/file.js'
import { pressPrint } from '../인쇄/PrintButton.jsx'
import { hwpLive } from './hwpLive.js'

const PAUSE = 1200 // 이만큼 손을 멈추면 보관한다
const LONG = 8000 // 쉬지 않고 써도 이만큼마다 보관한다
const AGAIN = 10000 // 보관하지 못하면 이만큼 뒤에 다시 한다

// spot = 연 문서에서 갈 자리 { id, of, at }. 한 번만 간다
// view 가 없어도 편집기는 그대로 둔다. shut = 연 문서가 없음(닫음). 엑셀 따위를 열러 간 것과 달리 들고 있던 문서를 놓아준다. tick = 목록을 누른 횟수(같은 줄을 다시 눌러도 다시 연다)
export default function Viewer({ view, tick, spot, shut, ref }) {
  const { kind, doc, draft, live } = view || {}
  const id = (doc || draft || live)?.id || ''
  const key = !view ? '' : kind === 'doc' ? doc.file.key + '@' + doc.file.mtime : kind === 'live' ? live.id + '@' + live.round : 'draft:' + draft.id
  const want = useRef('') // 마지막에 고른 것
  const box = useRef(null)
  const [ed, setEd] = useState(null)
  const [gen, setGen] = useState(0) // 편집기가 멈춰 새로 띄운 횟수
  const [state, setState] = useState('') // '' | open | 오류 글
  const [veil, setVeil] = useState(false) // 함께 쓰는 문서의 바탕을 가는 중. 치던 글이 이어지게 초점은 편집기에 둔 채 가리기만 한다
  const [at, setAt] = useState('') // 여는 일이 끝난 것. 고른 것과 다르면 앞 문서가 아직 들어 있으니 덮어 둔다
  const now = useRef({ key: '', draft: '', told: false }) // 편집기에 지금 들어 있는 것. look = 앞서 보관한 때의 hwpx
  const timer = useRef(0)
  const since = useRef(0) // 아직 보관하지 않은 첫 고침의 시각
  const free = useRef(null) // 쓰는 문서를 다른 탭에 놓아주는 함수
  const mine = useRef('') // 이 탭이 잡고 있는 문서
  const busy = useRef(Promise.resolve()) // 폴더에 저장하는 중. 끝날 때까지 놓아주지 않는다
  const keeping = useRef(false)
  const went = useRef(null) // 앞서 간 자리
  const failing = useRef(false)
  const line = useRef(Promise.resolve()) // 넣기·꺼내기를 한 줄로 세운다
  const save = useRef(() => {}) // 위 줄의 [저장]
  const sit = useRef(null) // 편집기에 든 공유 문서
  const fail = useRef('') // 고른 문서를 못 연 까닭
  const died = useRef({}) // 편집기가 멈춘 자리 { no, n, times }

  const run = (fn) => {
    const job = line.current.then(fn)
    line.current = job.catch(() => {})
    return job
  }

  // 편집기에 든 새 문서를 꺼내 보관한다. 고쳤다는 알림(hgEdited)은 늦게 올 때가 있어, 꺼낸 것을 앞서 보관한 것과 견준다
  // hwp 에는 커서 자리도 적혀, 누르기만 해도 달라진다. 그래서 커서가 없는 hwpx 로도 견준다. full = 저장하거나 떠날 때
  async function keep(e, full = true) {
    clearTimeout(timer.current)
    const id = now.current.draft
    const d = getDrafts().find((x) => x.id === id)
    if (!d) {
      since.current = 0
      return null
    }
    const from = since.current
    since.current = 0
    keeping.current = true
    try {
      const x = d.ext === 'hwpx'
      const was = now.current.look
      const look = x || full || !from ? await e.exportHwpx() : null // 쓰는 도중에는 hwp 만 꺼내 빨리 끝낸다
      let bytes = look
      let same = was && look ? equal(was, look) : x && equal(d.bytes, look)
      if (!x && (!same || from)) {
        bytes = await e.exportHwp()
        same = equal(d.bytes, bytes)
      }
      if (!bytes.length) throw new Error('EMPTY')
      if (same && !isFailed(id)) return d
      if (!same) now.current.look = look
      const row = await update(id, same ? {} : { bytes, dirty: true })
      failing.current = false
      e.notifySaved().catch(() => {})
      if (d.edit) return row
      // 새 문서의 이름은 쓴 제목을 따라간다. 못 해도 보관은 끝났다
      desk('check', { buf: bytes.slice().buffer }).then((r) => {
        if (now.current.draft === id) update(id, { title: r.title || d.title, sub: r.sub }).catch(() => {})
      }).catch(() => {})
      return row
    } catch (x) {
      since.current = from || Date.now() // 아직 보관하지 못했다
      timer.current = setTimeout(() => auto(e), AGAIN)
      if (from && x.message !== 'KEEP') await update(id, { dirty: true }).catch(() => {}) // 친 글을 꺼내지 못했다. 저장이 끝난 것으로 보고 치우지 않게
      throw x
    } finally {
      keeping.current = false
    }
  }
  const auto = (e) => run(() => keep(e, false)).catch(() => {
    if (!failing.current) toast('쓰던 내용을 보관하지 못했습니다. [저장]을 눌러 주세요')
    failing.current = true
  })

  // Ctrl+S. 고른 문서가 다 열린 뒤에만 한다
  const pressSave = () => {
    const n = now.current
    if (!n.key || !want.current.endsWith(n.key)) return
    if (n.draft || n.live) save.current()
    else toast('보기만 할 수 있는 문서입니다')
  }

  useImperativeHandle(ref, () => ({
    // 지금 내용을 보관하고 그 문서를 돌려준다. 보관함에 못 써도 꺼낸 내용은 돌려준다
    flush: (id) => run(() => {
      if (now.current.draft !== id) throw new Error('NOTOPEN') // 편집기에 다른 문서가 들어 있다
      return keep(ed).catch((x) => {
        if (x.message === 'KEEP') return getDrafts().find((d) => d.id === id)
        throw x
      })
    }),
    // 커서가 있는 페이지(0부터). 여러 페이지에 걸친 표나 글 안이면 그것이 시작한 페이지
    page: (id) => run(async () => {
      if (now.current.draft !== id) throw new Error('NOTOPEN')
      return (await ed.getSelectionContext()).page - 1 // 편집기는 1부터 센다
    }),
    until: (job) => { busy.current = job.catch(() => {}) },
    // 버리는 문서는 떠날 때 보관하지 않는다
    forget: (id) => {
      if (now.current.draft !== id) return
      clearTimeout(timer.current)
      since.current = 0
      now.current.draft = ''
    },
    // 버리기 전에 이 탭의 것인지 본다. 다른 탭이 쓰는 중이면 null, 아니면 놓아주는 함수
    own: (id) => run(() => (mine.current === id ? () => {} : hold(id))),
    onSave: (f) => { save.current = f },
    // 공유 문서가 다 열리면 그것을 준다
    live: async (no) => {
      for (let i = 0; i < 600; i++) {
        if (sit.current && now.current.live === no) return sit.current
        if (fail.current && want.current.startsWith('share:' + no)) throw Object.assign(new Error(''), { say: fail.current })
        await new Promise((ok) => { setTimeout(ok, 50) })
      }
      throw new Error('NOTOPEN')
    },
  }))

  // 공유 문서를 놓아준다. 치던 것까지 올리고 떠난다
  const leave = async () => {
    const s = sit.current
    sit.current = null
    await s?.leave()
  }
  // 편집기가 멈추면 창을 새로 띄워 같은 문서를 되살린다. 같은 자리에서 자꾸 멈추면 그만둔다
  const crash = (no, n) => {
    const d = died.current
    died.current = { no, n, times: d.no === no && d.n === n ? d.times + 1 : 1 }
    sit.current?.drop()
    sit.current = null
    now.current = { key: '', draft: '', told: false }
    if (died.current.times > 2) return setState('편집기가 멈췄습니다. 쓰던 글은 남아 있으니 새로고침해 주세요')
    setState('open')
    setEd(null)
    return setGen((g) => g + 1)
  }

  useEffect(() => {
    let alive = true
    let made = null
    createEditor(box.current, { studioUrl: EDITOR_BASE + '/studio/index.html?chrome=embed', ...(SHARE ? { requestTimeoutMs: 120e3 } : {}) }).then((e) => {
      if (!alive) return e.destroy()
      made = e
      e._transport.on('hgEdited', () => {
        const n = now.current
        if (n.draft) {
          clearTimeout(timer.current)
          since.current ||= Date.now()
          timer.current = setTimeout(() => auto(e), failing.current ? AGAIN : Math.max(0, Math.min(PAUSE, since.current + LONG - Date.now())))
        } else if (n.key && !n.told) {
          n.told = true
          toast('보기만 할 수 있는 문서입니다')
        }
      })
      e._transport.on('hgKey', ({ key }) => (key === 'save' ? pressSave() : pressPrint())) // 편집기 안에서 누른 Ctrl+S 와 Ctrl+P(Alt+P)
      setEd(e)
    }).catch(() => { if (alive) setState('편집기를 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요') })
    return () => {
      alive = false
      clearTimeout(timer.current)
      free.current?.()
      sit.current?.drop()
      made?.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen])

  // 창을 떠날 때는 기다리지 않고 바로 보관한다
  useEffect(() => {
    if (!ed) return undefined
    const f = () => { sit.current?.flush(); run(() => keep(ed)).catch(() => {}) }
    const stop = (e) => { if (since.current || keeping.current || sit.current?.unsent) { f(); e.preventDefault() } } // 아직 보관하지 못했으면 닫기 전에 묻는다
    const keys = (e) => { // 목록 같은 편집기 밖에서 누른 Ctrl+S
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyS' || !want.current) return
      e.preventDefault()
      if (!e.repeat && !document.querySelector('dialog[open]')) pressSave()
    }
    const off = onBeforeClose(() => run(() => keep(ed)))
    document.addEventListener('visibilitychange', f)
    window.addEventListener('keydown', keys)
    window.addEventListener('beforeunload', stop)
    return () => {
      off()
      document.removeEventListener('visibilitychange', f)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('beforeunload', stop)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed])

  // 편집기에 든 문서를 놓아준다. left = 떠나기 전에 보관한 그 문서
  const empty = (left) => {
    now.current = { key: '', draft: '', told: false }
    const open = free.current
    if (open) busy.current.then(open)
    free.current = null
    mine.current = ''
    if (left && !left.dirty) dropDraft(left.id).catch(() => {}) // 폴더에 저장이 끝났거나 아무것도 쓰지 않은 것은 치운다
  }

  // 편집기에 든 것을 보관하고 고른 문서로 바꾼다. 못 하면 까닭을 돌려준다
  async function put(write, me) { // write = 새로 쓰는 문서
    let release = null
    try {
      let row = null
      let buf
      if (write) {
        await busy.current // 이 탭이 폴더에 저장하던 것이 끝난 뒤에 잡는다
        release = await hold(id)
        if (!release) return '다른 탭에서 쓰고 있는 문서입니다. 그 탭에서 이어 써 주세요'
        row = await refresh(id)
        if (!row) return '저장했거나 취소한 문서입니다. 목록에서 다른 문서를 골라 주세요'
        buf = row.bytes.slice()
      } else if (doc) {
        try {
          buf = new Uint8Array(await (await doc.file.h.getFile()).arrayBuffer())
        } catch (e) {
          return e.say || '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
        }
      }
      if (want.current !== me) return 'skip'
      let left
      try {
        left = await keep(ed) // 쓰던 것은 바꾸기 바로 앞에서 보관한다
      } catch {
        left = getDrafts().find((d) => d.id === now.current.draft)
        since.current = 0
        // 폴더에는 이미 저장했으면 옮겨도 된다
        if (!left?.saved || left.dirty) {
          since.current = Date.now()
          return '쓰던 내용을 보관하지 못해 다른 문서를 열지 않았습니다. 쓰던 문서로 돌아가 [저장]을 눌러 주세요'
        }
        clearTimeout(timer.current)
      }
      empty(left)
      await leave()
      if (SHARE && live) {
        try {
          sit.current = await join(live.no, hwpLive(ed, live.ext), { onDead: (n) => crash(live.no, n), onCover: setVeil })
        } catch (e) {
          return e.say || '문서를 열지 못했습니다. 새로고침해 주세요'
        }
        now.current = { key, draft: '', told: true, live: live.no }
        return ''
      }
      try {
        await ed._request('marks.clear').catch(() => {})
        await ed.loadFile(buf, write ? (row.edit ? row.target?.name : '') || `${row.title || '새 문서'}.${row.ext}` : doc.name, { skipUnsavedGuard: true })
      } catch {
        return '문서를 열지 못했습니다'
      }
      await ed._request('chrome.set', { visibility: { menu: write, toolbar: write, statusbar: true } }).catch(() => {})
      // 고치지 않은 것까지 고친 것으로 보지 않게, 막 열었을 때 꺼낸 것을 기준으로 둔다
      const fresh = write && !row.dirty
      let look = null
      try {
        if (fresh) look = await ed.exportHwpx()
      } catch {
        return '고칠 수 있게 열지 못했습니다. 새로고침하고 다시 눌러 주세요'
      }
      now.current = { key, draft: write ? id : '', told: false, look }
      free.current = release
      mine.current = write ? id : ''
      release = null
      return ''
    } finally {
      release?.()
    }
  }

  // 빨리 바꿔 누르면 마지막에 고른 것만 넣는다
  useEffect(() => {
    if (!ed) return
    if (!key) { // 닫았거나 엑셀을 열러 갔다. 쓰던 것은 바로 보관한다
      want.current = ''
      run(async () => {
        const left = await keep(ed)
        if (!shut || want.current) return
        empty(left)
        await leave()
      }).catch(() => {})
      return
    }
    const me = id + key
    want.current = me
    run(async () => {
      if (want.current !== me) return
      if (now.current.key !== key) {
        setState('open')
        fail.current = ''
        const no = await put(kind === 'draft', me)
        if (no === 'skip') return setState('open')
        if (no) {
          fail.current = no
          setAt(key)
          return setState(no)
        }
      }
      if (kind === 'doc') await go(ed, doc)
      else if (spot?.id === id && spot !== went.current) {
        went.current = spot
        await go(ed, spot)
      }
      if (want.current !== me) return
      setAt(key)
      setState('')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed, id, key, tick, spot, shut])

  const late = state === 'open' || at !== key
  const ready = !!view && !state && !late
  // 다 열리면 바로 쓸 수 있게 자판을 준다. 편집기가 스스로 가져가게 두면 찾기 칸에 치던 글자가 문서로 들어간다
  useEffect(() => {
    if (ready && !writing() && !document.activeElement?.closest('.list .row,.dirs .n')) box.current.querySelector('iframe')?.focus()
  }, [ready])
  return (
    <>
      <div className="editor" ref={box} inert={!ready} />
      {view && (state || late || veil) && <div className="cover" role="status">{(late || veil) && ed ? '여는 중' : state || '여는 중'}</div>}
    </>
  )
}

// 모아 둔 파일이면 그 건이 있는 자리로 옮긴다
async function go(ed, doc) {
  if (doc.of === 1 || !doc.at) return
  const [section, paragraph, length] = doc.at
  try {
    await ed.focusTarget({ kind: 'body_paragraph', section, paragraph, charOffset: 0, length })
  } catch { /* 못 옮기면 첫 쪽에 둔다 */ }
}
