// 왼쪽의 「공동작업」 탭: 할 일과 마감, 함께하는 사람, 대화. 방이 여럿이면 위에 목록이 붙는다
import { useEffect, useMemo, useRef, useState } from 'react'
import { colorOf, nameOf, spaced, titleOf } from './shares.js'
import { draftOf, fresh, keepDraft, LONG, read, tell } from './talk.js'
import { PHONE } from '../휴대폰/phone.js'

const WEEK = '일월화수목금토'
export const dayOf = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일(${WEEK[d.getDay()]})` }
const timeOf = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
const sameMinute = (a, b) => a && b && a.who === b.who && a.what === 'say' && b.what === 'say' && dayOf(a.at) + timeOf(a.at) === dayOf(b.at) + timeOf(b.at)
export const freshAll = (shares) => shares.reduce((n, s) => n + fresh(s), 0)
const Count = ({ n }) => n > 0 && <i className="fresh num" aria-label={`새 메시지 ${n}개`}>{n}</i>

// x = useShare 가 준 것, at = 고른 방의 번호, onPick(번호) = 방을 고른다
export default function Rooms({ x, at, onPick }) {
  const { shares } = x
  const s = shares.find((y) => y.no === at) || shares[0]
  if (!s) return <section className="room" aria-label="공동작업"><p className="none">파일을 열고 위의 [공동작업 시작]을 눌러 주세요</p></section>
  return (
    <section className="room" aria-label="공동작업">
      {shares.length > 1 && (
        <ul className="rooms">
          {shares.map((y) => (
            <li key={y.no}><button className={y === s ? 'on' : ''} aria-current={y === s || undefined} onClick={() => onPick(y.no)}><span>{titleOf(y)}</span><Count n={fresh(y)} /></button></li>
          ))}
        </ul>
      )}
      {s.state === 'wait' ? <Wait s={s} x={x} /> : <Room key={s.no} s={s} x={x} />}
    </section>
  )
}

function Wait({ s, x }) {
  return (
    <header>
      <div className="top"><h2>초대 번호 {spaced(s.no)}</h2><button onClick={() => x.setWaiting(s.no)}>보기</button></div>
      <div className="due">허락을 기다리는 중</div>
    </header>
  )
}

function Room({ s, x }) {
  const left = s.unsent && x.no !== s.no // 닫은 문서에 못 올린 글이 있음. 문서를 다시 열면 올라간다
  return (
    <>
      <header>
        <div className="top">
          <h2>{titleOf(s)}</h2>
          {x.no !== s.no && <button onClick={() => x.open(s.no)} disabled={x.busy}>문서 열기</button>}
          {!s.over && (s.owner ? <button onClick={() => x.setBox({ kind: 'end', no: s.no })} disabled={x.busy}>끝내기</button> : <button onClick={() => x.quit(s.no)} disabled={x.busy}>나가기</button>)}
        </div>
        {(s.due > 0 || left) && <div className="due">{s.due > 0 && `${dayOf(s.due)}까지`}{s.late && <span className="tag ing">마감 지남</span>}{left && <span className="tag ing">올리지 못한 글</span>}</div>}
        {!s.over && (
          <Who s={s}><button onClick={() => x.setBox({ kind: 'panel', no: s.no })} disabled={!s.room}>초대</button></Who>
        )}
      </header>
      <Talk s={s} />
      {!s.over && <Say no={s.no} />}
    </>
  )
}

// 함께하는 사람들. 내가 맨 앞이고, 문서를 열어 둔 사람은 색이 찬다
export function Who({ s, children }) {
  const people = [...(s.room?.people || [])].sort((a, b) => (b.id === s.id) - (a.id === s.id))
  return (
    <div className="who">
      {people.map((p) => <b key={p.id} className={p.on || s.late ? 'on' : ''} style={{ '--c': colorOf(s, p.id) }}>{nameOf(s, p.id)}{p.id === s.id && '(나)'}</b>)}
      {children}
    </div>
  )
}

// 메시지를 쓰는 칸. 휴대폰의 엔터는 줄 바꾸기다
export function Say({ no }) {
  const [text, setText] = useState(() => draftOf(no))
  const box = useRef(null)
  // 문서를 누른 순간 대화가 다시 그려지면 리액트가 초점을 이 칸으로 되돌려, 문서에 칠 글이 여기로 들어온다. 문서로 넘어갔으면 그대로 둔다
  useEffect(() => {
    const el = box.current
    el.focus = (...a) => { if (document.activeElement?.tagName !== 'IFRAME') HTMLElement.prototype.focus.apply(el, a) }
  }, [])
  const put = (t) => { setText(t); keepDraft(no, t) }
  const send = (e) => {
    e.preventDefault()
    box.current.focus()
    if (!text.trim()) return
    tell(no, text.trim())
    put('')
  }
  const enter = (e) => { if (!PHONE && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }
  return (
    <form className="say" onSubmit={send}>
      <textarea ref={box} rows={1} value={text} maxLength={LONG} placeholder="메시지 입력" aria-label="메시지 입력" onChange={(e) => put(e.target.value)} onKeyDown={enter} />
      <button className="primary">보내기</button>
    </form>
  )
}

export function Talk({ s }) {
  const { no, id: me, talk = [], outs = [] } = s
  const box = useRef(null)
  const low = useRef(true) // 맨 아래를 보고 있다
  const names = useMemo(() => Object.fromEntries(talk.filter((x) => x.what !== 'say').map((x) => [x.who, x.t])), [talk]) // 나간 사람의 이름도
  const n = talk.at(-1)?.n
  const mine = outs.at(-1)?.id
  const seen = () => { if (low.current && document.visibilityState === 'visible') read(no) }
  useEffect(() => { if (mine) box.current.scrollTop = 0 }, [mine])
  useEffect(() => {
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [n]) // eslint-disable-line react-hooks/exhaustive-deps
  const scroll = () => { low.current = box.current.scrollTop > -40; seen() }
  return (
    <div className="talk" ref={box} onScroll={scroll} tabIndex={-1}>
      <ul aria-live="polite">
        {talk.map((x, i) => {
          const was = talk[i - 1]
          const day = (!was || dayOf(was.at) !== dayOf(x.at)) && <li key={'d' + x.n} className="sys">{dayOf(x.at)}</li>
          const name = nameOf(s, x.who) || names[x.who] || '나간 사람'
          if (x.what !== 'say') return [day, <li key={x.n} className="sys">{name}님이 {x.what === 'in' ? '들어왔습니다' : '나갔습니다'}</li>]
          return [day, (
            <li key={x.n} className={x.who === me ? 'me' : ''}>
              {x.who !== me && !sameMinute(was, x) && <b style={{ color: colorOf(s, x.who) }}>{name}</b>}
              <p>{x.t}</p>
              {!sameMinute(x, talk[i + 1]) && <time className="num">{timeOf(x.at)}</time>}
            </li>
          )]
        })}
        {outs.map((x) => <li key={x.id} className="me out"><p>{x.t}</p><time>{s.online === false ? '연결되면 보냅니다' : '보내는 중'}</time></li>)}
      </ul>
    </div>
  )
}
