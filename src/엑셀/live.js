// 엑셀 프로그램(GridCraft)을 공유(공유/live.js)에 잇는 이음쇠
import { desk } from '../새로쓰기/desk.js'
import { equal } from '../새로쓰기/file.js'
import { load, take } from './grid.js'

// first = 공유를 시작할 때의 내 파일(초대받은 사람은 없음). 폴더에 저장할 때 고친 것만 여기에 넣어, 엑셀에서 꾸민 것이 그대로 남게 한다
// 돌려주는 것의 hear(m) = 프로그램이 보낸 알림을 넣어 주는 곳
export function excelLive(grid, first) {
  let said = () => {}
  let again = null // first 를 그대로 다시 저장한 것
  const file = async (bytes) => {
    if (!first) return { bytes }
    const r = await desk('settle', { o: first, a: again, b: bytes }, 120000)
    return { bytes: r.kind === 'none' ? first : r.bytes, lost: r.kind === 'whole' ? r.lost : [] }
  }
  return {
    hear: (m) => { if (m.type === 'gridcraft:live') said(m.say) },
    ask: async (method, params = {}) => grid.live(method, params),
    on: (f) => { said = f; return () => { said = () => {} } },
    load: async (bytes, name) => {
      if (first && !again) {
        await load(grid, name, new Blob([first]), true)
        again = (await take(grid, 'xlsx', true)).bytes
        if (equal(first, bytes)) return
      }
      await load(grid, name, new Blob([bytes]), true) // 함께 쓰는 중에 바탕을 갈 때 알림 창이 자판을 막지 않게
    },
    scroll: () => {}, // 보던 자리는 프로그램이 스스로 되살린다
    base: async () => grid.live('base'),
    out: async () => file((await take(grid, 'xlsx', true)).bytes),
    file,
  }
}
