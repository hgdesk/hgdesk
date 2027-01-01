// 워드 고치기. 고친 문단·칸만 원본에 넣어 저장한다(워드/settle.js)
import { pressPrint } from '../인쇄/PrintButton.jsx'
import { printPdf } from '../인쇄/print.js'
import { askFonts } from '../PDF저장/make.js'
import { desk } from '../새로쓰기/desk.js'
import Engine from '../새로쓰기/Engine.jsx'
import { writing } from '../공통/field.js'
import { NAME } from '../공유/useShare.js'
import { reason, start } from '../워드/word.js'

let rev = 0

const kit = {
  boot: (box, hear, save) => start(box, '워드 고치기', { print: pressPrint, save, edit: () => hear({ rev: ++rev }) }),
  open: async (ask, name, bytes) => {
    await askFonts().catch(() => []) // 크롬이 처음 한 번 묻는다. 막으면 편집기에 든 글꼴로 보인다
    await ask('open', { name, bytes: bytes.slice().buffer, edit: true, local: true, who: localStorage.getItem(NAME) || '' })
  },
  take: (ask) => ask('docx'),
  // 저장하기 전에는 편집기로 다시 열리는지까지 본다. 안 열리면 편집기가 만든 것을 새 파일로만 저장하게 한다
  settle: async (ask, q, full) => {
    const r = await desk('settleWord', q, 120000)
    if (!full || r.kind !== 'part' || await ask('check', { bytes: r.bytes.slice().buffer }).then(() => true, () => false)) return r
    return desk('settleWord', { ...q, all: true }, 120000)
  },
  print: async (ask, ready) => printPdf((await ask('pdf')).bytes, ready),
  focus: (ask) => { if (!writing()) ask('focus').catch(() => {}) },
  reason,
}

export default (q) => <Engine kit={kit} {...q} />
