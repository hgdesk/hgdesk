// 파일 목록에서 탐색기처럼: 여러 개 고르기, 복사·잘라내기·붙여넣기, 이름 바꾸기, 삭제
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sure } from '../공통/Dialog.jsx'
import { field } from '../공통/field.js'
import { isDoc } from '../공통/kind.js'
import { toast } from '../공통/ui.jsx'
import { askWrite, bringTo, copyTo, countTrash, getState, moveTo, scan, trashFile } from '../폴더/store.js'
import { editingAny } from '../새로쓰기/drafts.js'

const TYPE = 'application/x-hgdesk' // 윈도우 클립보드에 함께 적는 우리 표시. 다른 곳에서 새로 복사하면 저절로 지워진다
const KEPT = '공동작업을 끝낸 뒤 다시 눌러 주세요'
const FIRST = '고치던 내용을 먼저 저장하거나 취소해 주세요'
const say = (n, name) => (n > 1 ? `파일 ${n}개를 ` : `「${name}」 `)
const full = '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
const list = () => document.activeElement?.closest('.list')

// 다른 탭에서 복사한 것도 받는다. 모양이 다르면 버린다
function parse(raw) {
  try {
    const c = JSON.parse(raw)
    const ok = c.items.every((i) => typeof i.name === 'string' && isDoc(i.name) && Array.isArray(i.dir) && i.dir.every((d) => typeof d === 'string') && getState().folders.some((f) => f.id === i.fid))
    return ok && c.items.length ? { id: String(c.id), cut: !!c.cut, items: c.items } : null
  } catch {
    return null
  }
}

