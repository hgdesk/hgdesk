// 워드 보기. 처음 워드를 누를 때 프로그램을 받고, 그 뒤로는 띄워 둔다
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { askFonts } from '../PDF저장/make.js'
import { pressPrint } from '../인쇄/PrintButton.jsx'
import { reason, start } from '../워드/word.js'

// doc = 고른 워드(다른 문서를 보고 있으면 null). tick = 목록을 누른 횟수
export default function WordView({ doc, tick, ref }) {
  const key = doc ? doc.file.key + '@' + doc.file.mtime : ''
  const box = useRef(null)
  const app = useRef(null) // 켜진 프로그램을 기다리는 약속
  const want = useRef('')
  const now = useRef('') // 지금 들어 있는 파일
  const line = useRef(Promise.resolve())
  const [state, setState] = useState('')

  const get = (what) => {
    const job = line.current.then(async () => {
      if (!now.current || now.current !== want.current) throw new Error('NOTOPEN')
      return (await (await app.current)(what)).bytes
    })
    line.current = job.catch(() => {})
    return job
  }
  useImperativeHandle(ref, () => ({
    pdf: () => get('pdf'),
    docx: () => get('file'), // 옛 워드(.doc)를 바꾼 것
  }))

  useEffect(() => {
    want.current = key
    if (!key) return
    setState('open')
    const fonts = askFonts().catch(() => []) // 크롬이 처음 한 번 묻는다. 막으면 편집기에 든 글꼴로 보인다
    // 빨리 바꿔 누르면 마지막에 고른 것만 연다
    line.current = line.current.then(async () => {
      if (want.current !== key) return
      try {
        if (now.current !== key) {
          app.current ||= start(box.current, '워드 보기', { print: pressPrint }).catch((e) => { app.current = null; throw e })
          const [ask, file] = await Promise.all([app.current, doc.file.h.getFile().catch(() => { throw new Error('GONE') }), fonts])
          if (want.current !== key) return
          now.current = ''
          await ask('open', { name: doc.name, bytes: await file.arrayBuffer(), local: true })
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
