// 함께 쓰는 엑셀
import { firstOf } from '../공유/keep.js'
import LiveEngine from '../공유/LiveEngine.jsx'
import { reason, start } from '../엑셀/grid.js'
import { excelLive } from '../엑셀/live.js'
import { PHONE } from '../휴대폰/phone.js'

const kit = {
  boot: async (box, no, hear, onKey) => {
    const first = await firstOf(no)
    const grid = await start(box, { title: '함께 쓰는 엑셀', hear, onKey })
    if (PHONE) await grid.run('view.collapseRibbon').catch(() => {}) // 메뉴가 화면 절반을 덮지 않게 접어 둔다
    return { ed: excelLive(grid, first), focus: () => grid.focus(), print: () => grid.run('ui.printSubmit') }
  },
  stuck: '엑셀 화면이 멈췄습니다. 쓰던 내용은 남아 있으니 새로고침해 주세요',
  reason,
}

export default (q) => <LiveEngine kit={kit} {...q} />
