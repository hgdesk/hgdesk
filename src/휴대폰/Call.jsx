// [피클 부르기]: 피클 앱에 붙여 넣을 말을 복사한다. 들어온 사람을 빼는 것도 여기서 한다
import { useState } from 'react'
import Dialog, { sure } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { callOf } from '../공유/link.js'
import { kick, nameOf, spaced } from '../공유/shares.js'
import { why } from '../공유/useShare.js'

export default function Call({ s, onClose }) {
  const [busy, setBusy] = useState(false)
  const copy = () => navigator.clipboard.writeText(callOf(s.no)).then(() => toast('복사했습니다. 피클 앱 대화에 붙여 넣어 주세요'), () => toast('복사하지 못했습니다. 초대 번호를 피클에게 알려 주세요'))
  const drop = async (p) => {
    if (!await sure({ title: `${nameOf(s, p.id)}님을 뺄까요?`, text: '빼면 이 문서와 대화를 볼 수 없습니다', yes: '빼기', danger: true })) return
    setBusy(true)
    await kick(s.no, p.id).catch((e) => toast(why(e)))
    setBusy(false)
  }
  const others = s.room.people.filter((p) => p.id !== s.id)
  return (
    <Dialog title="피클 부르기" onClose={onClose} busy={busy} onSubmit={copy}
      foot={<><button type="button" onClick={onClose} disabled={busy}>닫기</button><button className="primary" data-first="" disabled={busy}>부르는 말 복사</button></>}>
      <ol className="steps">
        <li>[부르는 말 복사]를 누릅니다</li>
        <li>피클 앱 대화에 붙여 넣습니다</li>
        <li>여기로 돌아와 [허락]을 누릅니다</li>
      </ol>
      <div className="risk">피클도 문서 내용을 봅니다. 개인정보가 든 문서인지 먼저 확인해 주세요</div>
      <p className="num">초대 번호 {spaced(s.no)}</p>
      {others.length > 0 && (
        <ul className="people">
          {others.map((p) => (
            <li key={p.id}><span>{nameOf(s, p.id)}</span><button type="button" onClick={() => drop(p)} disabled={busy} aria-label={nameOf(s, p.id) + ' 빼기'}>빼기</button></li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
