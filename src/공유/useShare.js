// 화면이 쓰는 공동작업의 상태와 하는 일. 공동작업의 문서는 열면 바로 모두가 함께 쓰고, 쓰는 대로 서버에 올라간다(live.js)
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { bare } from '../공통/kind.js'
import { sure } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { save as download } from '../메일/hand.js'
import { changes } from '../새로쓰기/DraftBar.jsx'
import { dropDraft } from '../새로쓰기/drafts.js'
import { allowWrite, getState, scan } from '../폴더/store.js'
import { afresh, begin, end, fileOf, find, forget, getShares, giveUp, keyOf, leave, loadShares, MAX, onGone, save, sits, subscribe, tail, titleOf, toFolder } from './shares.js'

export const NAME = 'hgdesk-name' // 지난번에 넣은 내 이름

export const why = (e) => ({
  NET: '인터넷 연결을 확인하고 다시 눌러 주세요', MANY: '오늘은 더 할 수 없습니다. 내일 다시 눌러 주세요', FULL: '지금은 공동작업을 시작할 수 없습니다. 내일 다시 눌러 주세요',
  CROWD: '5명까지 함께할 수 있습니다', BIG: '10MB보다 큰 문서로는 공동작업을 할 수 없습니다', END: '공동작업이 끝났습니다', DUE: '마감을 다시 골라 주세요',
  STALE: '새로고침한 뒤 다시 눌러 주세요', OLD: '다른 사람이 쓰고 있어 끝내지 못했습니다. 잠시 뒤 다시 눌러 주세요', GONE: '이미 나간 사람입니다', NOTOPEN: '문서가 다 열린 뒤 다시 눌러 주세요',
})[e.message] || '하지 못했습니다. 다시 눌러 주세요'

export const RISKY = { title: '그래도 공동작업을 시작할까요?', text: '저장하면 모양이 달라질 수 있는 문서입니다', yes: '시작' }
const SETTLE = 5e3 // 마감 바로 앞에 친 글들이 서로 닿기를 기다리는 동안

