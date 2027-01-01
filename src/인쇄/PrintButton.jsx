// 위 줄의 [인쇄]. load() 가 { bytes, n, of, name, draft? } 을 준다. 엑셀과 md 는 인쇄 창을 스스로 띄우는 run(ready) 만 준다
import { useEffect, useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'
import { scan } from '../폴더/store.js'
import { printPages } from './print.js'

let now = null // 지금 보이는 [인쇄]
export const pressPrint = () => now?.() // 한글 편집기 안에서 누른 Ctrl+P

export default function PrintButton({ load, run }) {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const press = async () => {
    if (lock.current) return // 두 번 눌러도 한 번만
    lock.current = true
    setBusy(true)
    let x = null
    const say = () => toast('인쇄 준비 중')
    say()
    const t = setInterval(say, 2000) // 쪽이 많으면 오래 걸린다
    try {
      const ready = () => { clearInterval(t); toast('') }
      if (run) {
        await run(ready)
        return ready()
      }
      x = await load()
      await printPages(x, ready)
    } catch (e) {
      clearInterval(t)
      const lost = e.message === 'CHANGED'
      if (lost && !x?.draft) scan()
      toast(lost && x?.draft ? '저장한 뒤 목록에서 골라 인쇄해 주세요' : lost ? '파일이 바뀌어 목록을 새로 읽었습니다. 다시 골라 주세요'
        : e.message === 'NOTOPEN' ? '목록에서 이 문서를 다시 누른 뒤 인쇄해 주세요'
          : e.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
            : '인쇄하지 못했습니다. 다시 눌러 주세요')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    now = press
    return () => { now = null }
  })
  useEffect(() => {
    const keys = (e) => { // 그냥 두면 브라우저가 문서가 아니라 앱 화면을 인쇄한다
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyP') return
      e.preventDefault()
      if (!e.repeat && !document.querySelector('dialog[open]')) pressPrint()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])

  return <button onClick={press} disabled={busy}>인쇄</button>
}
