// 왼쪽 아래 목록. 화살표로 넘긴다: 문서(최근 쓴 것·고른 폴더·찾은 문서) → 시기별 → 양식별 → 업체별 → 자주 쓴 것
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../공통/ui.jsx'
import { filesOf, groupsOf, VIEWS } from './docs.js'
import { File, Mark, Row } from './Row.jsx'

const PAGE = 200
const ALL = ['문서', ...VIEWS]

// 접었다 펴는 한 묶음(양식, 업체)
function Group({ name, docs, open, onToggle, openId, ws, row }) {
  const [more, setMore] = useState(PAGE)
  const n = Math.max(more, docs.findIndex((x) => x.id === openId) + 1) // 연 문서는 늘 보이게
  return (
    <li>
      <details open={open} onToggle={(e) => { const v = e.currentTarget.open; if (v !== open) onToggle(v) }}>
        <summary><Icon name="right" size={16} /><b><Mark text={name} ws={ws} /></b><span>{docs.length}건</span></summary>
        {open && <ul>{docs.slice(0, n).map(row)}</ul>}
        {open && docs.length > n && <button className="wide" onClick={() => setMore(n + PAGE)}>더 보기</button>}
      </details>
    </li>
  )
}

// fx = 파일 고르기와 복사 따위(파일/useFiles.js). view 0 = 문서, 1부터 = VIEWS. gov = 정부 서식을 골랐으면 그 서식들, govOn = 연 서식
export default function List({ title, view, onView, drafts, docs, gov, govOn, onGov, byFile, ws, openId, onOpen, fx }) {
  const [more, setMore] = useState(PAGE)
  const [shut, setShut] = useState({})
  // 찾을 때만 건마다 보이고, 그 밖에는 파일마다 한 줄이다
  const rows = useMemo(() => {
    if (view) return groupsOf(view - 1, docs, new Date())
    return (byFile ? filesOf(docs) : docs).map((x) => ({ docs: [x] }))
  }, [view, docs, byFile])
  // 새로 쓰기 시작한 문서는 맨 위에 있으니 올려 보여 준다. 있던 파일을 고칠 때는 보던 자리에 둔다
  const scroll = useRef(null)
  const writing = drafts.some((x) => x.id === openId && !x.edit)
  useEffect(() => { if (writing) scroll.current.scrollTop = 0 }, [writing, openId])
  const last = view === 1 // 시기별(작년 이달과 다음 달)
  const turn = (n) => onView((n + ALL.length) % ALL.length)

  return (
    <section className="list" aria-label="문서 목록">
      <div className="turn">
        {!gov && <button onClick={() => turn(view - 1)} aria-label="앞 목록"><Icon name="left" size={22} /></button>}
        <div>
          <h2 aria-live="polite">{title}</h2>
          {!gov && (fx.note || fx.picked.length > 1) && (
            <div className="many num" role="status">{fx.note || <>{fx.picked.length}개 선택<button onClick={fx.clear}>취소</button></>}</div>
          )}
          {!gov && !fx.note && fx.picked.length < 2 && (
            <div className="dots">
              {ALL.map((v, i) => <button key={v} onClick={() => turn(i)} aria-pressed={i === view} aria-label={v} title={v}><i /></button>)}
            </div>
          )}
        </div>
        {!gov && <button onClick={() => turn(view + 1)} aria-label="다음 목록"><Icon name="right" size={22} /></button>}
      </div>
      <div className="scroll" ref={scroll} tabIndex={-1} onContextMenu={byFile && !view && !gov ? (e) => fx.listMenu(e) : undefined}>
        {!(gov || rows).length && !drafts.length && <p className="none">{gov ? '서식' : '문서'} 없음</p>}
        <ul className={rows.some((g) => g.name) ? 'tree' : ''}>
          {drafts.map((x) => {
            const props = { x, on: x.id === openId, onOpen: (y) => onOpen(y), tag: x.edit ? '수정 중' : '작성 중' }
            return byFile && !view ? <File key={x.id} {...props} name={x.saved?.name || x.sub || x.title} /> : <Row key={x.id} {...props} ws={ws} />
          })}
          {gov?.map((x) => <File key={x.id} x={x} name={x.title} on={x.id === govOn} onOpen={onGov} />)}
          {!gov && rows.slice(0, more).map((g) => {
            const row = (x) => <Row key={x.id} x={x} on={x.id === openId} ws={ws} onOpen={onOpen} tag={g.done?.has(x.same) ? '올해 씀' : ''} />
            if (byFile && !view) {
              const x = g.docs[0]
              return <File key={x.file.key} x={x} name={x.name} on={openId.slice(0, openId.lastIndexOf('#')) === x.file.key}
                onOpen={(y, e) => { if (!fx.press(y, e)) onOpen(y) }} onDelete={fx.picked.length > 1 ? null : (y) => fx.remove([y.file.key])} onMenu={fx.listMenu} pick={fx.picked.includes(x.file.key)} cut={fx.cutKeys.has(x.file.key)} />
            }
            if (!view) return row(g.docs[0])
            const open = shut[g.key] ?? (last || g.docs.some((x) => x.id === openId))
            return <Group key={g.key} name={g.name} docs={g.docs} open={open} onToggle={(v) => setShut((s) => ({ ...s, [g.key]: v }))} openId={openId} ws={ws} row={row} />
          })}
        </ul>
        {!gov && rows.length > more && <button className="wide" onClick={() => setMore(more + PAGE)}>더 보기</button>}
      </div>
    </section>
  )
}
