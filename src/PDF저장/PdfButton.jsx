// 위 줄의 [PDF로 저장]. load() 가 { bytes, n, of, name, draft? } 을 준다. to = 저장할 곳 { fid, dir }
import { useRef, useState } from 'react'
import { toast } from '../공통/ui.jsx'
import { askWrite, bringTo, scan } from '../폴더/store.js'
import { cleanName } from '../새로쓰기/save.js'
import { askFonts, makePdf } from './make.js'

export default function PdfButton({ load, to }) {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const press = async () => {
    if (lock.current) return // 두 번 눌러도 한 번만
    lock.current = true
    setBusy(true)
    let x = null
    let t = 0
    try {
      try {
        await askWrite([to.fid])
      } catch {
        return toast('[PDF로 저장]을 다시 누르고 파일 수정을 허락해 주세요')
      }
      const local = await askFonts()
      const say = () => toast('PDF 만드는 중')
      say()
      t = setInterval(say, 2000) // 쪽이 많으면 오래 걸린다
      x = await load()
      const { file, plain } = await makePdf({ ...x, name: cleanName(x.name) }, local)
      const { name } = await bringTo(file, to)
      clearInterval(t)
      toast(`「${name}」 저장했습니다${plain ? '. 이 PC의 글꼴을 쓰려면 주소창 왼쪽의 사이트 설정에서 글꼴을 허용해 주세요' : ''}`)
      scan()
    } catch (e) {
      clearInterval(t)
      const lost = e.message === 'CHANGED'
      if (lost && !x?.draft) scan()
      toast(lost && x?.draft ? '저장한 뒤 목록에서 골라 [PDF로 저장]을 눌러 주세요' : lost ? '파일이 바뀌어 목록을 새로 읽었습니다. 다시 골라 주세요'
        : e.message === 'AGAIN' ? '[PDF로 저장]을 다시 눌러 주세요'
          : e.message === 'NOTOPEN' ? '목록에서 이 문서를 다시 누른 뒤 PDF로 저장해 주세요'
            : e.name === 'QuotaExceededError' ? '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
              : e.name === 'NotFoundError' ? '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요'
                : 'PDF로 저장하지 못했습니다. 다시 눌러 주세요')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return <button onClick={press} disabled={busy}>PDF로 저장</button>
}
