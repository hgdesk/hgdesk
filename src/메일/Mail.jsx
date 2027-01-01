// 메일 창: 메일과 첨부를 고르면 그 메일의 메일쓰기를 연다. 받는 사람을 쓰고 보내는 것은 메일 화면에서 한다
import { useEffect, useRef, useState } from 'react'
import Dialog, { Tip } from '../공통/Dialog.jsx'
import { bare, isHwp } from '../공통/kind.js'
import { Kind } from '../목록/Row.jsx'
import { askFonts, makePdf } from '../PDF저장/make.js'
import { getState } from '../폴더/store.js'
import { editingAny } from '../새로쓰기/drafts.js'
import { give, look, open, save, SITES, STORE } from './hand.js'

const LAST = 'hgdesk-mail-site' // 지난번에 고른 메일
const keyOf = (f) => [f.fid, ...f.dir, f.name].join('/')
const nameOf = (f) => (f.as === 'pdf' ? bare(f.name) + '.pdf' : f.name) // 받는 사람이 볼 이름
const mb = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))}KB` : `${(n / 1e6).toFixed(1)}MB`)

// files = 첨부할 파일들(목록의 줄)
export default function Mail({ files, onClose }) {
  const [list, setList] = useState(() => files.map(({ fid, dir, name, size }) => ({ fid, dir, name, size })))
  const [site, setSite] = useState(() => { const s = localStorage.getItem(LAST); return SITES[s] ? s : 'naver' })
  const [ext, setExt] = useState() // 확장 프로그램: true 있음, false 새로고침해야 됨, null 없음
  const [tip, setTip] = useState({})
  const [busy, setBusy] = useState(false)
  const [sizes, setSizes] = useState({}) // 만든 PDF 의 크기
  const lock = useRef(false)
  const saved = useRef(false) // 파일은 내려받았고 메일쓰기만 못 열었음
  const made = useRef(new Map()) // PDF 로 보낼 것: 파일 → { was: 만들 때의 파일, job }

  useEffect(() => {
    let gone = false
    look().then((x) => { if (!gone) setExt(x) })
    return () => { gone = true }
  }, [])
  // 웹 스토어에서 설치하고 돌아오면 바로 쓴다(설치하면 열려 있던 화면에도 들어온다)
  useEffect(() => {
    if (ext !== null) return undefined
    const back = () => look().then((x) => { if (x && !lock.current) { setExt(x); setTip({}); saved.current = false } })
    window.addEventListener('focus', back)
    return () => window.removeEventListener('focus', back)
  }, [ext])

  const put = (next) => {
    setList(next)
    setTip({})
    saved.current = false
  }
  const choose = (s) => {
    setSite(s)
    try { localStorage.setItem(LAST, s) } catch { /* 다음에 다시 고른다 */ }
  }
  // 한글 파일을 PDF 로. 파일이 그대로면 만들어 둔 것을 쓴다
  const pdfOf = async (f, local) => {
    const file = await getState().files.get(keyOf(f)).h.getFile()
    const was = `${file.size} ${file.lastModified}`
    if (made.current.get(keyOf(f))?.was !== was) {
      const job = file.arrayBuffer().then((b) => makePdf({ bytes: new Uint8Array(b), name: bare(f.name) }, local)).then((r) => r.file.arrayBuffer())
      made.current.set(keyOf(f), { was, job })
      job.catch(() => made.current.delete(keyOf(f)))
    }
    const bytes = await made.current.get(keyOf(f)).job
    setSizes((x) => ({ ...x, [keyOf(f)]: bytes.byteLength }))
    return bytes
  }
  const cannot = (f) => setTip({ files: `「${f.name}」 PDF로 만들지 못했습니다. 한글로 골라 주세요` })
  const pick = (f, as) => {
    put(list.map((x) => (x === f ? { ...f, as } : x)))
    if (as === 'pdf') askFonts().then((l) => pdfOf(f, l)).catch(() => cannot(f))
  }
  const sizeOf = (f) => (f.as === 'pdf' ? sizes[keyOf(f)] || 0 : f.size)

  // 첨부할 것을 지금 파일로 읽는다. 못 하면 알리고 null
  async function read() {
    const local = list.some((f) => f.as === 'pdf') ? await askFonts() : null
    const out = []
    for (const f of list) {
      if (await editingAny(f.fid, f.dir, f.name)) return setTip({ files: `「${f.name}」 고치던 내용을 먼저 저장하거나 취소해 주세요` })
      if (f.as === 'pdf') {
        try {
          out.push(new File([await pdfOf(f, local)], nameOf(f), { type: 'application/pdf' }))
        } catch {
          return cannot(f)
        }
        continue
      }
      try {
        const now = await getState().files.get(keyOf(f)).h.getFile()
        out.push(new File([await now.arrayBuffer()], f.name, { type: now.type || 'application/octet-stream' }))
      } catch {
        return setTip({ files: `「${f.name}」 파일을 찾지 못했습니다. 빼고 다시 눌러 주세요` })
      }
    }
    return out
  }
  const press = async () => {
    if (lock.current || ext === undefined) return
    if (!list.length) return setTip({ files: '첨부할 파일이 없습니다. 창을 닫고 파일을 다시 골라 주세요' })
    lock.current = true
    setBusy(true)
    try {
      const subject = bare(list[0].name)
      const parts = saved.current ? [] : await read()
      if (!parts) return
      if (ext !== null) {
        if (await give(site, subject, parts)) return onClose()
        return setTip({ go: '메일을 열지 못했습니다. 화면을 새로고침하고 다시 눌러 주세요' })
      }
      save(parts)
      saved.current = true
      if (open(site, subject)) return onClose()
      setTip({ go: '한 번 더 눌러 주세요' })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog mid title="메일첨부" onClose={onClose} busy={busy} onSubmit={press} foot={(
      <>
        <button type="button" onClick={onClose} disabled={busy}>취소</button>
        <Tip text={tip.go}><button className="primary" data-first="" disabled={busy || ext === undefined}>{busy ? '여는 중' : ext === null ? '파일 받고 메일 열기' : '메일 열기'}</button></Tip>
      </>
    )}>
      <div className="way" role="radiogroup" aria-label="메일">
        {Object.entries(SITES).map(([s, name]) => <label key={s}><input type="radio" name="site" checked={site === s} onChange={() => choose(s)} disabled={busy} />{name}</label>)}
      </div>
      <div className="hung"><b>첨부</b><Tip text={tip.files}><ul>
        {list.map((f) => (
          <li key={keyOf(f)}><Kind x={{ name: nameOf(f), ext: nameOf(f).split('.').pop() }} /><span title={nameOf(f)}>{nameOf(f)}</span>{isHwp(f.name) && <select aria-label={`${f.name} 형식`} value={f.as || ''} onChange={(e) => pick(f, e.target.value)} disabled={busy}><option value="">한글</option><option value="pdf">PDF</option></select>}<small>{sizeOf(f) ? mb(sizeOf(f)) : tip.files ? '' : '만드는 중'}</small><button type="button" onClick={() => put(list.filter((x) => x !== f))} disabled={busy} aria-label={f.name + ' 빼기'}>빼기</button></li>
        ))}
        {!list.length && <li>없음</li>}
      </ul></Tip></div>
      {ext === null && <><p>받은 파일을 메일쓰기에 끌어다 첨부해 주세요</p><p className="get">설치하면 자동으로 첨부됩니다<a href={STORE} target="_blank" rel="noreferrer">확장 프로그램 설치</a></p></>}
    </Dialog>
  )
}
