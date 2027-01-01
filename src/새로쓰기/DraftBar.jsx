// 쓰거나 고치는 문서의 위 줄: 제목, [취소], [저장]과 이름 정하는 창
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import Dialog, { sure } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { allowWrite, getState, scan } from '../폴더/store.js'
import { desk } from './desk.js'
import { dropDraft, getDrafts, update } from './drafts.js'
import { equal, print } from './file.js'
import { cleanName, saveNew, today } from './save.js'
import PrintButton from '../인쇄/PrintButton.jsx'
import More from '../문서/More.jsx'
import Where from '../문서/Where.jsx'

// 엑셀이나 워드를 통째로 다시 저장할 때 함께 달라지는 것. 이때와 PDF 를 합쳤을 때는, 고치던 파일은 두고 새 파일로만 저장한다
const say = (p) => (p.sheet ? `${p.sheet} 시트의 ${p.what}` : p.what)
const risky = (d) => (d.lost || []).map(say)
const spare = (d) => (risky(d).length > 0 || d.srcs?.length > 1) && d.edit && d.target?.name === d.fromName

export async function changes(d) {
  const buf = await getState().files.get([d.fid, ...d.dir, d.target.name].join('/'))?.h.getFile().then((f) => f.arrayBuffer()).catch(() => null)
  if (!buf || !d.target.was.includes(await print(buf))) return false // 없어졌거나 다른 곳에서 고친 파일은 덮지 않는다
  return desk('trip', { buf, ext: d.ext }, 60000).then((r) => r.loss, () => true)
}

// [취소]. 고치기 전(run 이 없으면)에는 자리만 비워 두어, 나타날 때 옆 단추들이 움직이지 않는다
export const Undo = ({ run, off }) => <span className={run ? 'undo' : 'undo idle'}><i className="ln" /><button onClick={run || undefined} disabled={off || !run}>취소</button></span>

