import { flushSync } from 'react-dom'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { APP_NAME, SHARE } from './config.js'
import { Sure, sure } from './공통/Dialog.jsx'
import Menu from './공통/Menu.jsx'
import { Toast, toast } from './공통/ui.jsx'
import Folders, { pickFolder } from './폴더/Folders.jsx'
import NewFolder from './폴더/NewFolder.jsx'
import Start from './폴더/Start.jsx'
import { addFolder, allowWrite, getState, rescanLater, scan, start, subscribe } from './폴더/store.js'
import { bare, canEdit, isExcel, isHwp, isMd, isOldExcel, isOldWord, isPdf, isWord } from './공통/kind.js'
import { filesOf, flat, makeDocs, match, VIEWS, words } from './목록/docs.js'
import List from './목록/List.jsx'
import Rename from './파일/Rename.jsx'
import Mail from './메일/Mail.jsx'
import Home from './메인/Home.jsx'
import { useFiles, useStay } from './파일/useFiles.js'
import { isGov, loadGov } from './정부서식/gov.js'
import ExcelEdit from './문서/ExcelEdit.jsx'
import ExcelLive from './문서/ExcelLive.jsx'
import WordLive from './문서/WordLive.jsx'
import ExcelView from './문서/ExcelView.jsx'
import MdEdit from './문서/MdEdit.jsx'
import MdView from './문서/MdView.jsx'
import PdfEdit from './문서/PdfEdit.jsx'
import PdfTabs from './문서/PdfTabs.jsx'
import PdfView from './문서/PdfView.jsx'
import WordEdit from './문서/WordEdit.jsx'
import WordView from './문서/WordView.jsx'
import More from './문서/More.jsx'
import Images from './PDF/Images.jsx'
import Viewer from './문서/Viewer.jsx'
import Where from './문서/Where.jsx'
import DraftBar, { Undo } from './새로쓰기/DraftBar.jsx'
import NewDoc from './새로쓰기/NewDoc.jsx'
import Pages from './새로쓰기/Pages.jsx'
import PrintButton from './인쇄/PrintButton.jsx'
import { printMd, printPdf } from './인쇄/print.js'
import { decode } from './마크다운/text.js'
import { aim, blankDraft, dropDraft, editDraft, editing, getDrafts, govDraft, loadDrafts, modernDraft, pageDraft, pickDraft, subscribe as onDrafts } from './새로쓰기/drafts.js'
import { print, printOf } from './새로쓰기/file.js'
import { replace } from './새로쓰기/save.js'
import History from './이력/History.jsx'
import { when } from './이력/history.js'
import Trash from './휴지통/Trash.jsx'
import Band, { banded } from './공유/Band.jsx'
import { Begin, End, Enter, Knocks, Panel, Waiting } from './공유/Boxes.jsx'
import { useInvite } from './공유/link.js'
import Rooms, { freshAll } from './공유/Rooms.jsx'
import ShareBar from './공유/ShareBar.jsx'
import { keyOf } from './공유/shares.js'
import { useShare } from './공유/useShare.js'

const OLD_TEXT = '글자 형식이 UTF-8이 아닙니다. 메모장에서 UTF-8로 저장한 뒤 다시 눌러 주세요'
const OLD_WORK = { title: '고치던 내용을 이어 쓸까요?', text: '그 뒤에 파일이 바뀌었습니다', yes: '이어 쓰기' }
const SIGNED = { title: '그래도 고칠까요?', text: '전자 서명이 든 PDF입니다. 고쳐 저장하면 서명이 무효가 됩니다', yes: '고치기', danger: true }
const FIRST = 20 // 처음 읽을 때 이만큼 읽으면 화면을 연다

// 새 문서를 여는 동안 치는 글이 앞 문서에 들어가지 않게 자판을 뗀다
const hush = (e) => { if (e && document.activeElement?.tagName === 'IFRAME') document.activeElement.blur() }

const useIt = SHARE ? useShare : () => ({ shares: [], state: '' })

