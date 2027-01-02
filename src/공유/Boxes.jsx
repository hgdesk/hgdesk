// 공동작업 창들: 방 열기, 초대, 끝내기, 초대 번호로 들어가기, 허락 기다리기, 들어오려는 사람 알림
import { useState } from 'react'
import Dialog, { sure, Tip } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { dayOf } from './Rooms.jsx'
import { admit, find, kick, knock, leave, nameOf, othersOf, spaced, titleOf } from './shares.js'
import { NAME, why } from './useShare.js'

const NEED = '이름을 입력해 주세요'
const lastName = () => localStorage.getItem(NAME) || ''

// 고를 수 있는 마감: 오늘부터 이레 뒤까지, 그날 밤 12시. 처음 값은 사흘 뒤, 주말이면 월요일
const ends = () => { const d = new Date(); return Array.from({ length: 8 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() - 1) }
const usual = (list) => list.find((t, i) => i >= 3 && new Date(t).getDay() % 6)

// phone = 휴대폰. 파일 이름이 곧 할 일이고, 마감은 가장 멀리 둔다
export function Begin({ x, phone }) {
  const [name, setName] = useState(lastName)
  const [task, setTask] = useState('')
  const [days] = useState(ends)
  const [due, setDue] = useState(() => (phone ? days.at(-1) : usual(days)))
  const [tried, setTried] = useState(false)
  const go = () => { setTried(true); if ((phone || task.trim()) && name.trim()) x.start({ name: name.trim(), task: task.trim(), due }) }
  return (
    <Dialog title="공동작업 시작" onClose={x.cancel} busy={x.busy} onSubmit={go}
      foot={<><button type="button" onClick={x.cancel} disabled={x.busy}>취소</button><button className="primary" disabled={x.busy}>{x.busy ? '올리는 중' : '시작'}</button></>}>
      <p>{x.box.name}</p>
      {!phone && <label>할 일<span className="f"><Tip text={tried && !task.trim() ? '할 일을 입력해 주세요' : ''}><input data-first="" value={task} maxLength={40} onChange={(e) => setTask(e.target.value)} /></Tip></span></label>}
      <label>마감<select value={due} onChange={(e) => setDue(+e.target.value)}>{days.map((t) => <option key={t} value={t}>{dayOf(t)}</option>)}</select></label>
      <label>내 이름<span className="f"><Tip text={tried && (phone || task.trim()) && !name.trim() ? NEED : ''}><input {...(phone ? { 'data-first': '' } : {})} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></Tip></span></label>
      <p>문서와 대화를 잠가서 인터넷에 맡깁니다</p>
    </Dialog>
  )
}

const MOST = 5 // 나를 포함해 함께할 수 있는 사람(server/room.js)

export function Panel({ x }) {
  const s = find(x.box.no)
  const { room } = s
  const [busy, setBusy] = useState(false)
  const close = () => x.setBox(null)
  const copy = () => navigator.clipboard.writeText(spaced(s.no)).then(() => toast('번호를 복사했습니다'), () => toast('복사하지 못했습니다. 번호를 직접 알려 주세요'))
  const doing = async (fn) => {
    setBusy(true)
    await fn().catch((e) => toast(why(e)))
    setBusy(false)
  }
  const drop = async (p) => {
    if (await sure({ title: `${nameOf(s, p.id)}님을 뺄까요?`, text: '빼면 이 문서와 대화를 볼 수 없습니다', yes: '빼기', danger: true })) doing(() => kick(s.no, p.id))
  }
  const people = [...room.people].sort((a, b) => (b.id === s.id) - (a.id === s.id))
  return (
    <Dialog title="초대" mid onClose={close} busy={busy} onSubmit={close} foot={<button className="primary" data-first="" disabled={busy}>닫기</button>}>
      <div>
        <b>초대 번호</b>
        <div className="invite"><b className="num">{spaced(s.no)}</b><button type="button" onClick={copy}>번호 복사</button></div>
      </div>
      <div>
        <b className="num">함께하는 사람 {people.length} / {MOST}명</b>
        <ul className="people">
          {people.map((p) => (
            <li key={p.id}>
              <span>{nameOf(s, p.id)}{p.id === s.id && '(나)'}</span>
              {p.owner && <small>시작한 사람</small>}
              {s.owner && !p.owner && <button type="button" onClick={() => drop(p)} disabled={busy} aria-label={nameOf(s, p.id) + ' 빼기'}>빼기</button>}
            </li>
          ))}
          {(s.wait || []).map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              <small>들어오려고 합니다</small>
              <button type="button" onClick={() => doing(() => admit(s.no, p, false))} disabled={busy}>거절</button>
              <button type="button" className="primary" onClick={() => doing(() => admit(s.no, p, true))} disabled={busy}>허락</button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}

const POST = 'hgdesk-end-mail' // 끝낸 뒤 메일첨부 창을 열지. 지난번에 고른 대로

// at = 저장할 곳
export function End({ x, at }) {
  const s = find(x.box.no)
  const [post, setPost] = useState(() => localStorage.getItem(POST) !== 'no')
  const who = othersOf(s).map((p) => nameOf(s, p.id)).join(', ')
  const go = () => {
    localStorage.setItem(POST, post ? 'yes' : 'no')
    x.stop(s.no, post)
  }
  return (
    <Dialog title="공동작업을 끝낼까요?" mid onClose={() => x.setBox(null)} busy={x.busy} onSubmit={go}
      foot={<><button type="button" data-first="" onClick={() => x.setBox(null)} disabled={x.busy}>취소</button><button className="danger" disabled={x.busy}>{x.busy ? '저장하는 중' : '저장하고 끝내기'}</button></>}>
      <div><b>저장할 곳</b><p>{at}</p></div>
      <div className="way"><label><input type="checkbox" checked={post} onChange={(e) => setPost(e.target.checked)} />저장한 뒤 메일첨부 창 열기</label></div>
      <div className="risk">{who && `${who}님이 아직 보고 있습니다. `}대화는 지워지고 되살릴 수 없습니다</div>
    </Dialog>
  )
}

const digits = (t) => t.replace(/\D/g, '').slice(0, 9)

// onDone(번호) = 신청했거나 이미 들어가 있는 문서, from = 초대 주소에 든 { no, name }
export function Enter({ from, onDone, onClose }) {
  const [no, setNo] = useState(from?.no || '')
  const [name, setName] = useState(() => from?.name || lastName())
  const [tried, setTried] = useState(false)
  const [bad, setBad] = useState('') // 없는 번호
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setTried(true)
    if (busy || no.length < 9 || !name.trim()) return
    setBusy(true)
    try {
      localStorage.setItem(NAME, name.trim())
      await knock(no, name.trim())
      onDone(no)
    } catch (e) {
      if (e.message === 'NONE') return setBad(no)
      toast(e.message === 'CROWD' ? '지금은 들어갈 자리가 없습니다. 시작한 사람에게 알려 주세요' : why(e))
    } finally {
      setBusy(false)
    }
  }
  const noTip = tried && no.length < 9 ? '시작한 사람이 알려 준 9자리 번호를 입력해 주세요' : bad && bad === no ? '없거나 끝난 번호입니다. 시작한 사람에게 번호를 물어봐 주세요' : ''
  return (
    <Dialog title="초대 번호로 들어가기" onClose={onClose} busy={busy} onSubmit={go}
      foot={<><button type="button" onClick={onClose} disabled={busy}>취소</button><button className="primary" disabled={busy}>들어가기</button></>}>
      <label>초대 번호<span className="f"><Tip text={noTip}><input data-first="" className="num" inputMode="numeric" autoComplete="off" value={spaced(no)} onChange={(e) => setNo(digits(e.target.value))} /></Tip></span></label>
      <label>내 이름<span className="f"><Tip text={tried && !name.trim() && !noTip ? NEED : ''}><input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></Tip></span></label>
    </Dialog>
  )
}

// 창 밖을 누르면 기다린 채로 창만 닫는다
export function Waiting({ no, onClose }) {
  const stop = () => { if (find(no)) leave(no).catch(() => {}); onClose() }
  return (
    <Dialog title="허락을 기다리는 중" onClose={onClose} foot={<button type="button" onClick={stop}>취소</button>}>
      <p>시작한 사람이 허락하면 문서가 열립니다</p>
      <progress aria-label="기다리는 중" />
    </Dialog>
  )
}

const SOON = 5 * 86400e3 // 지워지기 이만큼 앞에 알린다

// 들어오려는 사람. 여럿이면 한 명씩 보인다. 없으면, 곧 지워지는데 내 폴더에 없는 내용이 든 방을 알린다
export function Knocks({ x }) {
  const { shares, no: openNo } = x
  const [busy, setBusy] = useState(false)
  const [later, setLater] = useState([])
  const s = shares.find((y) => y.owner && y.wait?.length)
  const old = shares.find((y) => y.owner && y.room && y.synced < y.room.n && y.room.ends - Date.now() < SOON && !later.includes(y.no))
  if (!s && old) {
    return (
      <div className="knock" role="alert">
        <p>「{titleOf(old)}」 공동작업이 {dayOf(old.room.ends)}에 지워집니다</p>
        <div><button onClick={() => setLater([...later, old.no])}>나중에</button><button className="primary" onClick={() => x.folder(old.no)} disabled={x.busy}>{old.place ? '내 폴더에 저장' : '문서 열기'}</button></div>
      </div>
    )
  }
  if (!s) return null
  const p = s.wait[0]
  const answer = async (yes) => {
    setBusy(true)
    await admit(s.no, p, yes).catch((e) => toast(why(e)))
    setBusy(false)
  }
  return (
    <div className="knock" role="alert">
      <p><b>{p.name}</b>님이 {s.no !== openNo && `「${titleOf(s)}」 공동작업에 `}들어오려고 합니다</p>
      <div><button onClick={() => answer(false)} disabled={busy}>거절</button><button className="primary" onClick={() => answer(true)} disabled={busy}>허락</button></div>
    </div>
  )
}
