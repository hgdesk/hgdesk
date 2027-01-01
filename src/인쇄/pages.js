// 인쇄할 쪽 그림을 만든다(일꾼 안에서 돈다). 모아 둔 파일이면 그 한 건이 든 쪽만
import { extract } from '../읽기/extract.js'
import { split } from '../읽기/recog.js'
import { begin } from '../새로쓰기/make.js'

export function pages(Doc, { buf, n, of }) {
  const d = new Doc(new Uint8Array(buf))
  try {
    let from = 0
    let to = d.pageCount() - 1
    if (of > 1) {
      const { out } = extract(d)
      const st = split(out)
      if (st.length !== of) throw new Error('CHANGED')
      from = out[st[n - 1]].pg
      const next = st[n]
      if (next !== undefined) to = Math.max(from, out[next].pg - (begin(d, out, next).top ? 1 : 0)) // 다음 건이 쪽 가운데서 시작하면 그 쪽까지
    }
    const svgs = []
    for (let i = from; i <= to; i++) svgs.push(d.renderPageSvgWithProfile(i, 'print')) // 문단 부호 같은 화면 표시는 빠진다
    return { svgs }
  } finally {
    d.free()
  }
}
