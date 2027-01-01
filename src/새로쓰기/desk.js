// 새 문서를 만들고 살펴보는 일꾼 하나. 읽기 일꾼들과 따로 두어 기다리지 않게 한다
import { ask, hire } from '../읽기/pool.js'

let w = null
let line = Promise.resolve()
export function desk(op, q, ms = 30000) {
  const job = line.then(async () => {
    w ??= await hire()
    const r = await ask(w, { op, ...q }, ms)
    if (r.err) {
      // 엔진이 멈췄을 수 있으니 우리가 낸 오류가 아니면 새로 켠다
      if (!/^(CHANGED|CUT|DIST|PDFLOCK|PDFBAD|PDFFONT|PDFCHAR.*)$/.test(r.err)) {
        w.terminate()
        w = null
      }
      throw new Error(r.err)
    }
    return r
  })
  line = job.catch(() => {})
  return job
}
