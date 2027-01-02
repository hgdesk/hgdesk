// [내보내기]: 지금 문서를 파일로 만들어 다른 앱에 보내거나 휴대폰에 저장한다
// 파일을 먼저 만들어 두고 단추를 누르게 한다. 누른 뒤에 만들면 시간이 지나 브라우저가 다른 앱 열기를 막는다
import { useEffect, useState } from 'react'
import Dialog from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { save } from '../메일/hand.js'
import { why } from '../공유/useShare.js'

// x = useShare 가 준 것
export default function Out({ x, onClose }) {
  const [got, setGot] = useState(null) // { f, n, lost }
  const [bad, setBad] = useState('')
  useEffect(() => {
    let alive = true
    x.pack().then((r) => { if (alive) setGot(r) }, (e) => { if (alive) setBad(e.say || why(e)) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const f = got?.f
  const may = f && navigator.canShare?.({ files: [f] }) // 안드로이드 크롬은 한글·엑셀 파일을 다른 앱에 넘기지 못한다
  const done = () => { x.packed(got.n); onClose() }
  const send = () => navigator.share({ files: [f] }).then(done, (e) => { if (e.name !== 'AbortError') toast('보내지 못했습니다. [휴대폰에 저장]을 눌러 주세요') })
  const keep = () => { save([f]); done(); toast('휴대폰에 저장했습니다') }
  return (
    <Dialog title="내보내기" onClose={onClose} onSubmit={may ? send : keep}
      foot={<>
        <button type="button" onClick={onClose}>취소</button>
        {may && <button type="button" onClick={keep}>휴대폰에 저장</button>}
        <button className="primary" disabled={!f}>{may ? '다른 앱으로 보내기' : '휴대폰에 저장'}</button>
      </>}>
      <p>{bad || (f ? f.name : '파일을 만드는 중')}</p>
      {got?.lost?.length > 0 && <div className="risk">원래 문서의 꾸밈 일부가 빠집니다</div>}
    </Dialog>
  )
}
