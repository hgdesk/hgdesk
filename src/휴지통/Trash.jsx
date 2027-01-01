// 휴지통 창: 지운 파일을 되살리거나 비운다
import { useState } from 'react'
import Dialog, { sure } from '../공통/Dialog.jsx'
import { toast } from '../공통/ui.jsx'
import { stamp } from '../목록/docs.js'
import { emptyTrash, restoreFile } from '../폴더/store.js'

const day = (at) => (stamp(at)[0] === stamp(Date.now())[0] ? '오늘' : stamp(at)[0])

export default function Trash({ folders, items, onClose }) {
  const [busy, setBusy] = useState(false)
  const work = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }
  const back = (x) => work(async () => {
    try {
      const name = await restoreFile(x)
      toast(name === x.name ? `「${name}」 되살렸습니다` : `같은 이름이 있어 「${name}」로 되살렸습니다`)
    } catch (e) {
      toast(e.message === 'NOTOPEN' ? '[되살리기]를 다시 누르고 파일 수정을 허락해 주세요'
        : e.name === 'NotFoundError' ? '휴지통에 없는 파일입니다. 탐색기에서 옮기거나 지웠는지 확인해 주세요'
          : e.name === 'QuotaExceededError' ? '저장할 자리가 모자랍니다. 디스크를 비우고 다시 눌러 주세요'
            : '되살리지 못했습니다. 그 파일을 연 프로그램을 닫고 다시 눌러 주세요')
    }
  })
  const empty = () => work(async () => {
    if (!await sure({ title: '휴지통을 비울까요?', text: `파일 ${items.length}개가 완전히 지워지고 되살릴 수 없습니다`, yes: '비우기', danger: true })) return
    const left = await emptyTrash(items)
    toast(left ? `${left}개는 지우지 못했습니다. 그 파일을 연 프로그램을 닫고 다시 눌러 주세요` : '휴지통을 비웠습니다')
  })
  return (
    <Dialog mid title="휴지통" onClose={onClose} busy={busy}
      foot={<>{items.length > 0 && <button type="button" className="wipe" onClick={empty} disabled={busy}>휴지통 비우기</button>}<button type="button" data-first="" onClick={onClose} disabled={busy}>닫기</button></>}>
      {items.length ? (
        <ul className="bin-list">
          {items.map((x) => (
            <li key={[x.fid, x.day, ...x.path, x.name].join('/')}>
              <span className="w"><b>{x.name}</b><span>{[folders.find((f) => f.id === x.fid)?.name, ...x.path].join(' / ')}</span></span>
              <time className="num">{day(x.at)}</time>
              <button type="button" onClick={() => back(x)} disabled={busy} aria-label={x.name + ' 되살리기'}>되살리기</button>
            </li>
          ))}
        </ul>
      ) : <p>비어 있음</p>}
    </Dialog>
  )
}
