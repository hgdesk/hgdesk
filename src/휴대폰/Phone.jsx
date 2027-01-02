// 휴대폰 화면. 문서 하나를 피클(AI)과 이야기하며 고친다. 폴더는 쓰지 않고, 고른 파일로 바로 공동작업을 시작한다
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { APP_NAME } from '../config.js'
import { Sure, sure } from '../공통/Dialog.jsx'
import { Icon, Toast, toast } from '../공통/ui.jsx'
import Band, { banded } from '../공유/Band.jsx'
import { Begin, Enter, Knocks, Waiting } from '../공유/Boxes.jsx'
import { useInvite } from '../공유/link.js'
import { dayOf, freshAll, Say, Talk, Who } from '../공유/Rooms.jsx'
import { set, titleOf } from '../공유/shares.js'
import { RISKY, useShare } from '../공유/useShare.js'
import ExcelLive from '../문서/ExcelLive.jsx'
import ExcelView from '../문서/ExcelView.jsx'
import Viewer from '../문서/Viewer.jsx'
import WordLive from '../문서/WordLive.jsx'
import WordView from '../문서/WordView.jsx'
import Entrance from '../입장/Entrance.jsx'
import Call from './Call.jsx'
import Out from './Out.jsx'
import { pick } from './pick.js'
import { useScreen } from './screen.js'

const LAST = 'hgdesk-open' // 연 문서. 피클 앱에 다녀오는 사이 브라우저가 화면을 비워도 그 문서로 돌아온다

