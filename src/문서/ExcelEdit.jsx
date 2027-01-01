// 엑셀 고치기. 고친 칸만 원본에 넣어 저장한다
import { load, reason, start, take } from '../엑셀/grid.js'
import { desk } from '../새로쓰기/desk.js'
import Engine from '../새로쓰기/Engine.jsx'

const kit = {
  boot: (box, hear, save) => start(box, {
    title: '엑셀 고치기',
    hear: (m) => { if (m.type === 'gridcraft:edited') hear({ rev: m.revision, typing: m.typing }) },
    // 칸에 입력하던 중에도 되게 엑셀 프로그램보다 먼저 받는다
    onKey: (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyS') return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) save()
    },
  }),
  open: (grid, name, bytes) => load(grid, name, new Blob([bytes])),
  take,
  settle: (_, q) => desk('settle', q, 120000),
  print: (grid) => grid.run('ui.printSubmit'),
  focus: (grid) => grid.focus(),
  reason,
}

export default (q) => <Engine kit={kit} {...q} />