// files = 지금 보이는 파일들(문서), 파일마다 한 줄로 보일 때만. at = 고른 폴더의 key('' 이면 없음), scope = 목록이 바뀌면 달라지는 글
// kept = 공동작업에서 쓰는 파일들. 옮기거나 이름을 바꾸거나 지우지 않는다
// openKey = 연 파일, show(key) = 그 파일을 연다(''이면 닫는다), swap(새 key) = 연 파일이 옮겨 감, settle(key) = 방금 친 것까지 보관
// fresh(keys) = 공동작업의 파일을 최신본으로 맞춘 뒤의 key 들. 못 하면 null
export function useFiles({ kept, files, at, scope, openKey, show, swap, settle, fresh }) {
  const [sel, setSel] = useState({ scope: '', keys: new Set(), from: '' })
  const [clip, setClip] = useState(null) // 복사하거나 잘라낸 것 { id, cut, items }
  const [note, setNote] = useState('') // 하고 있는 일
  const [menu, setMenu] = useState(null)
  const [naming, setNaming] = useState('') // 이름을 바꾸는 파일의 key
  const [mailing, setMailing] = useState(null) // 메일에 붙일 파일들
  const busy = useRef(false)
  const take = useRef('') // 지금 하려는 것 copy·cut
  const picked = useMemo(() => (sel.scope === scope ? files.filter((x) => sel.keys.has(x.file.key)).map((x) => x.file.key) : []), [sel, scope, files])
  const chosen = picked.length ? picked : files.some((x) => x.file.key === openKey) ? [openKey] : []
  const choose = (keys, from) => setSel({ scope, keys: new Set(keys), from })
  const clear = () => choose([], '')
  const follow = (key) => { swap(key); hold(true) } // 옮긴 자리에서 다시 여는 동안에도 자판은 목록에
  const cutKeys = useMemo(() => new Set(clip?.cut ? clip.items.map((i) => [i.fid, ...i.dir, i.name].join('/')) : []), [clip])

  // 파일 줄을 눌렀다. Ctrl = 하나씩 더하고 빼기, Shift = 거기까지 모두. 그냥 누르면 여는 것이라 false
  const press = (x, e) => {
    const { key } = x.file
    if (e.shiftKey) {
      const all = files.map((y) => y.file.key)
      const from = sel.scope === scope && all.includes(sel.from) ? sel.from : all.includes(openKey) ? openKey : key
      const [a, b] = [all.indexOf(from), all.indexOf(key)].sort((p, q) => p - q)
      choose(all.slice(a, b + 1), from)
      return true
    }
    if (e.ctrlKey || e.metaKey) {
      choose(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key], key)
      return true
    }
    choose([], key)
    return false
  }

  // 한 번에 하나씩. 도는 동안 다시 누른 것은 무시한다
  const work = async (fn) => {
    if (busy.current) return
    busy.current = true
    try {
      await fn()
    } finally {
      busy.current = false
      setNote('')
    }
  }
  const holding = async (keys) => { // 고치던 파일들
    const out = []
    for (const key of keys) {
      const f = getState().files.get(key)
      await settle(key)
      if (f && await editingAny(f.fid, f.dir, f.name)) out.push(key)
    }
    return out
  }

  const grab = async (cut) => {
    if (!chosen.length) return
    take.current = cut ? 'cut' : 'copy'
    document.execCommand('copy')
    take.current = ''
  }

  const paste = (c, to) => work(async () => {
    if (c.cut && c.items.some((i) => kept.has([i.fid, ...i.dir, i.name].join('/')))) return toast(KEPT)
    const [fid, ...dir] = to.split('/')
    const mine = clip?.id === c.id ? clip : c // 이 탭에서 일부를 이미 옮겼으면 남은 것만
    if (!mine.items.length) return toast('이미 옮겼습니다')
    try {
      await askWrite([fid, ...(c.cut ? mine.items.map((i) => i.fid) : [])])
    } catch {
      return toast('붙여넣기를 다시 하고 파일 수정을 허락해 주세요')
    }
    const done = []
    const left = []
    let err = null
    let held = 0
    let stay = 0
    let last = ''
    for (const [i, x] of mine.items.entries()) {
      if (mine.items.length > 1) setNote(`${mine.items.length}개 중 ${i + 1}개 ${c.cut ? '옮기는' : '복사하는'} 중`)
      const key = [x.fid, ...x.dir, x.name].join('/')
      try {
        if (c.cut && (await holding([key])).length) { held++; left.push(x); continue }
        const r = c.cut ? await moveTo(x, { fid, dir }, (k) => { if (key === openRef.current) follow(k) }) : await copyTo(x, { fid, dir })
        if (r.stay) { stay++; continue }
        if (r.name !== x.name) last = r.name
        done.push(r)
      } catch (e) {
        err = e
        left.push(x)
      }
    }
    if (c.cut) setClip({ ...c, items: left })
    if (err) scan()
    if (done.length && to === at) choose(done.map((r) => r.key), done.at(-1).key)
    const did = c.cut ? '옮겼습니다' : '붙여넣었습니다'
    const why = held ? FIRST
      : !err ? ''
        : err.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
          : err.message === 'CHANGED' ? '잘라낸 뒤 파일이 바뀌었습니다. 다시 잘라내 주세요'
            : err.name === 'QuotaExceededError' ? full
              : err.message === 'BACKUP' ? '이력을 옮기지 못해 파일을 그대로 두었습니다. 폴더를 확인하고 다시 붙여넣어 주세요'
                : '그 파일을 연 프로그램을 닫고 다시 붙여넣어 주세요'
    if (left.length) toast(mine.items.length > 1 ? `파일 ${mine.items.length}개 중 ${left.length}개를 ${c.cut ? '옮기지' : '붙여넣지'} 못했습니다. ${why}` : why)
    else if (!done.length) toast(stay ? '이미 이 폴더에 있습니다' : '')
    else toast(done.length === 1 && last ? `같은 이름이 있어 「${last}」로 ${did}` : say(done.length, done[0].name) + did)
  })

  // 탐색기에서 복사한 파일들
  const bring = (all, to) => work(async () => {
    const [fid, ...dir] = to.split('/')
    const good = all.filter((f) => isDoc(f.name))
    if (!good.length) return toast('한글(hwp, hwpx), 엑셀(xls, xlsx), 워드(doc, docx), PDF, md 파일만 붙여넣을 수 있습니다')
    try {
      await askWrite([fid])
    } catch {
      return toast('붙여넣기를 다시 하고 파일 수정을 허락해 주세요')
    }
    const done = []
    let err = null
    for (const [i, f] of good.entries()) {
      if (good.length > 1) setNote(`${good.length}개 중 ${i + 1}개 복사하는 중`)
      try {
        done.push(await bringTo(f, { fid, dir }))
      } catch (e) {
        err = e
      }
    }
    scan()
    const miss = all.length - done.length
    if (done.length && to === at) choose(done.map((r) => r.key), done.at(-1).key)
    if (err) toast(`${good.length > 1 ? `파일 ${good.length}개 중 ${good.length - done.length}개를 ` : ''}붙여넣지 못했습니다. ${err.name === 'QuotaExceededError' ? full : '탐색기에서 다시 복사해 붙여넣어 주세요'}`)
    else toast(say(done.length, done[0].name) + '붙여넣었습니다' + (miss ? `. 열 수 없는 형식 ${miss}개는 뺐습니다` : ''))
  })

  // 휴지통으로 옮긴다. 연 파일이 들어 있으면 목록의 다음 파일을 연다
  const remove = (keys) => work(async () => {
    const names = keys.map((k) => getState().files.get(k)?.name)
    if (!keys.length || names.includes(undefined)) return
    if (keys.some((k) => kept.has(k))) return toast(KEPT)
    if ((await holding(keys)).length) return toast(FIRST)
    const n = keys.length
    if (!await sure({ title: n > 1 ? `파일 ${n}개를 삭제할까요?` : `「${names[0]}」 파일을 삭제할까요?`, text: '휴지통에서 되살릴 수 있습니다', yes: '삭제', danger: true })) return
    const gone = new Set(keys)
    const i = files.findIndex((x) => x.file.key === openRef.current)
    const next = files.slice(i + 1).find((x) => !gone.has(x.file.key)) || files.slice(0, Math.max(i, 0)).findLast((x) => !gone.has(x.file.key))
    let err = null
    let bad = 0
    for (const [k, key] of [...keys].sort((a, b) => (a === openRef.current) - (b === openRef.current)).entries()) { // 연 파일은 맨 나중에
      if (n > 1) setNote(`${n}개 중 ${k + 1}개 삭제하는 중`)
      try {
        await trashFile(key, () => { if (key === openRef.current) { show(next?.id || ''); hold(true) } })
      } catch (e) {
        err = e
        bad++
        if (e.message === 'NOTOPEN') { bad = n - k; break }
      }
    }
    await countTrash()
    if (!err) {
      clear()
      return toast(`${say(n, names[0])}휴지통으로 옮겼습니다`)
    }
    if (err.name === 'NotFoundError') scan()
    const why = err.message === 'NOTOPEN' ? '삭제를 다시 누르고 파일 수정을 허락해 주세요'
      : err.name === 'NotFoundError' ? '파일을 찾지 못해 목록을 새로 읽었습니다. 다시 골라 주세요'
        : err.name === 'QuotaExceededError' ? '휴지통에 둘 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
          : '그 파일을 연 프로그램을 닫고 다시 눌러 주세요'
    toast(n > 1 ? `파일 ${n}개 중 ${bad}개를 삭제하지 못했습니다. ${why}` : why.startsWith('그 파일') ? '삭제하지 못했습니다. ' + why : why)
  })

  const mail = (keys) => work(async () => {
    if ((await holding(keys)).length) return toast(FIRST)
    const all = (fresh ? await fresh(keys) : keys)?.map((k) => getState().files.get(k)).filter(Boolean)
    if (all?.length) setMailing(all)
  })

  const rename = (key) => work(async () => {
    if (kept.has(key)) return toast(KEPT)
    if ((await holding([key])).length) return toast(FIRST)
    setNaming(key)
  })
  // → 창에 알려 줄 말
  const saveName = async (stem) => {
    const f = getState().files.get(naming)
    if (busy.current) return '잠시 뒤 다시 눌러 주세요'
    if (!f) return '파일이 없습니다. 창을 닫고 다시 골라 주세요'
    let why = ''
    await work(async () => {
      try {
        const r = await moveTo(f, { fid: f.fid, dir: f.dir }, (k) => { if (naming === openRef.current) follow(k) }, stem)
        choose(naming === openRef.current || r.key === openRef.current ? [] : [r.key], r.key)
        toast(`「${r.name}」 이름을 바꿨습니다`)
      } catch (e) {
        if (e.name === 'NotFoundError') scan()
        why = e.message === 'HAVE' ? '이미 있으니 다른 이름을 입력해 주세요'
          : e.message === 'CASE' ? '대소문자 말고 다른 글자도 바꿔 주세요'
            : e.message === 'NOTOPEN' ? '[바꾸기]를 다시 누르고 파일 수정을 허락해 주세요'
              : e.name === 'QuotaExceededError' ? '디스크를 비우고 다시 눌러 주세요'
                : e.name === 'NotFoundError' ? '파일이 없습니다. 창을 닫고 다시 골라 주세요'
                  : '그 파일을 연 프로그램을 닫고 다시 눌러 주세요'
      }
    })
    return why
  }

  const pasteItem = (to) => ({
    name: '붙여넣기', key: !clip?.items.length ? 'Ctrl+V' : clip.items.length > 1 ? clip.items.length + '개' : clip.items[0].name,
    run: () => (clip?.items.length ? paste(clip, to) : toast('Ctrl+V를 눌러 붙여넣어 주세요')), // 탐색기에서 복사한 것은 자판으로만 받을 수 있다
  })
  // 오른쪽 단추. x = 파일(문서), 빈 곳이면 없음
  const listMenu = (e, x) => {
    e.preventDefault()
    e.stopPropagation()
    let keys = []
    if (x) {
      keys = chosen.includes(x.file.key) ? chosen : [x.file.key]
      if (!chosen.includes(x.file.key)) choose(keys, x.file.key)
    }
    const items = [
      ...(keys.length ? [{ name: '복사', key: 'Ctrl+C', run: () => now.current.grab(false) }, { name: '잘라내기', key: 'Ctrl+X', run: () => now.current.grab(true) }] : []),
      ...(at ? [pasteItem(at)] : []),
      ...(keys.length === 1 ? [{ name: '이름 바꾸기', key: 'F2', run: () => rename(keys[0]) }] : []),
      ...(keys.length ? [{ name: '메일로 보내기', run: () => mail(keys) }] : []),
      ...(keys.length ? [{ name: '삭제', key: 'Delete', run: () => remove(keys) }] : []),
    ]
    if (items.length) setMenu({ x: e.clientX, y: e.clientY, items })
  }
  const folderMenu = (e, key) => {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, items: [pasteItem(key)] })
  }

  // 자판과 클립보드. 폴더 칸이나 목록에 있을 때만 듣는다(문서 안의 Ctrl+C 는 문서의 것)
  const openRef = useRef(openKey)
  const now = useRef(null)
  useEffect(() => {
    openRef.current = openKey
    now.current = { chosen, files, at, clip, grab, paste, bring, remove, rename, choose, clear }
  })
  useEffect(() => {
    const key = (e) => {
      const a = e.target.closest?.('.list,.dirs')
      if (!a || e.altKey || e.target.closest('dialog,input,[popover]')) return
      const n = now.current
      const inList = a.classList.contains('list')
      const ctrl = e.ctrlKey || e.metaKey
      const act = ctrl && !e.shiftKey ? { KeyX: () => (inList ? n.grab(true) : toast('파일만 잘라낼 수 있습니다')), KeyA: inList && (() => n.choose(n.files.map((x) => x.file.key), n.files[0]?.file.key || '')) }[e.code]
        : !ctrl && !e.shiftKey && inList ? { F2: () => n.chosen.length === 1 && n.rename(n.chosen[0]), Delete: () => n.remove(n.chosen), Escape: () => { n.clear(); setClip((c) => (c?.cut ? null : c)) } }[e.key]
          : null
      if (ctrl && e.code === 'KeyV' && e.repeat) return e.preventDefault() // 누르고 있으면 한 번만
      if (!act || !(n.files.length || !inList)) return
      e.preventDefault()
      if (!e.repeat) act()
    }
    const copy = (e) => {
      const n = now.current
      if (!take.current && document.activeElement?.closest('.dirs')) return toast('파일만 복사할 수 있습니다')
      if (!(take.current || list()) || !n.chosen.length) return
      e.preventDefault()
      const cut = take.current === 'cut'
      const items = n.chosen.map((k) => getState().files.get(k)).filter(Boolean).map(({ fid, dir, name, size, mtime }) => ({ fid, dir, name, size, mtime }))
      if (!items.length) return
      const c = { id: crypto.randomUUID(), cut, items }
      e.clipboardData.setData('text/plain', items.map((i) => i.name).join('\r\n'))
      e.clipboardData.setData(TYPE, JSON.stringify(c))
      setClip(c)
      toast(say(items.length, items[0].name) + (cut ? '잘라냈습니다' : '복사했습니다'))
    }
    const drop = (e) => {
      const a = document.activeElement
      if (document.querySelector('dialog[open]') || !(a?.closest('.list,.dirs') || (a === document.body && getSelection().isCollapsed)) || a.closest('input')) return
      const raw = e.clipboardData.getData(TYPE)
      const all = [...e.clipboardData.files]
      if (!raw && !all.length) return
      e.preventDefault()
      const n = now.current
      if (!n.at) return toast('왼쪽에서 붙여넣을 폴더를 골라 주세요')
      if (!raw) return n.bring(all, n.at)
      const c = parse(raw)
      if (c) n.paste(c, n.at)
      else toast('파일을 찾지 못했습니다. 다시 복사해 주세요')
    }
    document.addEventListener('keydown', key)
    document.addEventListener('copy', copy)
    document.addEventListener('paste', drop)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('copy', copy)
      document.removeEventListener('paste', drop)
    }
  }, [])

  return { picked, cutKeys, note, press, remove, clear, listMenu, folderMenu, menu, closeMenu: useCallback(() => setMenu(null), []), naming: naming && getState().files.get(naming)?.name, saveName, endName: () => setNaming(''), mail, mailing, endMail: () => setMailing(null) }
}

