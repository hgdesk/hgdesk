// 함께 쓰는 문서를 이 브라우저 보관함에 둔다. 창이 닫히거나 인터넷이 끊겨도 여기서 되살린다
//   번호/base { ver, n, bytes }  바탕 문서. n = 고친 것이 몇 번까지 들어 있나
//   번호/op/차례 { n, t }        그 뒤에 고친 것들
//   first/번호 { bytes }         공유를 시작할 때의 내 파일(엑셀과 워드만). 폴더에 저장할 때 원래 꾸밈을 여기서 가져온다
//   번호/mine { t, last }        서버가 아직 받지 않은 내 글(없으면 빈 글), 내 마지막 일 번호
import * as db from '../공통/db.js'

const op = (no, n) => `${no}/op/${String(n).padStart(9, '0')}`

export async function read(no) {
  const rows = await db.getAll('live', no + '/')
  const base = rows.find((r) => r.id === no + '/base') || null
  const mine = rows.find((r) => r.id === no + '/mine') || {}
  const ops = []
  for (const r of rows) if (base && r.n === base.n + 1 + ops.length && r.id.startsWith(no + '/op/')) ops.push({ n: r.n, t: r.t }) // 이어지는 데까지만
  return { base: base && { ver: base.ver, n: base.n, bytes: base.bytes }, ops, mine: { t: mine.t || '', last: mine.last || 0 } }
}
export const addOps = (no, list) => db.put('live', list.map((x) => ({ id: op(no, x.n), ...x })))
export const setMine = (no, mine) => db.put('live', [{ id: no + '/mine', ...mine }])
// 바탕을 간다. 새 바탕에 든 것까지 지우고, 안 보낸 내 글은 함께 적는다
export const setBase = (no, base, mine) => db.swap('live', [[op(no, 0), op(no, base.n)]], [{ id: no + '/base', ...base }, ...(mine ? [{ id: no + '/mine', ...mine }] : [])])
export const setFirst = (no, bytes) => db.put('live', [{ id: 'first/' + no, bytes }])
export const firstOf = async (no) => (await db.get('live', 'first/' + no))?.bytes
export const clearFirst = (no) => db.remove('live', ['first/' + no])
export const clear = (no) => db.swap('live', [[no + '/']], [])
export const unsent = async (no) => !!(await db.get('live', no + '/mine'))?.t
export const lastN = async (no) => { const { base, ops } = await read(no); return ops.at(-1)?.n ?? base?.n ?? 0 }