export default function Phone() {
  const [openId, setOpenId] = useState(() => sessionStorage.getItem(LAST) || '')
  const [tab, setTab] = useState('talk') // talk 대화 | doc 문서
  const [tick, setTick] = useState(0)
  const [box, setBox] = useState('') // 열린 창 begin | enter | call | out
  const [picked, setPicked] = useState(null) // 고른 파일 { name, ext, bytes }
  const [reading, setReading] = useState(false)
  const [invite, dropInvite] = useInvite()
  const hwp = useRef(null)
  const excel = useRef(null)
  const word = useRef(null)
  const used = useRef({}) // 한 번 연 형식의 화면은 떠날 때 마저 올리도록 그대로 둔다
  const file = useRef(null)

  const go = (id) => {
    if (id && !history.state?.room) history.pushState({ room: true }, '') // 휴대폰의 뒤로 가기가 목록으로 가게
    if (id && id !== openId) setTab('talk')
    flushSync(() => setOpenId(id))
  }
  const share = useShare({ openId, draft: null, go, again: () => setTick((t) => t + 1), views: () => ({ live: (ext) => ({ xlsx: excel, docx: word }[ext] || hwp).current }), mail: () => {} })
  const { s } = share
  const { no } = share
  useEffect(() => { sessionStorage.setItem(LAST, openId) }, [openId])
  const close = useRef(null)
  useEffect(() => { close.current = () => { setBox(''); if (share.s) share.close('') } })
  useEffect(() => {
    const back = () => close.current()
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useScreen(tab)
  // 문서를 보고 있으면 「고친 것 있음」 표시를 지운다
  const seen = tab === 'doc' && s?.stirred
  useEffect(() => { if (seen) set(no, { stirred: false }) }, [seen, no])

  const choose = async (e) => {
    const f = e.target.files[0]
    e.target.value = '' // 같은 파일을 다시 골라도 알게
    if (!f) return
    setReading(true)
    try {
      const { loss, ...got } = await pick(f)
      if (loss && !await sure(RISKY)) return
      setPicked(got)
      setBox('begin')
    } catch (x) {
      toast(x.say || '파일을 읽지 못했습니다. 다시 골라 주세요')
    } finally {
      setReading(false)
    }
  }
  const start = async ({ name, due }) => {
    if (!await share.startFile({ name, due, file: picked })) return
    setPicked(null)
    setBox('call')
  }

  const target = share.still ? { doc: share.still } : share.doc ? { live: share.doc } : null
  const ext = s?.file?.ext || ''
  const kind = ext.startsWith('hwp') ? 'hwp' : ext
  if (kind) used.current[kind] = true
  const of = (k) => (kind === k && target) || {}
  const news = s ? freshAll([s]) : 0
  const buttons = (
    <>
      <button className="primary" onClick={() => file.current.click()} disabled={reading}>{reading ? '읽는 중' : '문서 고르기'}</button>
      <button onClick={() => setBox('enter')}>초대 번호 입력</button>
    </>
  )
  return (
    <div className="phone">
      {s ? (
        <>
          <header className="phone-bar">
            <button className="back" aria-label="목록" onClick={() => history.back()}><Icon name="left" size={24} /></button>
            <div className="phone-tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'talk'} onClick={() => setTab('talk')}>대화{news > 0 && <i className="fresh num" aria-label={`새 메시지 ${news}개`}>{news}</i>}</button>
              <button role="tab" aria-selected={tab === 'doc'} onClick={() => setTab('doc')}>문서{s.stirred && tab !== 'doc' && <i className="stir" role="img" aria-label="고친 것 있음" />}</button>
            </div>
            <button onClick={() => setBox('out')} disabled={!target || share.busy || !!s.over || !!s.lost}>내보내기</button>
          </header>
          {tab === 'talk' && (
            <div className="phone-head">
              <h1>{titleOf(s)}</h1>
              {!s.over && <Who s={s}>{s.owner && <button className={s.room?.people.length > 1 ? '' : 'primary'} onClick={() => setBox('call')} disabled={!s.room || s.late}>피클 부르기</button>}</Who>}
            </div>
          )}
          {banded(share) && <Band x={share} />}
        </>
      ) : share.loaded && (share.shares.length ? <List x={share} buttons={buttons} /> : (
        <Entrance foot={buttons} say={<><h1>AI비서와 함께 문서를 완성하세요</h1><p>한글, 엑셀, 워드</p></>} />
      ))}
      <main hidden={!s}>
        <div className={tab === 'doc' && s ? 'work' : 'work away'}>
          {used.current.hwp && <div className="pc"><Viewer view={kind === 'hwp' && target ? { kind: target.live ? 'live' : 'doc', ...target } : null} tick={tick} shut={!s} ref={hwp} /></div>}
          {used.current.xlsx && <><ExcelLive live={of('xlsx').live || null} tick={tick} ref={excel} /><ExcelView doc={of('xlsx').doc || null} tick={tick} /></>}
          {used.current.docx && <div className="pc"><WordLive live={of('docx').live || null} tick={tick} ref={word} /><WordView doc={of('docx').doc || null} tick={tick} /></div>}
          {s && !target && <div className="cover" role="status">여는 중</div>}
        </div>
        {s && tab === 'talk' && <section className="phone-talk" aria-label="대화"><Talk s={s} />{!s.over && <Say key={no} no={no} />}</section>}
      </main>
      <input type="file" ref={file} hidden onChange={choose} aria-label="문서 고르기" />{/* 형식을 걸지 않는다. 휴대폰이 hwp 를 몰라 고를 수 없게 막는다 */}
      {box === 'begin' && picked && <Begin phone x={{ box: { name: picked.name }, busy: share.busy, start, cancel: () => { share.cancel(); setPicked(null); setBox('') } }} />}
      {(box === 'enter' || invite) && <Enter key={invite?.no} from={invite} onClose={() => { dropInvite(); setBox('') }} onDone={(n) => { dropInvite(); setBox(''); share.open(n) }} />}
      {box === 'call' && s?.room && <Call s={s} onClose={() => setBox('')} />}
      {box === 'out' && target && <Out x={share} onClose={() => setBox('')} />}
      {share.waiting && <Waiting no={share.waiting} onClose={() => share.setWaiting('')} />}
      <Knocks x={{ ...share, folder: share.open }} />
      <Sure />
      <Toast />
    </div>
  )
}

// 전에 쓰던 문서들
function List({ x, buttons }) {
  return (
    <>
      <header className="phone-top"><img src="/favicon.svg" alt="" /><h1>{APP_NAME}</h1></header>
      <ul className="phone-list">
        {x.shares.map((s) => {
          const n = freshAll([s])
          return (
            <li key={s.no}>
              <button className="go" onClick={() => x.open(s.no)}>
                <b>{titleOf(s)}{n > 0 && <i className="fresh num" aria-label={`새 메시지 ${n}개`}>{n}</i>}</b>
                <span>{s.state === 'wait' ? '허락을 기다리는 중' : s.over ? '공동작업 끝남' : s.late ? '마감 지남' : s.due > 0 ? `${dayOf(s.due)}까지` : ''}</span>
              </button>
              {s.state === 'in' && !s.over && <button onClick={() => (s.owner ? x.wipe(s.no) : x.quit(s.no))} disabled={x.busy}>{s.owner ? '끝내기' : '나가기'}</button>}
            </li>
          )
        })}
      </ul>
      <div className="phone-foot">{buttons}</div>
    </>
  )
}
