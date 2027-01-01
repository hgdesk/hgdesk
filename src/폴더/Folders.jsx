// 왼쪽 위 폴더 칸과 못 읽은 파일 창
import { useEffect, useMemo, useRef, useState } from 'react'
import { sure } from '../공통/Dialog.jsx'
import { Icon, toast } from '../공통/ui.jsx'
import NewFolder from './NewFolder.jsx'
import { addFolder, dropFolder } from './store.js'
import { GOV, isGov } from '../정부서식/gov.js'
import { SHARE } from '../config.js'

export async function pickFolder() {
  let h
  try {
    h = await window.showDirectoryPicker({ mode: 'read', id: 'hgdesk' })
  } catch (e) {
    if (e.name !== 'AbortError') toast('폴더를 열지 못했습니다. 다른 폴더를 골라 주세요')
    return
  }
  const no = await addFolder(h)
  if (no) toast(no)
}

// 문서들에서 폴더 나무를 만든다 [{ key, name, n, kids }]. dirs = 문서가 없어도 보일 폴더들
function tree(folders, docs, dirs) {
  const top = folders.map((f) => ({ key: f.id, name: f.name, n: 0, gone: f.gone, kids: new Map() }))
  const by = new Map(top.map((t) => [t.key, t]))
  const put = (fid, dir, n) => {
    let t = by.get(fid)
    if (!t) return
    t.n += n
    for (const d of dir) {
      if (!t.kids.has(d)) t.kids.set(d, { key: t.key + '/' + d, name: d, n: 0, kids: new Map() })
      t = t.kids.get(d)
      t.n += n
    }
  }
  docs.forEach((x) => put(x.file.fid, x.file.dir, 1))
  dirs?.forEach((l, fid) => l.forEach((dir) => put(fid, dir, 0)))
  return top
}

// 「정부 서식」과 그 아래 규칙들. 규칙은 찾은 것이 없어도 늘 보인다
const govTree = (all, found) => {
  const kids = new Map(all.map((x) => [x.dirKey, { key: x.dirKey, name: x.group, n: 0, kids: new Map() }]))
  found.forEach((x) => { kids.get(x.dirKey).n++ })
  return { key: GOV, name: '정부 서식', n: found.length, fixed: true, kids }
}

// 목록에서만 뺀다. 파일은 그대로 있다
async function drop(t) {
  if (!await sure({ title: `「${t.name}」 폴더를 목록에서 뺄까요?`, text: '파일은 그대로 있습니다', yes: '빼기' })) return
  dropFolder(t.key).then(() => toast('목록에서 뺐습니다'), () => toast('쓰던 내용을 보관하지 못해 빼지 않았습니다. 먼저 [저장]을 눌러 주세요'))
}

// 연결한 폴더(맨 위)만 이름 곁에 빼기 그림이 있다. fixed = 뺄 수 없는 것(정부 서식). unit = 숫자 뒤에 붙는 말
function Node({ t, depth, dir, open, onOpen, onPick, onMenu, unit }) {
  const kids = [...t.kids.values()].sort((a, b) => b.name.localeCompare(a.name, 'ko', { numeric: true }))
  const on = dir === t.key
  const isOpen = open[t.key] ?? (depth === 0 && !t.fixed)
  return (
    <li>
      <div className={'d top' + (on ? ' on' : '')} style={{ paddingLeft: depth * 18 }} onContextMenu={t.fixed ? undefined : (e) => onMenu(e, t.key)}>
        {kids.length
          ? <button className="x" aria-expanded={isOpen} aria-label={t.name + ' 하위 폴더'} onClick={() => onOpen(t.key, !isOpen)}><Icon name="right" size={16} /></button>
          : <span className="x" />}
        <button className="n" aria-current={on || undefined} onClick={() => onPick(t.key, t.name)} title={t.name}>
          <Icon name={isGov(t.key) ? 'globe' : 'folder'} /><span>{t.name}</span>
        </button>
        {depth === 0 && !t.fixed && <button className="out" onClick={() => drop(t)} aria-label={t.name + ' 빼기'} title="목록에서 빼기"><Icon name="minus" size={18} /></button>}
        <span className="c num">{t.gone ? '없음' : t.n + unit}</span>
      </div>
      {isOpen && kids.length > 0 && <ul>{kids.map((k) => <Node key={k.key} {...{ t: k, depth: depth + 1, dir, open, onOpen, onPick, onMenu, unit }} />)}</ul>}
    </li>
  )
}

export default function Folders({ folders, docs, dirs, gov, bad, scan, dir, onPick, onMenu, unit, trash, onTrash, children }) {
  const [open, setOpen] = useState({})
  const [show, setShow] = useState(false)
  const pop = useRef(null)
  const btn = useRef(null)
  const top = useMemo(() => tree(folders, docs, dirs), [folders, docs, dirs])
  // 만든 폴더를 고르고, 거기까지 펼친다
  const made = (key, name) => {
    const up = key.split('/').slice(0, -1).map((_, i, a) => [a.slice(0, i + 1).join('/'), true])
    setOpen({ ...open, ...Object.fromEntries(up) })
    onPick(key, name, true)
  }

  useEffect(() => {
    if (!show) return undefined
    const down = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setShow(false) }
    const keyd = (e) => { if (e.key === 'Escape') { setShow(false); btn.current?.focus() } }
    const away = () => setShow(false) // 편집기(다른 창)를 누르면
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', keyd)
    window.addEventListener('blur', away)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', keyd)
      window.removeEventListener('blur', away)
    }
  }, [show])

  return (
    <nav className="dirs" aria-label="폴더">
      <div className="head">{!SHARE && <h2>폴더</h2>}<div>{children}{folders.length > 0 && <NewFolder folders={folders} at={isGov(dir) ? '' : dir} onMade={made} />}</div></div>
      <div className="scroll">
        <ul>
          {folders.length > 0 && <li><div className={'d' + (dir ? '' : ' on')}><span className="x" />
            <button className="n" aria-current={!dir || undefined} onClick={() => onPick('', '')}><Icon name="folder" /><span>모든 폴더</span><span className="c num">{docs.length + unit}</span></button>
          </div></li>}
          {top.map((t) => <Node key={t.key} {...{ t, depth: 0, dir, open, onPick, onMenu, unit }} onOpen={(k, v) => setOpen({ ...open, [k]: v })} />)}
          {folders.length > 0 && gov.all.length > 0 && <Node {...{ t: govTree(gov.all, gov.found), depth: 0, dir, open, onPick, unit }} onOpen={(k, v) => setOpen({ ...open, [k]: v })} />}
          {folders.length > 0 && <li><div className="d"><span className="x" />
            <button className="n" onClick={onTrash}><Icon name="bin" /><span>휴지통</span><span className="c num">{trash}파일</span></button>
          </div></li>}
        </ul>
      </div>
      {scan?.step === 'read' && (
        <div className="reading num"><progress max={scan.all} value={scan.done} aria-label="읽는 중" />파일 {scan.all}개 중 {scan.done}개 읽음</div>
      )}
      <div className="foot">
        <button onClick={pickFolder}>+ 폴더 추가</button>
        {bad.length > 0 && <button ref={btn} aria-expanded={show} onClick={() => setShow(!show)}>못 읽은 파일 {bad.length}개</button>}
      </div>
      {show && bad.length > 0 && (
        <div className="folds" ref={pop}>
          <ul>{bad.map((b) => <li key={b.key} title={b.path.join(' / ')}><span>{b.name}</span><span className="c">{b.why}</span></li>)}</ul>
        </div>
      )}
    </nav>
  )
}
