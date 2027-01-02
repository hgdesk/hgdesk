// 휴대폰에서 고른 파일이 함께 쓸 수 있는 문서인지 살핀다 → { name, ext, bytes, loss: 저장하면 모양이 달라질 수 있는 한글 }. 아니면 say 가 붙은 오류
import { bare } from '../공통/kind.js'
import { MAX } from '../공유/shares.js'
import { desk } from '../새로쓰기/desk.js'
import { kindOf, sealed } from '../새로쓰기/file.js'

const bad = (say) => Object.assign(new Error('PICK'), { say })
const LOCKED = '암호가 걸린 문서입니다. 암호를 풀고 다시 골라 주세요'

export async function pick(f) {
  const kind = /\.(hwpx?|xlsx|docx)$/i.exec(f.name)?.[1].toLowerCase()
  if (!kind) throw bad('한글(hwp, hwpx), 엑셀(xlsx), 워드(docx) 문서를 골라 주세요')
  if (f.size > MAX) throw bad('10MB보다 작은 문서를 골라 주세요')
  const bytes = await f.arrayBuffer().then((b) => new Uint8Array(b), () => { throw bad('파일을 읽지 못했습니다. 휴대폰에 내려받은 뒤 다시 골라 주세요') })
  const hwp = kind.startsWith('hwp')
  const ext = hwp ? kindOf(bytes) : kind
  const lock = ext === 'hwp' ? sealed(bytes) : !hwp && kindOf(bytes) === 'hwp' ? 'LOCKED' : '' // 암호가 걸린 엑셀과 워드는 압축 파일(PK)이 아니다
  if (lock) throw bad(lock === 'DIST' ? '배포용 문서라 고칠 수 없습니다. 다른 문서를 골라 주세요' : LOCKED)
  const r = await desk({ xlsx: 'checkXlsx', docx: 'checkWord' }[ext] || 'check', { buf: bytes.slice().buffer }).catch(() => null)
  if (!r?.pages) throw bad('문서를 열지 못했습니다. PC에서 열리는지 확인해 주세요')
  const loss = hwp && await desk('trip', { buf: bytes.slice().buffer, ext }, 60000).then((t) => t.loss, () => true)
  return { name: `${bare(f.name)}.${ext}`, ext, bytes, loss }
}
