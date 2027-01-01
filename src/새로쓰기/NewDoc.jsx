// [새 문서]: 한글이나 엑셀을 고르면 빈 문서를 연다
import { useState } from 'react'
import Dialog from '../공통/Dialog.jsx'
import { Icon } from '../공통/ui.jsx'

export default function NewDoc({ onNew }) {
  const [show, setShow] = useState(false)
  const go = (ext) => { setShow(false); onNew(ext) }
  return (
    <>
      <button onClick={() => setShow(true)}><Icon name="newPage" />새 문서</button>
      {show && (
        <Dialog title="새 문서" onClose={() => setShow(false)} foot={<button type="button" onClick={() => setShow(false)}>취소</button>}>
          <div className="kinds">
            <button type="button" data-first="" onClick={() => go('hwpx')}><Icon name="page" size={40} />한글 문서</button>
            <button type="button" onClick={() => go('xlsx')}><Icon name="sheet" size={40} />엑셀 문서</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
