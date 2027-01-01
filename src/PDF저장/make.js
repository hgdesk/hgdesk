// 한글 문서 → PDF. 인쇄와 같은 쪽 그림에서 만든다
import { desk } from '../새로쓰기/desk.js'

const LIMIT = 120000 // 쪽이 많은 문서

// 이 PC 의 글꼴을 봐도 되는지 크롬이 처음 한 번 묻는다. 단추를 누른 바로 그때 불러야 한다.
// 안 된다고 했으면 빈 목록(앱에 든 글꼴로 만든다)
export async function askFonts() {
  try {
    return await window.queryLocalFonts()
  } catch (e) {
    if (e.name === 'SecurityError') throw new Error('AGAIN') // 누른 지 오래돼 묻지 못함
    return []
  }
}

// { bytes, n, of, name } → { file, plain: 앱에 든 글꼴로 만들었으면 참 }
export async function makePdf({ bytes, n = 1, of = 1, name }, local) {
  const [{ toPdf }, { load }, { shoot }, { svgs }] = await Promise.all([import('./draw.js'), import('./fonts.js'), import('./shoot.js'), desk('print', { buf: bytes.slice().buffer, n, of }, LIMIT)])
  const r = await toPdf(svgs, { fonts: await load(local), shoot, title: name })
  return { file: new File([r.bytes], name + '.pdf', { type: 'application/pdf' }), plain: !local.length }
}