// onCut = 페이지를 골라 새 파일로(없으면 버튼도 없음)
// head = 있던 파일을 열었을 때 { page: 모아 둔 파일이면 보이는 쪽, name: 인쇄할 때 이름 }
// to = 저장해 둔 파일이 있는 곳 { fid, dir }
// ref.save() = 저장하고, 했으면 true. wait = 다른 문서를 여는 중. 그 사이 누른 [저장]이 이 문서에 닿지 않게 막는다
export default function DraftBar({ draft, path, viewer, head, wait, to, onCut, onDrop, ref, children }) {
  const [ask, setAsk] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [other, setOther] = useState(false) // 쓰던 파일에 저장하지 못해 새 이름을 받는 중
  const [lost, setLost] = useState(false) // 저장할 폴더를 못 찾음
  const lock = useRef(false)
  const input = useRef(null)
  const where = path.join(' / ')

  useEffect(() => { if (ask) input.current?.select() }, [ask])

  // 보관함에 못 써도(디스크가 참) 폴더에 저장하는 것은 이어 간다
  const put = (id, more) => update(id, more).catch((e) => { if (e.message !== 'KEEP') throw e })

  // seen = 이름 정하는 창에서 이미 보여 준, 함께 달라지는 것
  async function save(base, renew, seen = []) {
    if (lock.current) return // 두 번 눌러도 한 번만
    lock.current = true
    setBusy(true)
    let out = false // 폴더에 쓰기 시작함
    try {
      if (!await allowWrite(draft.root)) return toast('[저장]을 다시 누르고 파일 수정을 허락해 주세요')
      const d = await viewer.current.flush(draft.id)
      if ((spare(d) && !renew) || risky(d).some((x) => !seen.includes(x) && !(d.told || []).includes(x))) {
        setOther(spare(d))
        setName(cleanName(spare(d) ? `${base} ${today()}` : base))
        return setAsk(true)
      }
      // 있던 한글 파일에 처음 저장할 때, 우리가 저장하면 모양이 달라지는 문서인지 본다
      if (d.edit && d.ext.startsWith('hwp') && !d.fine && !renew) {
        if (await changes(d) && !await sure({ title: '그래도 저장할까요?', text: '저장하면 모양이 달라질 수 있는 문서입니다', yes: '저장', danger: true })) return
        await put(d.id, { fine: true })
      }
      const r = d.ext === 'md' || d.ext === 'pdf' ? { pages: 1 } : await desk(d.ext.startsWith('xls') ? 'checkXlsx' : d.ext === 'docx' ? 'checkWord' : 'check', { buf: d.bytes.slice().buffer })
      if (!r.pages) throw new Error('BROKEN')
      out = true
      const job = saveNew({
        root: d.root, path: d.dir, base, ext: d.ext, bytes: d.bytes,
        // 저장하는 사이 다른 문서로 옮겨 목록에서 치워졌어도 같은 파일에 쓴다
        last: () => (renew ? null : (getDrafts().find((x) => x.id === d.id) || d).target), note: (target) => { renew = false; return put(d.id, { target }) },
      })
      // 저장하는 사이 또 고쳐 보관했으면 아직 덜 저장된 것이다
      const end = job.then((r) => put(d.id, (old) => ({ saved: { name: r.name }, dirty: !equal(old.bytes, d.bytes) || old.pages !== d.pages, told: risky(d), target: { ...old.target, was: [r.hash] } })))
      viewer.current.until(end)
      const f = await job
      await end
      setOther(false)
      setLost(false)
      setAsk(false)
      toast(f.other && draft.saved ? `다른 곳에서 고친 파일이라 「${f.name}」로 따로 저장했습니다` : `「${f.name}」 저장했습니다`)
      scan()
      return true
    } catch (e) {
      if (e.say) return toast(e.say)
      const full = e.name === 'QuotaExceededError'
      if (e.name === 'NotFoundError') {
        setLost(true)
        setName(cleanName(draft.target?.base || base))
        setAsk(true)
      } else if (out && draft.saved && !full && !/^(NOTOPEN|BACKUP)$/.test(e.message)) {
        setOther(true)
        setName(cleanName(draft.target?.base || base))
        setAsk(true)
        return toast('저장하지 못했습니다. 그 파일을 연 프로그램을 닫고 다시 누르거나 새 파일로 저장해 주세요')
      }
      toast(e.message === 'BACKUP' ? '이력을 남기지 못해 저장하지 않았습니다. 폴더를 확인하고 다시 눌러 주세요' : e.message === 'NOTOPEN' ? '목록에서 이 문서를 다시 누른 뒤 저장해 주세요' : full ? '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
        : e.name === 'NotFoundError' ? '폴더를 찾지 못했습니다. 저장할 폴더를 골라 주세요'
          : draft.saved ? '저장하지 못했습니다. 다시 눌러 주세요' : '저장하지 못했습니다. 쓰던 내용은 남아 있으니 다시 눌러 주세요')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const press = async () => {
    if (ask || wait) return undefined
    if (draft.saved && draft.target && !lost) return save(draft.target.base) // 이미 만든 파일에 이어 저장
    setName(cleanName(draft.base || `${draft.sub || draft.title} ${today()}`))
    setAsk(true)
  }

  useImperativeHandle(ref, () => ({ save: press }))
  useEffect(() => { viewer.current?.onSave?.(press) }) // 문서 화면의 Ctrl+S

  const discard = async () => {
    // 아무것도 쓰지 않은 새 문서면 묻지 않는다
    const d = draft.mem ? await viewer.current.flush(draft.id).catch(() => null) : null
    const free = await viewer.current.own(draft.id)
    if (!free) return toast('다른 탭에서 쓰고 있는 문서입니다')
    if ((d && !d.dirty) || await sure({ title: draft.saved ? '고친 내용을 저장하지 않고 닫을까요?' : '쓰던 문서를 저장하지 않고 닫을까요?', yes: '저장하지 않고 닫기', no: '계속 작성', danger: true })) {
      viewer.current.forget(draft.id)
      const job = dropDraft(draft.id)
      onDrop()
      await job
    }
    free()
  }
  // 새 문서를 다른 폴더에 저장할 때, 폴더를 옮겼거나 이름을 바꿨을 때
  const pick = async () => {
    const root = await window.showDirectoryPicker({ mode: 'readwrite', id: 'hgdesk' }).catch(() => null)
    if (!root) return
    let to = { root, dir: [], fid: '' }
    for (const f of getState().folders) { // 연결한 폴더 안이면 그 자리로
      const dir = await f.handle.resolve(root).catch(() => null)
      if (dir) to = { root: f.handle, dir, fid: f.id }
    }
    await put(draft.id, { ...to, target: null, saved: null, edit: false, dirty: draft.dirty || !!draft.saved })
    setLost(false)
  }

  const hwp = draft.ext.startsWith('hwp')
  const bytes = async () => ({
    // 편집기가 아직 여는 중이면 고친 것도 없으니 연 그대로
    bytes: (await viewer.current.flush(draft.id).catch((e) => { if (e.message !== 'NOTOPEN' || draft.dirty) throw e; return draft })).bytes, draft: true,
    n: draft.n, of: draft.edit ? draft.of : 1, name: head?.name || cleanName(draft.target?.base || draft.sub || draft.title),
  })

  return (
    <>
      <Where dirs={path} name={draft.saved?.name} as={draft.sub || draft.title} ext={draft.ext} page={head?.page} />
      {children}
      <PrintButton run={hwp ? undefined : (ready) => viewer.current.print(ready)} load={bytes} />
      <More pdf={hwp && draft.saved && to ? { load: bytes, to } : undefined} cut={onCut && { run: onCut, off: busy || wait }} />
      <Undo run={!draft.saved || draft.dirty ? discard : null} off={busy || wait} />
      <button className="primary" onClick={press} disabled={busy || wait}>저장</button>
      {ask && (
        <Dialog title="저장" onClose={() => setAsk(false)} busy={busy} onSubmit={() => save(cleanName(name), other, risky(draft))}
          foot={<><button type="button" onClick={() => setAsk(false)} disabled={busy}>취소</button><button className="primary" disabled={busy}>저장</button></>}>
          <label>파일 이름<span className="f"><input ref={input} value={name} onChange={(e) => setName(e.target.value)} />.{draft.ext}</span></label>
          {risky(draft).length > 0 && (
            <div className="risk">
              <b>저장하면 달라지는 것</b>
              <ul>{risky(draft).slice(0, 6).map((x) => <li key={x}>{x}</li>)}{risky(draft).length > 6 && <li>외 {risky(draft).length - 6}가지</li>}</ul>
            </div>
          )}
          <p className="at">{where}{(lost || !draft.saved) && <button type="button" onClick={pick}>폴더 고르기</button>}</p>
        </Dialog>
      )}
    </>
  )
}
