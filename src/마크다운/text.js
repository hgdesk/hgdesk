// md 파일의 글. 화면에서는 줄바꿈을 \n 하나로 다루고, 저장할 때 고치지 않은 줄은 원래 줄바꿈 그대로 돌려놓는다
import { findBiz, findDate } from '../읽기/facts.js'

const BOM = [0xEF, 0xBB, 0xBF]
const hasBom = (b) => BOM.every((x, i) => b[i] === x)

// { text, utf8 } utf8 = 고쳐 저장할 수 있는 글자 형식. 옛 한글 형식 등은 보기만 한다
export function decode(bytes) {
  const wide = bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : ''
  for (const code of wide ? [wide] : ['utf-8', 'euc-kr']) {
    try {
      const raw = new TextDecoder(code, { fatal: true }).decode(bytes)
      if (raw.includes('\0')) break // 글이 아닌 파일
      return { text: raw.replace(/\r\n?/g, '\n'), utf8: code === 'utf-8' }
    } catch { /* 다음 형식으로 */ }
  }
  throw new Error('UNSUPPORTED')
}

// 고친 글을 파일 내용으로. before = 연 파일. 앞뒤로 같은 줄은 원래 줄바꿈을 쓰고, 바뀐 줄은 그 파일에 많은 것을 쓴다
export function encode(before, text) {
  const raw = new TextDecoder().decode(before) // 맨 앞 표시(BOM)는 빠진다
  const old = raw.split(/\r\n|\r|\n/)
  const ends = raw.match(/\r\n|\r|\n/g) || []
  const most = ends.filter((e) => e === '\r\n').length * 2 > ends.length ? '\r\n' : '\n'
  const now = text.split('\n')
  let s = 0
  while (s < old.length && s < now.length && old[s] === now[s]) s++
  let e = 0
  while (e < old.length - s && e < now.length - s && old.at(-1 - e) === now.at(-1 - e)) e++
  const gap = old.length - now.length
  const out = now.map((l, i) => (i === now.length - 1 ? l : l + ((i < s ? ends[i] : i >= now.length - e ? ends[i + gap] : '') || most))).join('')
  const body = new TextEncoder().encode(out)
  return hasBom(before) ? new Uint8Array([...BOM, ...body]) : body
}

const plain = (l) => l.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').trim()

// 대표 제목: 첫 「# 제목」. 코드 안의 # 과 맨 앞 설정 칸(---)은 건너뛴다
export function titleOf(text) {
  let fence = ''
  for (const l of text.replace(/^---\n[\s\S]*?\n---(\n|$)/, '').split('\n')) {
    const f = l.match(/^ {0,3}(```|~~~)/)?.[1]
    if (f && (!fence || f === fence)) fence = fence ? '' : f
    else if (!fence && /^ {0,3}#{1,6}\s/.test(l)) return plain(l.replace(/^ {0,3}#+\s+|\s+#+\s*$/g, ''))
  }
  return ''
}

// 글이 있는 줄들. 목록의 찾은 줄과 이력에서 견줄 때 쓴다
export const linesOf = (bytes) => decode(bytes).text.split('\n').map((l) => plain(l.replace(/^[\s>]*(#+\s|[-*+]\s)?/, ''))).filter((l) => /[^\s|:-]/.test(l))

// 목록에 쓸 모양(읽기/summarize.js 와 같은 꼴)
export function readMd(bytes) {
  const lines = linesOf(bytes)
  return {
    pages: 1,
    items: [{ n: 1, of: 1, pg: 1, at: null, lab: [], k: '', ht: '', lt: '', sub: '', title: titleOf(decode(bytes).text), date: findDate(lines, true), biz: findBiz(lines), won: 0, text: lines.join('\n') }],
  }
}
