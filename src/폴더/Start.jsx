// 첫 화면. 책상 화면 하나에서 단추 자리만 바뀐다: 폴더 열기, 다시 열기, 처음 읽는 동안
import { useLayoutEffect, useRef } from 'react'
import Entrance from '../입장/Entrance.jsx'
import { toast } from '../공통/ui.jsx'
import { pickFolder } from './Folders.jsx'
import { reopen } from './store.js'

// enter = [초대 번호 입력](공동작업). 없을 수 있다. into = 앱이 준비됨, onIn = 다 들어갔을 때
export default function Start({ phase, folders, scan, enter, into, onIn }) {
  const pressed = useRef(false) // 단추를 누른 사람에게만 들어가는 움직임을 보인다. 다시 온 사람은 바로 앱이 열린다
  useLayoutEffect(() => { if (into && !pressed.current) onIn() }, [into, onIn])
  if (phase === 'load') return <div className="enter" />
  if (phase === 'blocked') return <Entrance foot={<p>한결데스크를 연 다른 탭을 닫아 주세요</p>} />
  if (!window.showDirectoryPicker) return <Entrance foot={<p>크롬이나 엣지로 열어 주세요</p>} />
  const press = (run) => () => { pressed.current = true; return run() }
  const again = async () => { if (!await reopen()) toast('[내 폴더 다시 열기]를 누르고 허용을 골라 주세요') }
  const foot = phase === 'ready' ? (
    <>
      <progress max={scan?.all || 1} value={!scan ? 1 : scan.step === 'read' ? scan.done : 0} aria-label="읽는 중" />
      <p className="num">{!scan ? '다 읽음' : scan.step === 'find' ? `파일 ${scan.all}개 찾음` : `파일 ${scan.all}개 중 ${scan.done}개 읽음`}</p>
    </>
  ) : phase === 'ask' ? (
    <>
      <button className="primary" onClick={press(again)}>내 폴더 다시 열기</button>
      <p>{folders.map((f) => f.name).join(', ')}</p>
    </>
  ) : (
    <>
      <button className="primary" onClick={press(pickFolder)}>내 폴더 열기</button>{enter && <span onClick={press(() => {})}>{enter}</span>}
    </>
  )
  return <Entrance foot={foot} into={into} onIn={onIn} />
}
