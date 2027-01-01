// 일꾼 안에서 도는 엑셀 일
import { sheetsOf } from '../읽기/excel.js'
import { lost } from './loss.js'
import { settle } from './settle.js'

// 견주지 못하는 파일(너무 큼 등)도 새 파일로는 저장할 수 있게 한다
const less = (o, a) => {
  try { return lost(o, a).map(({ sheet, what, n }) => ({ sheet, what, n })) } catch { return [{ sheet: '', what: '확인하지 못한 내용', n: 1 }] }
}

// 고친 것을 어떻게 저장할지 정한다. 통째로 저장해야 하면 그때 함께 달라지는 것도 알려 준다
export function settleOp(_, { o, a, b }) {
  const r = settle(o, a, b)
  if (r.kind === 'none') return { kind: r.kind }
  return { kind: r.kind, bytes: r.bytes, lost: r.kind === 'whole' ? [...less(o, a), ...(r.cut ? [{ sheet: '', what: '시트에 연결된 매크로', n: r.cut }] : [])] : [] }
}

// 저장하기 전에 열리는 파일인지 본다
export const checkXlsx = (_, { buf }) => ({ pages: sheetsOf(new Uint8Array(buf)).length })

// 이력에서 견줄 줄들
export const linesXlsx = (_, { buf }) => ({ lines: sheetsOf(new Uint8Array(buf)).flatMap((s) => s.rows.map((r) => r.map((c) => c.t.replace(/\s+/g, ' ')).join(' '))) })
