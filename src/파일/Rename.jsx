// 파일 이름 바꾸기 창. 형식(.hwpx 따위)은 바꾸지 않는다
import { useLayoutEffect, useRef, useState } from 'react'
import Dialog, { Tip } from '../공통/Dialog.jsx'
import { bare } from '../공통/kind.js'
import { badName } from '../폴더/store.js'

// save(새 이름) → 알려 줄 말. 다 됐으면 ''
export default function Rename({ name, save, onClose }) {
  const ext = name.slice(bare(name).length)
  const [text, setText] = useState(bare(name))
  const [tried, setTried] = useState(false)
  const [no, setNo] = useState({}) // 그 이름으로는 안 되는 까닭
  const [busy, setBusy] = useState(false)
  const input = useRef(null)
  useLayoutEffect(() => { input.current.select() }, [])
  const typed = text.trim()
  const clean = (typed.toLowerCase().endsWith(ext.toLowerCase()) ? typed.slice(0, -ext.length) : typed).trim() // 형식까지 쳤으면 뗀다
  const tip = (tried && badName(clean, '파일')) || (no.name === clean ? no.why : '')
  const go = async () => {
    setTried(true)
    if (busy || badName(clean, '파일')) return
    if (clean === bare(name)) return onClose()
    setBusy(true)
    const why = await save(clean)
    if (!why) return onClose()
    setNo({ name: clean, why })
    setBusy(false)
  }
  return (
    <Dialog title="이름 바꾸기" onClose={onClose} busy={busy} onSubmit={go}
      foot={<><button type="button" onClick={onClose} disabled={busy}>취소</button><button className="primary" disabled={busy}>바꾸기</button></>}>
      <label>파일 이름<span className="f"><Tip text={tip}><input data-first="" ref={input} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} /></Tip>{ext}</span></label>
    </Dialog>
  )
}
