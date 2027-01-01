// 워드 편집기(word/live.js)를 공유(공유/live.js)에 잇는 이음쇠
import { desk } from '../새로쓰기/desk.js'
import { equal } from '../새로쓰기/file.js'

const spots = new Map() // 문서를 새로 열 때 이을 커서와 보던 자리: 초대 번호 → 자리

// first = 공유를 시작할 때의 내 파일(초대받은 사람은 없음). 폴더에 저장할 때 고친 문단·칸만 여기에 넣는다. who = 메모에 남길 내 이름
// 돌려주는 것의 hear(m) = 편집기가 보낸 알림을 넣어 주는 곳
export function wordLive(ask, { no, first, who }) {
  let said = () => {}
  let again = null // first 를 편집기가 그대로 다시 저장한 것
  const copy = (bytes) => bytes.slice().buffer
  const open = (name, bytes) => ask('open', { name, bytes: copy(bytes), edit: true, local: true, live: true, who })
  const settle = async (b) => {
    if (!first) return { bytes: b }
    const q = { o: first, a: again, b }
    let r = await desk('settleWord', q, 120000)
    // 편집기로 다시 열리지 않으면 편집기가 만든 것을 따로 저장하게 한다
    if (r.kind === 'part' && !await ask('check', { bytes: copy(r.bytes) }).then(() => true, () => false)) r = await desk('settleWord', { ...q, all: true }, 120000)
    return { bytes: r.kind === 'none' ? first : r.bytes, lost: r.kind === 'whole' ? r.lost : [] }
  }
  return {
    lots: 5000, // 새 바탕으로 옮길 때마다 문서를 새로 연다. 그래서 드물게 옮긴다
    hear: (m) => {
      if (m.k === 'dead') spots.set(no, m.spot)
      said(m)
    },
    ask: async (method, params = {}) => {
      if (method === 'open') params = { ...params, spot: spots.get(no) }
      const { r } = await ask('live', { method, params })
      if (method === 'open') {
        spots.delete(no)
        if (document.activeElement?.tagName === 'IFRAME') ask('focus').catch(() => {}) // 쓰던 중에 새 바탕으로 옮겼다. 이어서 칠 수 있게
      }
      if (method === 'stop') spots.set(no, r.spot)
      return r
    },
    on: (f) => { said = f; return () => { said = () => {} } },
    load: async (bytes, name) => {
      if (first && !again) {
        await open(name, first)
        again = (await ask('docx')).bytes
        if (equal(first, bytes)) return
      }
      await open(name, bytes)
    },
    scroll: () => {}, // 보던 자리는 stop 과 open 이 잇는다
    base: async () => (await ask('live', { method: 'base' })).r,
    out: async () => settle((await ask('docx')).bytes),
    file: async (bytes) => settle((await ask('made', { bytes: copy(bytes) })).bytes),
  }
}