// 문서가 열리는 동안 목록과 글 쓰는 칸에서 자판을 가져가지 않게 한다. 그래야 파일을 누르고 바로 Ctrl+C 를 쓰고, 찾기 칸에 치던 글이 문서로 들어가지 않는다
// 다 열리고 나면 건드리지 않는다. 열리는 동안 문서 쪽을 누르거나 Tab 으로 옮겨 가도 그대로 둔다
const AFTER = 150 // 다 열린 뒤 이만큼은 더 본다(문서는 가림막이 걷히는 순간 가져간다)
let hold = () => {} // hold(문서를 여는 것인가)
export function useStay() {
  useEffect(() => {
    let last = null // 자판을 돌려줄 단추나 칸
    let until = 0
    let opening = false // 문서가 열리는 중. 폴더만 누른 것이면 아니다
    let end = 0 // 열리지 않는 문서면 여기까지만 본다
    let timer = 0
    const inside = (e) => e?.closest?.('.list .row,.dirs .n') // 새 문서 같은 단추는 빼서 바로 쓸 수 있게 한다
    const look = () => {
      if (Date.now() < end && [...document.querySelectorAll('.work .cover')].some((c) => c.checkVisibility({ visibilityProperty: true }))) { // 안 보이는 엑셀 자리의 가림막은 세지 않는다
        opening = true
        until = Date.now() + AFTER
      }
      if (!last || Date.now() > until) return clearInterval(timer)
      if (!opening) return
      const a = document.activeElement
      if (!a || (a !== document.body && !a.closest('.work'))) return // 지운 줄에 있었으면 body 로 가 있다
      if (field(last) && a === document.body) return // 칸은 문서가 가져간 때만 돌려준다
      const to = last.isConnected ? last : field(last) ? null : document.querySelector('.list .row.on .open')
      to?.focus({ preventScroll: true })
    }
    hold = (now) => {
      opening = now
      until = Date.now() + AFTER
      end = Date.now() + 60000
      clearInterval(timer)
      timer = setInterval(look, 40)
    }
    const down = (e) => {
      if (field(e.target)) return enter(e) // 이미 있던 칸을 다시 누르면 focusin 이 오지 않는다
      if (e.target.closest?.('.menu,dialog')) return
      last = inside(e.target) ? e.target.closest('button') || last : null
      if (last) hold(false)
    }
    const key = (e) => {
      if (e.key === 'Tab') last = null
      else if (inside(e.target)) { last = e.target; hold(false) }
    }
    const click = (e) => { if (last && inside(e.target)) hold(!!e.target.closest('.row')) }
    const enter = (e) => { if (field(e.target)) { last = e.target; hold(true) } }
    // 문서가 자판을 가져가면 다음 글자를 치기 전에 바로 돌려준다. 칸이 없어졌거나 사용자가 문서를 누른 것이면 잊는다
    // 가져가는 바로 그 자리에서 돌려놓으면 크롬이 받아 주지 않아 한 박자 뒤에 한다
    const exit = () => setTimeout(() => {
      if (!field(last)) return
      if (last.isConnected) look()
      if (document.activeElement !== last) last = null
    })
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('click', click, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('focusin', enter)
    window.addEventListener('blur', exit)
    return () => {
      hold = () => {}
      clearInterval(timer)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('click', click, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('focusin', enter)
      window.removeEventListener('blur', exit)
    }
  }, [])
}
