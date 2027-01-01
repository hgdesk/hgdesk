// 엑셀 보기. 처음 엑셀을 누를 때 프로그램을 받고, 그 뒤로는 띄워 둔다
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { load, reason, start, take } from '../엑셀/grid.js'
import { dropped } from '../엑셀/old.js'

// doc = 고른 엑셀(다른 문서를 보고 있으면 null). tick = 목록을 누른 횟수
export default function ExcelView({ doc, tick, ref }) {
  const key = doc ? doc.file.key + '@' + doc.file.mtime : ''
  const box = useRef(null)
  const app = useRef(null) // 켜진 프로그램을 기다리는 약속
  const want = useRef('')
  const now = useRef('') // 지금 들어 있는 파일
  const notes = useRef([]) // 그 파일에서 그대로 읽지 못한 것
  const line = useRef(Promise.resolve())
  const [state, setState] = useState('')

  const run = (fn) => {
    const job = line.current.then(async () => {
      if (!now.current || now.current !== want.current) throw new Error('NOTOPEN')
      return fn(await app.current)
    })
    line.current = job.catch(() => {})
    return job
  }
  useImperativeHandle(ref, () => ({
    print: () => run((grid) => grid.run('ui.printSubmit')),
    // 보고 있는 파일을 .xlsx 로. lost = 그러면서 빠지는 것
    xlsx: () => run(async (grid) => ({ bytes: (await take(grid, 'xlsx')).bytes, lost: dropped(notes.current) })),
  }))

  useEffect(() => {
    want.current = key
    if (!key) return
    setState('open')
    // 빨리 바꿔 누르면 마지막에 고른 것만 연다
    line.current = line.current.then(async () => {
      if (want.current !== key) return
      try {
        if (now.current !== key) {
          app.current ||= start(box.current, { title: '엑셀 보기', query: '&readonly=1' }).catch((e) => { app.current = null; throw e })
          const [grid, file] = await Promise.all([app.current, doc.file.h.getFile().catch(() => { throw new Error('GONE') })])
          if (want.current !== key) return
          now.current = ''
          notes.current = (await load(grid, doc.name, file))?.warnings
          now.current = key
        }
        if (want.current === key) setState('')
      } catch (e) {
        if (want.current === key) setState(reason(e))
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])

  return (
    <div className={doc ? 'sheet-view' : 'sheet-view off'} inert={!doc || !!state}>
      <div className="sheet" ref={box} />
      {state && <div className="cover" role="status">{state === 'open' ? '여는 중' : state}</div>}
    </div>
  )
}
