// 한글 편집기를 공유(공유/live.js)에 잇는 이음쇠
import { PHONE } from '../휴대폰/phone.js'

export const hwpLive = (ed, ext) => {
  const hwpx = ext === 'hwpx'
  const ask = (method, params = {}) => ed._request('live.' + method, params)
  return {
    ask,
    on: (f) => ed._transport.on('hgLive', f),
    load: async (bytes, name) => {
      await ed._request('marks.clear').catch(() => {})
      await ed.loadFile(bytes, name, { skipUnsavedGuard: true })
      await ed._request('chrome.set', { visibility: { menu: !PHONE, toolbar: !PHONE, statusbar: true } }).catch(() => {})
      if (PHONE) await ed._request('automation.execute', { id: 'view:zoom-fit-width' }).catch(() => {}) // 좁은 창에서 스스로 맞춘 배율은 쪽이 조금 넘쳐 옆으로 밀린다
    },
    // 보던 자리. how = save 적어 둔다, restore 그리로 돌아간다
    scroll: (how) => ed._request('scroll.' + how).catch(() => {}),
    base: () => ask('base', { hwpx }),
    out: async () => ({ bytes: await (hwpx ? ed.exportHwpx() : ed.exportHwp()) }),
    file: (bytes) => ({ bytes }),
  }
}