export default function App() {
  const st = useSyncExternalStore(subscribe, getState)
  const [q, setQ] = useState('')
  const [picked, setDir] = useState({ key: '', name: '' })
  const dir = isGov(picked.key) || st.folders.some((f) => (picked.key + '/').startsWith(f.id + '/')) ? picked : { key: '', name: '' } // 뺀 폴더면 모든 폴더로
  const [side, setSide] = useState('') // 왼쪽에 고른 탭 dirs 폴더 | rooms 공동작업
  const [room, setRoom] = useState('') // 고른 공동작업의 번호
  const [view, setView] = useState(0) // 목록을 화살표로 넘긴 자리. 0 = 문서
  const [openId, setOpenId] = useState('') // 연 문서. '' = 메인 화면
  const drafts = useSyncExternalStore(onDrafts, getDrafts)
  const [resume, setResume] = useState(null) // 지난번에 쓰다 만 문서
  const [making, setMaking] = useState(false)
  const viewer = useRef(null)
  const sheetLive = useRef(null)
  const wordLive = useRef(null)
  const sheet = useRef(null) // 엑셀 보기
  const sheetEdit = useRef(null) // 엑셀 고치기
  const word = useRef(null) // 워드 보기
  const wordEdit = useRef(null) // 워드 고치기
  const mdEdit = useRef(null) // md 고치기
  const pdfEdit = useRef(null) // PDF 고치기
  const [pdfTab, setPdfTab] = useState('pages') // 고치는 PDF 의 탭: 쪽 수정(pages)·글자 수정(text)·표시(mark)·고친 대로 보기(view)
  const [tick, setTick] = useState(0)
  const [showHist, setShowHist] = useState(false)
  const [only, setOnly] = useState('') // 고칠 수 없어 보기로만 여는 파일
  const [cutting, setCutting] = useState('') // 페이지를 고르는 창을 연 문서
  const [showTrash, setShowTrash] = useState(false)
  const [gov, setGov] = useState([]) // 정부 서식들
  const [spot, setSpot] = useState(null) // 연 문서에서 갈 자리
  const begin = useRef(Promise.resolve())
  const [picking, setOld] = useState(null) // 이력에서 고른 것 { key: 파일, v }

  useEffect(() => {
    start()
    loadGov().then(setGov, () => {}) // 못 받으면 폴더 칸에 보이지 않을 뿐이다
    loadDrafts().then((l) => setResume(l[0]?.id || null)).catch(() => toast('쓰던 문서를 불러오지 못했습니다'))
    const back = () => { if (document.visibilityState === 'visible') rescanLater() }
    const over = (e) => e.preventDefault()
    const drop = async (e) => {
      e.preventDefault()
      const hs = await Promise.all([...e.dataTransfer.items].filter((i) => i.kind === 'file').map((i) => i.getAsFileSystemHandle().catch(() => null)))
      const dirs = hs.filter((h) => h?.kind === 'directory')
      if (!dirs.length) return toast('폴더를 끌어다 놓아 주세요')
      for (const h of dirs) {
        const no = await addFolder(h)
        if (no) toast(no)
      }
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])

  // st.files 는 같은 Map 이라 version 이 바뀔 때 다시 만든다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { docs, bad } = useMemo(() => makeDocs(st.files, st.folders), [st.version, st.folders])
  const dq = useDeferredValue(q)
  const ws = useMemo(() => words(dq), [dq])
  const found = useMemo(() => (ws.length ? docs.filter((x) => match(x, ws)) : docs), [docs, ws])
  const files = useMemo(() => filesOf(docs), [docs]) // 폴더 옆 숫자는 파일 수. 찾을 때만 찾은 건수
  const here = useMemo(() => (dir.key ? found.filter((x) => x.dirKey === dir.key || x.dirKey.startsWith(dir.key + '/')) : found), [found, dir.key])

  const inGov = isGov(dir.key)
  const govFound = useMemo(() => (ws.length ? gov.filter((x) => match(x, ws)) : gov), [gov, ws])
  const govHere = useMemo(() => (inGov ? govFound.filter((x) => (x.dirKey + '/').startsWith(dir.key + '/')) : null), [inGov, govFound, dir.key])

  const draft = drafts.find((d) => d.id === openId) || null
  const doc = draft ? null : docs.find((x) => x.id === openId) || null
  // 이력을 볼 파일: 고치는 파일이거나 보는 문서가 든 파일
  const turnTo = (id) => flushSync(() => { setOld(null); setOpenId(id) })
  const share = useIt({ openId, draft, go: turnTo, again: () => setTick((t) => t + 1), views: () => ({ draft: editor.current, live: (ext) => ({ xlsx: sheetLive, docx: wordLive }[ext] || viewer).current }), mail: (key) => files2.current.mail([key]) })
  const home = share.s?.owner ? share.s.place : null // 내가 연 공동작업의 파일이 있는 자리
  const inFile = draft?.saved ? { root: draft.root, fid: draft.fid, dir: draft.dir, name: draft.saved.name }
    : doc ? { root: st.folders.find((f) => f.id === doc.file.fid).handle, fid: doc.file.fid, dir: doc.file.dir, name: doc.name } : home ? { root: home.root, fid: home.fid, dir: home.dir, name: home.target.name } : null
  if (inFile) inFile.key = [inFile.fid, ...inFile.dir, inFile.name].join('/')
  const old = showHist && inFile && picking?.key === inFile.key ? picking.v : null
  // 한글·엑셀·워드·md 는 누르면 바로 고칠 수 있게 연다. 고칠 수 없는 것만 보기로 연다
  const docKey = doc ? doc.file.key + '@' + doc.file.mtime : ''
  const opening = !!doc && !old && canEdit(doc.name) && only !== docKey
  const target = old ? { kind: 'doc', doc: { id: inFile.key + '@' + old.name, name: old.name, of: 1, file: { key: inFile.key + '@' + old.name, mtime: old.at, h: old.h } } }
    : draft ? { kind: 'draft', draft } : doc && !opening ? { kind: 'doc', doc } : share.still ? { kind: 'doc', doc: share.still } : share.doc ? { kind: 'live', live: share.doc } : null
  const excel = target?.kind === 'doc' && isExcel(target.doc.name) ? target.doc : null
  const excelDraft = target?.kind === 'draft' && draft.ext.startsWith('xls') ? draft : null
  const excelShare = target?.kind === 'live' && target.live.ext === 'xlsx' ? target.live : null
  const wordShare = target?.kind === 'live' && target.live.ext === 'docx' ? target.live : null
  const wordDoc = target?.kind === 'doc' && isWord(target.doc.name) ? target.doc : null
  const wordDraft = target?.kind === 'draft' && draft.ext === 'docx' ? draft : null
  const md = target?.kind === 'doc' && isMd(target.doc.name) ? target.doc : null
  const mdDraft = target?.kind === 'draft' && draft.ext === 'md' ? draft : null
  const pdf = target?.kind === 'doc' && isPdf(target.doc.name) ? target.doc : null
  const pdfDraft = target?.kind === 'draft' && draft.ext === 'pdf' ? draft : null
  // 인쇄 창을 스스로 띄우는 것. 한글은 없다
  const printer = (name) => (excel ? () => sheet.current.print()
    : md ? async (ready) => printMd(decode(new Uint8Array(await (await md.file.h.getFile()).arrayBuffer())).text, name, ready)
      : pdf ? async (ready) => printPdf(await (await pdf.file.h.getFile()).arrayBuffer(), ready)
        : wordDoc ? async (ready) => printPdf(await word.current.pdf(), ready) : undefined)
  const showing = !!target || opening || !!share.s
  const pathOf = (d) => [st.folders.find((f) => f.id === d.fid)?.name || d.root?.name || '', ...d.dir]
  // 목록에 보일 「작성 중」과 「수정 중」. 저장해서 더 고친 것이 없으면 폴더의 파일로 보인다
  const writing = drafts.filter((d) => (inGov ? d.gov && d.dirty : d.dirty || !d.saved)).map((d) => {
    const at = new Date(d.at)
    return { ...d, day: [at.getFullYear(), at.getMonth() + 1, at.getDate()], won: 0, text: '', name: d.fromName, path: pathOf(d) }
  }).filter((x) => (!dir.key || inGov || ([x.fid, ...x.dir].join('/') + '/').startsWith(dir.key + '/')) && ws.every((w) => flat(x.title + x.sub).includes(w)))
  const fileId = (draft?.saved || home) && inFile ? inFile.key + '#' + (draft?.n || 1) : '' // 고치는 파일이 목록에 있는 자리
  const onId = fileId && !writing.some((d) => d.id === openId) ? fileId : openId // 「수정 중」 줄이 보이면 그 줄에, 아니면 파일 줄에 표시한다
  const listed = useMemo(() => (ws.length ? here : filesOf(here)), [here, ws])
  const editor = excelDraft ? sheetEdit : wordDraft ? wordEdit : mdDraft ? mdEdit : pdfDraft ? pdfEdit : viewer
  const scope = view + dir.key + dq
  const byFile = !ws.length && !view && !inGov // 파일마다 한 줄로 보일 때만 고르고 옮긴다
  const fx = useFiles({
    files: useMemo(() => (byFile ? listed : []), [byFile, listed]), at: inGov ? '' : dir.key, scope, kept: useMemo(() => new Set(share.shares.filter((x) => x.owner).map(keyOf)), [share.shares]), openKey: inFile?.key || '', show: turnTo,
    swap: (key) => turnTo(key + '#' + (draft?.n || doc?.n || 1)),
    settle: async (key) => { if (draft && inFile?.key === key) await editor.current.flush(draft.id).catch(() => {}) }, // 방금 친 것까지 보고 정한다
    fresh: share.fresh,
  })
  const files2 = useRef(fx)
  useEffect(() => { files2.current = fx })
  useStay()
  // 공동작업의 문서를 열면 그 방의 대화를 보인다
  useEffect(() => { if (share.no) { setSide('rooms'); setRoom(share.no) } }, [share.no])

  useEffect(() => {
    if (!opening) return undefined
    let alive = true
    begin.current = begin.current.then(async () => {
      if (!alive) return
      try {
        const d = await editDraft(doc, st.folders.find((f) => f.id === doc.file.fid).handle, () => sure(OLD_WORK))
        if (!alive) {
          if (d?.mem) dropDraft(d.id)
        } else if (d) {
          aim(d.id, doc)
          setSpot({ id: d.id, of: doc.of, at: doc.at })
          setOpenId(d.id)
          setResume((r) => (r === d.id ? null : r))
        } else setOnly(docKey)
      } catch (e) {
        if (!alive) return
        if (e.message === 'CHANGED') {
          await scan()
          if (getState().files.get(doc.file.key)?.mtime !== doc.file.mtime) return // 새로 읽은 것으로 다시 연다
        }
        if (e.message === 'CODE') toast(OLD_TEXT)
        if (e.message === 'DIST') toast('배포용 문서라 고칠 수 없습니다')
        setOnly(docKey)
      }
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening, docKey, doc?.id, tick])

  // 열어 두고 아직 고치지 않은 파일이 다른 곳에서 바뀌면 새로 연다. 뺀 폴더의 것이면 닫는다
  const calm = !!draft?.saved && !draft.dirty && draft.ext !== 'pdf'
  const disk = calm ? st.files.get(inFile.key) : null
  const gone = calm && !!draft.fid && st.phase === 'ready' && !st.folders.some((f) => f.id === draft.fid)
  const had = useRef('') // 목록에 있던 파일. 지워지면 닫는다(막 저장한 새 파일은 아직 목록에 없을 수 있다)
  useEffect(() => {
    if (gone || (calm && !disk && !st.scan && had.current === inFile.key)) return setOpenId('')
    if (disk) had.current = inFile.key
    if (!disk || disk.mtime === draft.mt) return undefined
    let alive = true
    printOf(disk.h).then((h) => {
      const d = getDrafts().find((x) => x.id === draft.id)
      if (alive && d && !d.dirty && !d.target.was.includes(h)) setOpenId(fileId)
    }).catch(() => {})
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone, draft?.id, calm, disk?.mtime, !st.scan])

  // 닫은 문서에 저장하지 않은 것이 있으면 어디에 남았는지 알린다. 방금 친 것은 닫은 뒤에 보관된다
  const shut = useRef('')
  useEffect(() => {
    const d = drafts.find((x) => x.id === shut.current)
    if (d?.dirty && !openId) toast(`저장하지 않은 내용은 목록의 「${d.edit ? '수정 중' : '작성 중'}」에 있습니다`)
    if (!d || d.dirty || openId) shut.current = ''
  }, [drafts, openId])
  const close = async () => {
    if (share.s) return share.close('')
    shut.current = draft?.id || ''
    return turnTo('')
  }

  const entered = useRef(false) // 화면을 한 번 열었으면, 폴더를 더해 새로 읽는 동안에도 닫지 않는다
  const ready = st.phase === 'ready' && (entered.current || ((!!draft || docs.length > 0 || bad.length > 0 || !st.scan) && !(st.scan && docs.length < Math.min(FIRST, st.scan.all))))
  useEffect(() => { entered.current = ready }, [ready])
  const [entering, setEntering] = useState(false) // 초대 번호를 넣는 창
  const [invite, dropInvite] = useInvite() // 초대 주소로 온 것
  const enter = SHARE && <button onClick={() => setEntering(true)}>초대 번호 입력</button>
  const shareBoxes = SHARE && (
    <>
      {(entering || invite) && <Enter key={invite?.no} from={invite} onClose={() => { dropInvite(); setEntering(false) }} onDone={(no) => { dropInvite(); setEntering(false); setSide('rooms'); setRoom(no); share.open(no) }} />}
      {share.waiting && <Waiting no={share.waiting} onClose={() => share.setWaiting('')} />}
      <Knocks x={share} />
    </>
  )
  // 폴더가 없어도 초대받은 공동작업이 있으면 화면을 연다
  const shown = ready || (st.phase === 'empty' && share.shares.some((x) => x.state === 'in'))
  const [inside, setInside] = useState(false) // 입장 화면에서 앱으로 다 들어왔다
  const goIn = useCallback(() => setInside(true), [])
  useEffect(() => { if (!shown) setInside(false) }, [shown])
  const first = (!shown || !inside) && <Start phase={st.phase} folders={st.folders} scan={st.scan} enter={enter} into={shown} onIn={goIn} />
  if (!shown) return <>{first}{shareBoxes}<Sure /><Toast /></>
  const tab = SHARE ? side || (st.phase === 'empty' ? 'rooms' : 'dirs') : 'dirs'
  const news = SHARE ? freshAll(share.shares) : 0
  const boxed = share.box?.no ? share.shares.find((x) => x.no === share.box.no) : null

  const title = view ? VIEWS[view - 1] : inGov && ws.length ? `찾은 서식 ${govHere.length}건` : ws.length ? `찾은 문서 ${here.length}건` : dir.key ? dir.name : '최근 쓴 것'
  const open = (x) => {
    setOld(null)
    setOnly('')
    setTick(tick + 1)
    if (x.id === resume) setResume(null)
    const mine = x.file && share.shares.find((y) => y.owner && keyOf(y) === x.file.key)
    if (mine) share.open(mine.no)
    else if (draft?.edit && draft.ext !== 'pdf' && x.file?.key === inFile.key) { // 이미 연 파일의 다른 건
      aim(draft.id, x)
      setSpot({ id: draft.id, of: x.of, at: x.at })
    } else setOpenId(x.id)
  }
  // 빈 문서나 정부 서식을 연다. 고른 폴더에, 없으면 지금 연 파일의 폴더에 저장한다. make(저장할 폴더) = 문서를 만드는 함수
  const create = async (make) => {
    if (making) return
    if (!st.folders.length) return pickFolder() // 초대받은 문서만 있는 사람
    setMaking(true)
    try {
      const [fid, ...sub] = dir.key && !inGov ? dir.key.split('/') : inFile?.fid ? [inFile.fid, ...inFile.dir] : draft?.fid ? [draft.fid, ...draft.dir] : [st.folders[0].id]
      const at = st.folders.find((f) => f.id === fid)
      const d = await make(at ? { fid, root: at.handle, dir: sub } : { fid: st.folders[0].id, root: st.folders[0].handle, dir: [] })
      setOld(null)
      setView(0)
      setOpenId(d.id)
    } catch {
      toast('새 문서를 열지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요')
    } finally {
      setMaking(false)
    }
  }
  const openGov = (x) => {
    if (draft?.gov === x.id && !draft.dirty && !draft.saved) return // 이미 연 서식
    create((where) => govDraft(x, where))
  }
  // 고치던 한글 파일에서 고른 페이지만 새 문서로. 고친 것까지 가져가고, 원래 파일과 고치던 내용은 그대로 둔다
  const cutPages = async (bytes, some) => {
    try {
      const { d, pages } = await pageDraft(draft, bytes, some)
      setCutting('')
      setOld(null)
      setOpenId(d.id)
      toast(`${pages > some.length ? `이어진 내용까지 모두 ${pages}쪽을` : '고른 페이지를'} 새 파일로 열었습니다. [저장]을 누르면 폴더에 저장됩니다`)
    } catch {
      toast('고른 페이지를 새 파일로 열지 못했습니다. 파일을 복사한 뒤 다른 페이지를 지워 주세요')
    }
  }
  // PDF 의 [쪽 수정] [글자 수정] [표시] 를 누르면 고칠 수 있게 연다
  const edit = async (x) => {
    if (making) return
    setMaking(true)
    try {
      const d = await editDraft(x, st.folders.find((f) => f.id === x.file.fid).handle, (what) => sure(what === 'OLD' ? OLD_WORK : SIGNED))
      if (d) setOld(null)
      if (d) setOpenId(d.id)
      if (d && d.id === resume) setResume(null)
    } catch (e) {
      if (e.message === 'CHANGED') scan()
      toast(e.message === 'CHANGED' ? '파일이 바뀌어 목록을 새로 읽었습니다. 다시 골라 주세요'
        : e.message === 'PDFLOCK' ? '암호나 제한이 걸린 PDF라 고칠 수 없습니다'
          : e.message === 'PDFBAD' ? '고치면 모양이 달라지는 PDF라 열지 않았습니다' : '문서를 열지 못했습니다. 파일이 열리는지 확인해 주세요')
    } finally {
      setMaking(false)
    }
  }
  // 옛 엑셀(.xls)은 .xlsx 로, 옛 워드(.doc)는 .docx 로 바꿔 고친다
  const modern = async (x) => {
    if (making) return
    setMaking(true)
    try {
      const ext = isWord(x.name) ? 'docx' : 'xlsx'
      const d = await modernDraft(x, st.folders.find((f) => f.id === x.file.fid).handle, ext, async () => (ext === 'docx' ? { bytes: await word.current.docx(), lost: [] } : sheet.current.xlsx()))
      setOpenId(d.id)
      if (d.id === resume) setResume(null)
      toast(`[저장]을 누르면 .${ext} 파일이 새로 생깁니다. 원래 파일은 그대로 있습니다`)
    } catch (e) {
      if (e.message === 'CHANGED') scan()
      toast(e.message === 'CHANGED' ? '파일이 바뀌어 목록을 새로 읽었습니다. 다시 골라 주세요' : e.message === 'NOTOPEN' ? '문서가 다 열린 뒤 다시 눌러 주세요' : '바꾸지 못했습니다. 다시 눌러 주세요')
    } finally {
      setMaking(false)
    }
  }
  // 고른 쪽만 잘라내 새 문서로
  const pickPages = async (srcs, some, edits) => {
    try {
      setOpenId((await pickDraft(draft, srcs, some, edits)).id)
      toast(`${some.length}쪽을 잘라냈습니다. [저장]을 누르면 새 파일이 됩니다`)
    } catch {
      toast('쪽을 잘라내지 못했습니다. 디스크를 비우고 다시 눌러 주세요')
    }
  }
  const pickOld = (v) => {
    if (v && draft && !draft.dirty) setOpenId(fileId) // 고치지 않은 것은 보기로 돌린다
    setOld(v && { key: inFile.key, v })
    setTick(tick + 1)
  }
  // 고른 때로 되돌린다. 지금 것도 이력에 남으므로 다시 돌아올 수 있다
  const back = async () => {
    if (making) return
    if (editing(drafts, inFile.fid, inFile.dir, inFile.name)) return toast('고치던 내용을 먼저 저장하거나 취소해 주세요')
    setMaking(true)
    try {
      if (!await allowWrite(inFile.root)) return toast('[이때로 되돌리기]를 다시 누르고 파일 수정을 허락해 주세요')
      const file = getState().files.get(inFile.key)
      if (!file) throw new DOMException('', 'NotFoundError')
      const seen = await print(await (await file.h.getFile()).arrayBuffer())
      await replace({ root: inFile.root, path: inFile.dir, name: inFile.name, bytes: new Uint8Array(await (await old.h.getFile()).arrayBuffer()), seen })
      for (let i = 0; i < 3 && getState().files.get(inFile.key)?.mtime === file.mtime; i++) await scan()
      setOld(null)
      toast(`${when(old.at)} 것으로 되돌렸습니다`)
    } catch (e) {
      toast(e.message === 'BACKUP' ? '이력을 남기지 못해 되돌리지 않았습니다. 폴더를 확인하고 다시 눌러 주세요'
        : e.name === 'QuotaExceededError' ? '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
          : e.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
            : e.message === 'RACE' ? '그 사이 파일이 바뀌었습니다. 다시 눌러 주세요'
              : '되돌리지 못했습니다. 그 파일을 연 프로그램을 닫고 다시 눌러 주세요')
    } finally {
      setMaking(false)
    }
  }
  const histButton = <button aria-pressed={showHist} onClick={() => { setShowHist(!showHist); setOld(null) }}>이력</button>
  const docBytes = async () => ({
    bytes: new Uint8Array(await (await doc.file.h.getFile()).arrayBuffer()), n: doc.n, of: doc.of,
    name: doc.of > 1 ? doc.sub || doc.title : doc.name.replace(/\.hwpx?$/i, ''),
  })
  const mailButton = <button onClick={() => fx.mail([inFile.key])} disabled={share.busy}>메일첨부</button>
  const shareButton = SHARE && (draft?.ext.startsWith('hwp') || ['xlsx', 'docx'].includes(draft?.ext)) && (
    <span className="tipped"><button onClick={share.press} disabled={making || share.busy}>공동작업 시작</button>{share.tip && <span className="tip" role="alert">{share.tip}</span>}</span>
  )
  const fileDoc = draft?.edit ? docs.find((x) => x.id === fileId) : null
  const head = fileDoc && { page: fileDoc.of > 1 ? fileDoc.pg + 1 : 0, name: fileDoc.of > 1 ? fileDoc.sub || fileDoc.title : '' }
  const again = drafts.find((d) => d.id === resume && d.id !== openId)
  return (
    <>{first}<div className="app">
      <header className="find">
        <b>{APP_NAME}</b>
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setView(0); setSide('dirs') }} aria-label="문서 찾기" placeholder="문서 찾기" />
      </header>
      <header className="bar">
        {old && (
          <>
            <Where dirs={[st.folders.find((f) => f.id === inFile.fid)?.name, ...inFile.dir].filter(Boolean)} name={inFile.name} at={when(old.at)} />
            <PrintButton run={printer(`${bare(inFile.name)} ${old.name.slice(0, 10)}`)} load={async () => ({ bytes: new Uint8Array(await (await old.h.getFile()).arrayBuffer()), name: `${inFile.name.replace(/\.hwpx?$/i, '')} ${old.name.slice(0, 10)}` })} />
            <button className="primary" onClick={back} disabled={making}>이때로 되돌리기</button>
          </>
        )}
        {!old && draft && (
          <DraftBar key={draft.id} draft={draft} path={pathOf(draft)} viewer={editor} head={head} wait={making} onCut={draft.edit && draft.saved && draft.ext.startsWith('hwp') ? () => setCutting(draft.id) : null} to={inFile && { fid: inFile.fid, dir: inFile.dir }} onDrop={() => setOpenId(fileId)}>
            {shareButton}
            {draft.saved && inFile && mailButton}
          </DraftBar>
        )}
        {!old && share.s && <ShareBar key={share.no} x={share} dirs={home ? pathOf(home) : ['공동작업']} viewer={{ xlsx: sheetLive, docx: wordLive }[share.s.file.ext] || viewer} print={share.still ? printer('') : undefined} onMail={() => fx.mail([inFile.key])} />}
        {!old && doc && (
          <>
            <Where dirs={doc.path} name={doc.name} page={doc.of > 1 ? doc.pg + 1 : 0} />
            {mailButton}
            <PrintButton run={printer(bare(doc.name))} load={docBytes} />
            {isHwp(doc.name) && <More pdf={{ load: docBytes, to: { fid: doc.file.fid, dir: doc.file.dir } }} cut={opening && { off: true }} />}
            {pdf && <Images key={doc.id} doc={doc} root={st.folders.find((f) => f.id === doc.file.fid).handle} where={doc.path.join(' / ')} />}
            {opening ? <Undo /> : <i className="ln" />}
            {excel && isOldExcel(doc.name) && <button onClick={() => modern(doc)} disabled={making}>xlsx로 바꿔 수정</button>}
            {wordDoc && isOldWord(doc.name) && <button onClick={() => modern(doc)} disabled={making}>docx로 바꿔 수정</button>}
            {opening && <button className="primary" disabled>저장</button>}
          </>
        )}
        {!old && (draft ? draft.saved : doc) && histButton}
        {!old && showing && <button onClick={close} disabled={making || share.busy}>닫기</button>}
      </header>
      <div className="sides">
        {SHARE ? (
          <span role="tablist">
            <button role="tab" aria-selected={tab === 'dirs'} onClick={() => setSide('dirs')}>폴더</button>
            <button role="tab" aria-selected={tab === 'rooms'} onClick={() => setSide('rooms')}>공동작업{news > 0 && <i className="fresh num" aria-label={`새 메시지 ${news}개`}>{news}</i>}</button>
          </span>
        ) : <h2>폴더</h2>}
        {tab === 'rooms' ? enter : (
          <span className="make">
            <NewDoc onNew={(ext) => create((where) => blankDraft(ext, where))} />
            {st.folders.length > 0 && <NewFolder folders={st.folders} at={inGov ? '' : dir.key} onMade={(key, name) => { setDir({ key, name }); setView(0); setQ('') }} />}
          </span>
        )}
      </div>
      {tab === 'rooms' && <Rooms x={share} at={room} onPick={(no) => { setRoom(no); share.open(no) }} />}
      <div className="side" hidden={tab !== 'dirs'}>
        <Folders folders={st.folders} docs={ws.length ? found : files} dirs={ws.length ? null : st.dirs} unit={ws.length ? '건' : '파일'} bad={bad} scan={st.scan} trash={st.trash.length} onTrash={() => setShowTrash(true)} gov={{ all: gov, found: govFound }} dir={dir.key} onMenu={fx.folderMenu} onPick={(key, name) => { setDir({ key, name }); setView(0) }} />
        <List key={scope} title={title} view={view} onView={setView} drafts={writing} docs={here} gov={govHere} govOn={draft?.gov && !draft.dirty && !draft.saved ? draft.gov : ''} onGov={openGov} byFile={!ws.length} ws={ws} openId={onId} onOpen={open} fx={fx} />
      </div>
      <div className={'work' + (showHist && inFile && !share.no ? ' with' : '') + (!old && banded(share) ? ' banded' : '')}>
        {!old && banded(share) && <Band x={share} />}
        <Viewer view={excel || excelDraft || excelShare || wordShare || wordDoc || wordDraft || md || mdDraft || pdf || pdfDraft ? null : target} tick={tick} spot={spot} shut={!showing} ref={viewer} />
        <ExcelView doc={excel} tick={tick} ref={sheet} />
        <ExcelEdit draft={excelDraft} tick={tick} ref={sheetEdit} />
        {SHARE && <ExcelLive live={excelShare} tick={tick} ref={sheetLive} />}
        <WordView doc={wordDoc} tick={tick} ref={word} />
        <WordEdit draft={wordDraft} tick={tick} ref={wordEdit} />
        {SHARE && <WordLive live={wordShare} tick={tick} ref={wordLive} />}
        <MdView doc={md} tick={tick} />
        <MdEdit draft={mdDraft} tick={tick} ref={mdEdit} />
        <PdfView doc={pdf} tick={tick} find={ws} tabs={!old && <PdfTabs tab="view" onTab={(k) => { setPdfTab(k); edit(doc) }} />} />
        <PdfEdit draft={pdfDraft} tick={tick} tab={pdfTab} onTab={(k, changed) => (k === 'view' && !changed ? setOpenId(fileId) : setPdfTab(k))} onPick={pickPages} ref={pdfEdit} />
        {!showing && (docs.length || !st.folders.length ? <Home /> : <div className="cover">한글(hwp, hwpx), 엑셀(xls, xlsx), 워드(doc, docx), PDF, md 파일이 없습니다. 다른 폴더를 추가해 주세요</div>)}
        {share.s && !target && <div className="cover" role="status">여는 중</div>}
        {(opening || making) && <div className="cover" role="status" ref={hush}>여는 중</div>}
        {showHist && inFile && !share.no && <History key={inFile.key} file={inFile} now={st.files.get(inFile.key)} openName={old?.name} onOpen={pickOld} onClose={() => { setShowHist(false); setOld(null) }} />}
        {again && (
          <div className="resume" role="alert">
            <span>쓰던 문서: <b>{again.sub || again.title}</b></span>
            <button className="primary" onClick={() => { setResume(null); setOld(null); setOpenId(again.id) }}>이어 쓰기</button>
            <button onClick={() => setResume(null)}>나중에</button>
          </div>
        )}
      </div>
      {cutting && cutting === draft?.id && (
        <Pages key={cutting} onClose={() => setCutting('')} onPick={cutPages}
          load={async () => ({ bytes: (await viewer.current.flush(draft.id)).bytes, at: await viewer.current.page(draft.id).catch(() => 0) })} />
      )}
      {showTrash && <Trash folders={st.folders} items={st.trash} onClose={() => setShowTrash(false)} />}
      {fx.menu && <Menu key={fx.menu.x + ',' + fx.menu.y} {...fx.menu} onClose={fx.closeMenu} />}
      {fx.naming && <Rename name={fx.naming} save={fx.saveName} onClose={fx.endName} />}
      {fx.mailing && <Mail files={fx.mailing} onClose={fx.endMail} />}
      {share.box?.kind === 'begin' && <Begin x={share} />}
      {boxed?.room && share.box.kind === 'panel' && <Panel x={share} />}
      {boxed && share.box.kind === 'end' && <End x={share} at={[...pathOf(boxed.place), boxed.place.target.name].join(' / ')} />}
      {shareBoxes}
      <Sure />
      {st.error && <div className="error" role="alert">{st.error}</div>}
      <Toast />
    </div></>
  )
}
