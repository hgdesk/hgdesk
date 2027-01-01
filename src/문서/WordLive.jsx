// 함께 쓰는 워드
import { writing } from '../공통/field.js'
import { firstOf } from '../공유/keep.js'
import LiveEngine from '../공유/LiveEngine.jsx'
import { find } from '../공유/shares.js'
import { pressPrint } from '../인쇄/PrintButton.jsx'
import { printPdf } from '../인쇄/print.js'
import { askFonts } from '../PDF저장/make.js'
import { wordLive } from '../워드/live.js'
import { reason, start } from '../워드/word.js'

const kit = {
  boot: async (box, no, hear, _, save) => {
    const first = await firstOf(no)
    const [ask] = await Promise.all([start(box, '함께 쓰는 워드', { live: hear, print: pressPrint, save }), askFonts().catch(() => [])])
    return {
      ed: wordLive(ask, { no, first, who: find(no)?.name || '' }),
      focus: () => { if (!writing()) ask('focus').catch(() => {}) },
      print: async (ready) => printPdf((await ask('pdf')).bytes, ready),
    }
  },
  stuck: '워드 화면이 멈췄습니다. 쓰던 내용은 남아 있으니 새로고침해 주세요',
  reason,
}

export default (q) => <LiveEngine kit={kit} {...q} />