// openId = 연 문서(공동작업의 문서는 share:번호), go(id) = 문서를 연다, again() = 연 문서를 다시 열어 본다, views() = { draft: 고치는 문서의 화면, live(형식): 공동작업 문서의 화면 }, mail(key) = 메일첨부 창을 연다
export function useShare({ openId, draft, go, again, views, mail }) {
  const shares = useSyncExternalStore(subscribe, getShares)
  const [box, setBox] = useState(null) // 열린 창 { kind: begin 방 열기 | panel 초대 | end 끝내기, no }
  const [tip, setTip] = useState('') // 먼저 저장하라고 알린 문서
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState('') // 허락을 기다리는 창을 띄운 번호
  const [still, setStill] = useState(null) // 마감이 지난 문서. 보기로만 연다 { no, n, bytes, lost }
  const [loaded, setLoaded] = useState(false)
  const work = useRef(false)

  const no = openId.startsWith('share:') ? openId.slice(6) : ''
  const s = shares.find((x) => x.no === no && x.state === 'in') || null
  // 문서 위에 알릴 것: live 는 알리지 않는다, late 마감이 지남, off 끊김, barred 이어 두는 줄이 막힌 인터넷, full 서버가 더 받지 않음, old 새 판을 쓰는 사람이 있어 새로고침해야 함, over 끝났는데 못 올린 글이 있음, lost 오래 끊겨 못 올린 글을 합칠 수 없음
  const state = !s ? '' : s.over ? 'over' : s.lost ? 'lost' : s.late ? 'late' : s.old ? 'old' : s.linked === undefined ? '' : !s.linked ? s.online && s.barred ? 'barred' : 'off' : s.full ? 'full' : 'live'

  const doing = async (fn) => {
    if (work.current) return false
    work.current = true
    setBusy(true)
    try {
      return await fn()
    } catch (e) {
      toast(e.say || why(e))
      return false
    } finally {
      work.current = false
      setBusy(false)
    }
  }
  const latest = useRef(null)
  useEffect(() => { latest.current = { openId, go, again, mail, still } })

  useEffect(() => {
    loadShares().then(() => setWaiting(getShares().find((x) => x.state === 'wait')?.no || '')).catch(() => toast('공동작업을 불러오지 못했습니다. 새로고침해 주세요')).finally(() => setLoaded(true))
    return onGone((x, how) => {
      const at = latest.current
      const left = find(x.no) // 못 올린 글이 있어 남겨 둔 것
      if (at.openId === 'share:' + x.no && !left) at.go(x.owner ? keyOf(x) + '#1' : '')
      toast(x.state === 'wait' ? how === 'no' ? '시작한 사람이 허락하지 않았습니다' : '이미 끝난 공동작업입니다' : `「${titleOf(x)}」 ${how === 'no' ? '공동작업에서 빠졌습니다' : '공동작업이 끝났습니다'}`)
    })
  }, [])

  // 허락을 받으면 바로 연다. 기다리는 창을 닫았으면 알리기만 한다
  const hoping = useRef([])
  useEffect(() => {
    for (const n of hoping.current) {
      const x = shares.find((y) => y.no === n)
      if (waiting === n && x?.state !== 'wait') setWaiting('')
      if (x?.state !== 'in') continue
      if (waiting === n) go('share:' + n)
      else toast('시작한 사람이 허락했습니다. [공동작업]에서 열어 주세요')
    }
    hoping.current = shares.filter((x) => x.state === 'wait').map((x) => x.no)
  }, [shares]) // eslint-disable-line react-hooks/exhaustive-deps

  // 끊겼다 이어지면 못 연 문서를 다시 열어 본다
  useEffect(() => { if (s?.online && !sits.has(no)) latest.current.again() }, [s?.online]) // eslint-disable-line react-hooks/exhaustive-deps

  // 마감이 지나면 마지막까지 든 것을 받아 보기로 바꾼다. 끊겨서 못 받으면 다시 이어질 때 한다
  const frozen = still?.no === no
  useEffect(() => setStill(null), [no])
  useEffect(() => {
    if (!s?.late || !s.linked || frozen || busy) return undefined
    let alive = true
    const t = setTimeout(() => {
      sits.get(no)?.settled().then((r) => { if (alive) setStill({ no, ...r }) }, () => {})
    }, Date.now() < s.due + 6 * SETTLE ? SETTLE : 0)
    return () => { alive = false; clearTimeout(t) }
  }, [no, s?.late, s?.linked, frozen, busy]) // eslint-disable-line react-hooks/exhaustive-deps

  // 편집기에 열 문서. 방의 모습을 듣거나, 닿지 않는 것을 안 뒤에 연다
  const ready = !!s && (!!s.room || s.online === false || !!s.over || !!s.lost)
  const doc = useMemo(() => (ready && !frozen ? { id: 'share:' + no, no, ext: s.file.ext, round: s.round || 0 } : null), [ready, frozen, no, s?.round]) // eslint-disable-line react-hooks/exhaustive-deps

  const look = useMemo(() => (frozen && s ? { id: 'share:' + no, n: 1, of: 1, name: s.file.name, file: { key: 'share:' + no, mtime: still.n, h: { getFile: async () => fileOf(s, still.bytes) } } } : null), [frozen, no]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (n) => (find(n)?.state === 'wait' ? setWaiting(n) : go('share:' + n))
  // 지금 편집기에 든 그 문서. 다른 문서를 보고 있으면 먼저 연다
  const sitOf = async (n) => {
    if (openId !== 'share:' + n) go('share:' + n)
    return views().live(find(n).file.ext).live(n)
  }
  // 그 문서 { n, bytes, lost }. all = 함께 쓰는 것이 모두 든 것이어야 한다
  const grab = async (n, all) => {
    if (latest.current.still?.no === n) return latest.current.still
    const sit = await sitOf(n)
    return all ? sit.settled() : sit.out()
  }

  // [공동작업 시작]
  const press = () => doing(async () => {
    const d = await views().draft.flush(draft.id)
    if (d.dirty || !d.saved) return setTip(d.id)
    if (d.bytes.length > MAX) throw new Error('BIG')
    if (d.ext.startsWith('hwp') && !d.fine && await changes(d) && !await sure(RISKY)) return false
    return setBox({ kind: 'begin', name: d.saved.name })
  })
  const start = ({ name, task, due }) => doing(async () => {
    const view = views().draft
    const d = await view.flush(draft.id)
    if (d.dirty) { setBox(null); return setTip(d.id) }
    localStorage.setItem(NAME, name)
    const n = await begin({ name, task, due, file: { name: d.saved.name, ext: d.ext }, place: { fid: d.fid, root: d.root, dir: d.dir, target: d.target }, bytes: d.bytes })
    view.forget(d.id)
    go('share:' + n)
    await dropDraft(d.id).catch(() => {})
    setBox({ kind: 'panel', no: n })
    return true
  })

  // 휴대폰에서 고른 파일로 시작한다. 넣을 폴더가 없으니 마치면 [내보내기]로 꺼낸다
  const startFile = ({ name, due, file: { bytes, ...file } }) => doing(async () => {
    localStorage.setItem(NAME, name)
    navigator.storage?.persist?.().catch(() => {}) // 휴대폰이 자리를 비울 때 이 문서를 지우지 않게 부탁한다
    go('share:' + await begin({ name, task: bare(file.name).slice(0, 40), due, file, bytes }))
    return true
  })
  // 휴대폰의 [내보내기]. 지금 문서 { f: 파일, n: 몇 번째 고친 것까지 들었나, lost }
  const pack = async () => {
    const { bytes, n, lost } = await grab(no, find(no).linked)
    return { f: fileOf(s, bytes), n, lost }
  }
  const packed = (n) => { if (s?.owner && n !== undefined) save(no, { synced: n }) }
  // 휴대폰의 [끝내기]. 내보내지 않은 것이 있으면 알린다
  const wipe = (n) => doing(async () => {
    const at = await tail(n)
    const text = `${find(n).synced < at ? '내보내지 않은 내용이 있습니다. ' : ''}올린 문서와 대화가 지워지고 되살릴 수 없습니다`
    if (!await sure({ title: '공동작업을 끝낼까요?', text, yes: '끝내기', danger: true })) return false
    await end(n, at)
    toast('공동작업을 끝냈습니다')
    return true
  })

  // 내 폴더의 파일을 지금 문서로 맞춘다. all = 함께 쓰는 것이 모두 든 것이어야 한다(끝낼 때, 메일에 붙일 때)
  const settle = async (n, all) => {
    if (!await allowWrite(find(n).place.root)) throw Object.assign(new Error(''), { say: '다시 누르고 파일 수정을 허락해 주세요' })
    const r = await grab(n, all || find(n).linked)
    if (r.n !== undefined && r.n === find(n).synced) return find(n).place.target // 이미 저장한 것이다
    try {
      const f = await toFolder(n, r)
      scan()
      return f
    } catch (e) {
      throw Object.assign(e, { say: '내 폴더에 저장하지 못했습니다. 그 파일을 연 프로그램을 닫고 다시 눌러 주세요' })
    }
  }
  const saved = (r) => toast(r.apart ? `원래 꾸밈 일부가 빠져 「${r.name}」로 따로 저장했습니다` : r.other ? `다른 곳에서 고친 파일이라 「${r.name}」로 따로 저장했습니다` : `「${r.name}」 저장했습니다`)
  // [저장]과 Ctrl+S. 초대받은 사람은 저장할 폴더가 없다
  const keep = () => {
    if (state === 'over' || state === 'lost') return apart()
    if (!s.place) return toast('쓰는 대로 저장됩니다')
    return doing(async () => { saved(await settle(no)); return true })
  }
  const folder = (n) => doing(async () => { saved(await settle(n, true)); return true })
  // [닫기]. 방 연 사람이면 내 폴더의 파일도 맞춰 둔다. 못 해도 글은 공동작업에 있다
  const close = async (to) => {
    const sit = sits.get(no)
    const may = async () => await find(no).place.root.queryPermission?.({ mode: 'readwrite' }) !== 'prompt' // 닫으면서 허락을 묻지는 않는다
    if (s?.place && !s.over && !s.lost && (frozen || (sit && s.linked)) && await may()) {
      const r = await doing(() => settle(no))
      if (r?.apart || r?.other) saved(r) // 새 파일이 생겼으면 알린다
    }
    go(to)
  }
  // 메일에 붙일 파일들. 공동작업에서 쓰는 것은 최신본을 내 폴더에 저장하고, 새 이름으로 저장했으면 그 파일로 바꾼다. 못 하면 알리고 null
  const fresh = async (keys) => {
    const mineOf = (k) => getShares().find((x) => x.owner && !x.over && keyOf(x) === k)
    if (!keys.some(mineOf)) return keys
    const out = []
    const done = await doing(async () => {
      for (const k of keys) {
        const x = mineOf(k)
        if (x && x.online === false) throw new Error('NET') // 최신본인지 알 수 없다
        if (x) await settle(x.no, true)
        out.push(x ? keyOf(find(x.no)) : k)
      }
      for (let i = 0; i < 3 && out.some((k) => !getState().files.has(k)); i++) await scan()
      return true
    })
    return done ? out : null
  }
  // [저장하고 끝내기]. post = 메일첨부 창까지 연다
  const stop = (n, post) => doing(async () => {
    let at = ''
    let r = null
    for (let i = 0; ; i++) {
      const f = await settle(n, true)
      if (f.apart) r = f
      at = keyOf(find(n)) // 새 이름으로 저장했을 수 있다
      try {
        await end(n)
        break
      } catch (e) {
        if (e.message !== 'OLD' || i > 4) throw e // 저장하는 사이 누가 더 고쳤으면 그것까지 저장하고 다시
        setStill(null)
        latest.current.still = null
      }
    }
    setBox(null)
    await scan()
    for (let i = 0; i < 3 && !getState().files.has(at); i++) await scan()
    go(at + '#1')
    if (r) saved(r)
    else toast('공동작업을 끝냈습니다')
    if (post) latest.current.mail(at)
    return true
  })
  // [나가기]
  const quit = (n) => doing(async () => {
    if (!await sure({ title: '공동작업에서 나갈까요?', text: '다시 들어오려면 허락을 받아야 합니다', yes: '나가기', danger: true })) return false
    setBox(null)
    if (n === no) go('')
    await leave(n)
    return true
  })
  // [새로고침]. 쓰던 글을 이 컴퓨터에 적어 둔 뒤에
  const refresh = () => doing(async () => { await sits.get(no)?.leave(); location.reload(); return true })
  // [내 컴퓨터에 받기]. 지금 화면의 것
  const bytes = async () => (await grab(no)).bytes
  const take = () => doing(async () => { download([fileOf(s, await bytes())]); return true })
  // [따로 저장]. 합칠 수 없게 된 내 글을 새 파일로 내려받는다
  const apart = () => doing(async () => {
    download([fileOf(s, await bytes(), ' 따로 저장')])
    if (!await sure({ title: '여기 남은 내용을 지울까요?', text: '내려받은 파일을 먼저 확인해 주세요', yes: '지우기', no: '남겨 두기', danger: true })) return false
    if (s.over) {
      go(s.owner ? keyOf(s) + '#1' : '')
      await forget(no)
    } else await afresh(no)
    return true
  })

  return {
    shares, loaded, startFile, pack, packed, wipe, no, s, state, doc, still: look, busy, box, setBox, waiting, setWaiting, open, press, start, keep, close, folder, fresh, stop, quit, take, apart, refresh, cancel: () => { giveUp(); setBox(null) },
    tip: tip && tip === draft?.id && (draft.dirty || !draft.saved) ? '저장한 뒤 눌러 주세요' : '',
    load: async () => ({ bytes: await bytes(), draft: true, n: 1, of: 1, name: bare(s.file.name) }),
  }
}
