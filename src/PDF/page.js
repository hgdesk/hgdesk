// PDF 한 쪽에서 뽑은 글 조각을 줄로 모으고, 첫 쪽에서 대표 제목을 찾는다
import { join } from '../읽기/recog.js'

// items = pdf.js 의 글 조각들 → [{ t: 글, h: 글자 크기 }]
export function linesOf(items) {
  const out = []
  let t = ''
  let h = 0
  const end = () => {
    const s = t.normalize('NFC').replace(/\s+/g, ' ').trim()
    if (s) out.push({ t: s, h: Math.round(h * 10) / 10 })
    t = ''
    h = 0
  }
  for (const x of items) {
    if (x.str === undefined) continue
    t += x.str
    if (x.str.trim()) h = Math.max(h, x.height)
    if (x.hasEOL) end()
  }
  end()
  return out
}

// 가장 큰 글. 본문보다 뚜렷이 크지 않거나 너무 길면 제목으로 보지 않는다
export function titleOf(lines) {
  const word = lines.filter((l) => /[가-힣A-Za-z]{2}|[가-힣] [가-힣]/.test(l.t))
  if (!word.length) return ''
  const top = Math.max(...word.map((l) => l.h))
  const sorted = lines.flatMap((l) => Array(l.t.length).fill(l.h)).sort((a, b) => a - b)
  if (top < sorted[sorted.length >> 1] * 1.15 && top < sorted[sorted.length >> 2] * 1.3) return '' // 뒤의 것은 표지처럼 큰 글이 더 많은 쪽
  const i = lines.findIndex((l) => l.h === top && word.includes(l))
  const next = lines[i + 1]?.h === top ? ' ' + lines[i + 1].t : '' // 두 줄에 걸친 제목
  const t = join(lines[i].t + next)
  return t.length <= 60 ? t : ''
}

// 쪽 목록 「1-3, 5」 → [1, 2, 3, 5]. 비면 모두, 잘못 쓰면 null. 자판이 전각이면 들어오는 「１－３，５」도 같은 것으로 본다
export function pagesOf(text, n) {
  if (!text.trim()) return Array.from({ length: n }, (_, i) => i + 1)
  const out = new Set()
  for (const p of text.normalize('NFKC').replace(/\s*([-~])\s*/g, '$1').split(/[,\s]+/).filter(Boolean)) {
    const m = p.match(/^(\d+)(?:[-~](\d+))?$/)
    const [a, b] = m ? [+m[1], +(m[2] || m[1])] : [0, 0]
    if (a < 1 || b > n || a > b) return null
    for (let i = a; i <= b; i++) out.add(i)
  }
  return [...out].sort((a, b) => a - b)
}
