// 위 줄의 [이미지로 저장]과 고르는 창
import { useEffect, useRef, useState } from 'react'
import { bare } from '../공통/kind.js'
import Dialog, { Tip } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { allowWrite } from '../폴더/store.js'
import { pagesOf } from './page.js'

// doc = 보고 있는 PDF, root = 연결한 폴더, where = 저장할 곳(보여 줄 말)
export default function Images({ doc, root, where }) {
  const [ask, setAsk] = useState(false)
  const [ext, setExt] = useState('png')
  const [text, setText] = useState('')
  const [step, setStep] = useState('')
  const lock = useRef(false)
  const [tip, setTip] = useState('')
  const input = useRef(null)
  const total = doc.file.pages

  // 만드는 사이에 창을 닫으려 하면 묻는다
  useEffect(() => {
    if (!step) return undefined
    const f = (e) => e.preventDefault()
    window.addEventListener('beforeunload', f)
    return () => window.removeEventListener('beforeunload', f)
  }, [step])

  const go = async () => {
    if (lock.current) return // 두 번 눌러도 한 번만
    const pages = pagesOf(text, total)
    if (!pages) {
      input.current.focus()
      return setTip(`1부터 ${total}까지 「1-3, 5」처럼 입력해 주세요`)
    }
    lock.current = true
    setStep('준비 중')
    try {
      if (!await allowWrite(root)) return toast('[저장]을 다시 누르고 파일 수정을 허락해 주세요')
      const { toImages, saveImages } = await import('./image.js')
      const bytes = new Uint8Array(await (await doc.file.h.getFile()).arrayBuffer())
      const r = await toImages(bytes, pages, ext, (n) => setStep(`${n} / ${pages.length}쪽`))
      const name = await saveImages({ root, path: doc.file.dir, base: bare(doc.name), ext, ...r })
      toast(pages.length > 1 ? `「${name}」 폴더에 ${pages.length}장 저장했습니다` : `「${name}」 저장했습니다`)
      setAsk(false)
    } catch (x) {
      toast(x.message === 'PDFLOCK' ? '복사가 막힌 PDF라 이미지로 저장할 수 없습니다'
        : x.name === 'QuotaExceededError' ? '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
          : x.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
            : '이미지로 저장하지 못했습니다. 다시 눌러 주세요')
    } finally {
      lock.current = false
      setStep('')
    }
  }
  return (
    <>
      <button onClick={() => setAsk(true)}>이미지로 저장</button>
      {ask && (
        <Dialog title="이미지로 저장" onClose={() => { setTip(''); setAsk(false) }} busy={!!step} onSubmit={go}
          foot={<><button type="button" onClick={() => { setTip(''); setAsk(false) }} disabled={!!step}>취소</button><button className="primary" disabled={!!step}>{step || '저장'}</button></>}>
          <div className="way" role="radiogroup" aria-label="형식">
            {['png', 'jpg'].map((x) => <label key={x}><input type="radio" name="ext" checked={ext === x} onChange={() => setExt(x)} />{x.toUpperCase()}</label>)}
          </div>
          {total > 1 && <label>쪽<span className="f"><Tip text={tip}><input ref={input} value={text} placeholder={`모두 (1-${total})`} onChange={(e) => { setTip(''); setText(e.target.value) }} /></Tip></span></label>}
          <p className="at">{where}</p>
        </Dialog>
      )}
    </>
  )
}
