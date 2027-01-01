// [새 폴더]: 고른 폴더 안에 새 폴더를 만든다
import { useState } from 'react'
import Dialog, { Tip } from '../공통/Dialog.jsx'
import { Icon, toast } from '../공통/ui.jsx'
import { badName, makeFolder } from './store.js'

// at = 고른 폴더(비면 모든 폴더), onMade(key, 이름)
export default function NewFolder({ folders, at, onMade }) {
  const [show, setShow] = useState(false)
  const [name, setName] = useState('')
  const [tried, setTried] = useState(false)
  const [have, setHave] = useState('') // 이미 있는 이름
  const [busy, setBusy] = useState(false)
  const [root, setRoot] = useState('') // 고른 폴더가 없을 때 만들 곳
  const [fid, ...dir] = (at || (folders.some((f) => f.id === root) ? root : folders[0]?.id || '')).split('/')
  const clean = name.trim()
  const tip = tried ? badName(clean) || (have === [fid, ...dir, clean].join('/') ? '이미 있으니 다른 이름을 입력해 주세요' : '') : ''

  const start = () => { setName(''); setTried(false); setHave(''); setShow(true) }
  const make = async () => {
    setTried(true)
    if (busy || badName(clean)) return
    const key = [fid, ...dir, clean].join('/')
    setBusy(true)
    try {
      await makeFolder(fid, dir, clean)
      setShow(false)
      onMade(key, clean)
      toast(`「${clean}」 폴더를 만들었습니다`)
    } catch (e) {
      if (e.message === 'HAVE') return setHave(key)
      toast(e.message === 'NOTOPEN' ? '[만들기]를 다시 누르고 파일 수정을 허락해 주세요'
        : e.name === 'NotFoundError' ? '폴더를 찾지 못했습니다. 다른 폴더를 고르고 다시 눌러 주세요'
          : '폴더를 만들지 못했습니다. 쓸 수 있는 폴더인지 확인해 주세요')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button onClick={start}><Icon name="newFolder" />새 폴더</button>
      {show && (
        <Dialog title="새 폴더" onClose={() => setShow(false)} busy={busy} onSubmit={make}
          foot={<><button type="button" onClick={() => setShow(false)} disabled={busy}>취소</button><button className="primary" disabled={busy}>만들기</button></>}>
          <label>폴더 이름<span className="f"><Tip text={tip}><input data-first="" value={name} onChange={(e) => setName(e.target.value)} /></Tip></span></label>
          {!at && folders.length > 1
            ? <label>만들 곳<select value={fid} onChange={(e) => setRoot(e.target.value)}>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
            : <p>{[folders.find((f) => f.id === fid)?.name, ...dir].join(' / ')}</p>}
        </Dialog>
      )}
    </>
  )
}
