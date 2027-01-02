// 번호가 든 초대 주소(#in=번호&name=이름). 누르면 번호와 이름이 채워진 입장 창이 열린다. 허락은 그대로 받아야 한다
import { useEffect, useState } from 'react'
import { spaced } from './shares.js'

export const AI = '피클'
const linkOf = (no, name) => `${location.origin}/#in=${no}&name=${encodeURIComponent(name)}`

// 피클 앱의 대화에 붙여 넣을 말
export const callOf = (no) => `한결데스크에서 나와 같은 문서를 함께 고쳐 주세요.

1. 브라우저로 ${linkOf(no, AI)} 을 열고 [들어가기]를 눌러 주세요. 번호를 물으면 ${spaced(no)} 을 입력해 주세요.
2. 내가 허락하면 문서가 열립니다. 열릴 때까지 기다려 주세요.
3. 문서가 열리면 [공동작업]의 대화에 인사를 남겨 주세요.
4. 대화에 내가 쓰는 말대로 문서를 고치고, 무엇을 어떻게 바꿨는지 대화에 짧게 써 주세요.
5. 내가 끝났다고 할 때까지 화면을 닫지 말고 새 말이 있는지 계속 확인해 주세요.`

function take() {
  const q = new URLSearchParams(location.hash.slice(1))
  const no = (q.get('in') || '').replace(/\D/g, '')
  if (!q.has('in')) return null
  history.replaceState(history.state, '', location.pathname + location.search) // 새로고침할 때 창이 또 열리지 않게
  return no.length === 9 ? { no, name: (q.get('name') || '').trim().slice(0, 20) } : null
}
const first = take()

// 주소로 온 초대 { no, name } 와 그것을 지우는 함수. 이미 열어 둔 창에서 주소를 눌러도 받는다
export function useInvite() {
  const [invite, setInvite] = useState(first)
  useEffect(() => {
    const f = () => { const v = take(); if (v) setInvite(v) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return [invite, () => setInvite(null)]
}
