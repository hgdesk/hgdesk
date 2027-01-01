// 칸 서식을 번호가 아니라 모양으로 읽는다. 모양이 같으면 글이 같다
import { kid, kids, slots } from './parts.js'

const PAL = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')
// 한국어 엑셀·한셀이 번호로만 적는 날짜 모양. GridCraft 는 글로 풀어 적는다
const KO = { 28: 'mm-dd', 29: 'mm-dd', 30: 'mm-dd-yy', 31: 'yyyy"년" mm"월" dd"일"', 32: 'h"시" mm"분"', 33: 'h"시" mm"분" ss"초"', 34: 'yyyy-mm-dd', 35: 'yyyy-mm-dd', 51: 'mm-dd', 52: 'yyyy-mm-dd', 53: 'yyyy-mm-dd', 54: 'mm-dd', 55: 'yyyy-mm-dd', 56: 'yyyy-mm-dd', 58: 'mm-dd' }
for (const i of [27, 36, 50, 57]) KO[i] = 'yyyy"年" mm"月" dd"日"'
export const yes = (v) => v === '1' || v === 'true'
const on = (e, n) => { const k = kid(e, n); return k && k.a.val !== '0' && k.a.val !== 'false' ? n : '' }

export function looks(st) {
  const own = kids(kid(st, 'colors', 'indexedColors'), 'rgbColor').map((e) => e.a.rgb.slice(-6).toUpperCase())
  const color = (e) => {
    if (!e || yes(e.a.auto)) return ''
    if (e.a.rgb) return e.a.rgb.slice(-6).toUpperCase()
    const tint = Math.round(+(e.a.tint || 0) * 100) || ''
    if (e.a.theme === '1' && !tint) return '' // 글자색을 정하지 않은 것과 같은 검정
    if (e.a.theme) return `t${e.a.theme}${tint && '/' + tint}`
    if (!e.a.indexed || +e.a.indexed > 63) return ''
    return own[+e.a.indexed] || PAL[+e.a.indexed]
  }
  const font = (e) => [kid(e, 'name')?.a.val, +(kid(e, 'sz')?.a.val || 0), color(kid(e, 'color')), ...['b', 'i', 'strike', 'outline', 'shadow'].map((n) => on(e, n)), kid(e, 'u') ? kid(e, 'u').a.val || 'single' : '', kid(e, 'vertAlign')?.a.val].map((x) => (x === 'none' || x === 'baseline' ? '' : x ?? '')).join(',')
  const fill = (e, dxf) => {
    const p = kid(e, 'patternFill')
    if (!p) return e?.c.length ? 'grad' + JSON.stringify(e.c) : ''
    const t = p.a.patternType || (dxf ? 'solid' : 'none')
    const [f, b] = [color(kid(p, 'fgColor')), color(kid(p, 'bgColor'))]
    return t === 'none' ? '' : t === 'solid' ? 'solid ' + (dxf ? b || f : f) : `${t} ${f} ${b}`
  }
  const border = (e) => (e?.c || []).filter((x) => x.a.style && x.a.style !== 'none').map((x) => `${x.n === 'start' ? 'left' : x.n === 'end' ? 'right' : x.n}:${x.n === 'diagonal' ? (yes(e.a.diagonalUp) ? '/' : '') + (yes(e.a.diagonalDown) ? '\\' : '') : ''}${x.a.style}${color(kid(x, 'color'))}`)
    .filter((x) => !/^diagonal:[a-z]/i.test(x)).join(' ')
  const codes = new Map(slots(kid(st, 'numFmts'), 'numFmt').map((e) => [e.a.numFmtId, e.a.formatCode]))
  const fmt = (id = '0') => codes.get(id) ?? KO[id] ?? '#' + id
  const align = (e) => ['horizontal', 'vertical', 'textRotation', 'wrapText', 'indent', 'shrinkToFit', 'readingOrder', 'justifyLastLine'].map((n) => (e?.a[n] || '').replace(/^(0|false|general|bottom)$/, '').replace('true', '1')).join(',')
  const guard = (e) => (/^(0|false)$/.test(e?.a.locked || '') ? 'free' : '') + (yes(e?.a.hidden) ? 'hide' : '')
  const [F, L, B] = [['fonts', 'font'], ['fills', 'fill'], ['borders', 'border']].map(([a, b]) => slots(kid(st, a), b))
  const seen = []
  const xfs = slots(kid(st, 'cellXfs'), 'xf')
  const parts = (i) => seen[i] ??= (() => { const x = xfs[i] || { a: {}, c: [] }; return { font: font(F[+x.a.fontId || 0]), fill: fill(L[+x.a.fillId || 0]), border: border(B[+x.a.borderId || 0]), fmt: fmt(x.a.numFmtId), align: align(kid(x, 'alignment')), guard: guard(kid(x, 'protection')) } })()
  return {
    xfs, parts, font, color,
    key: (i) => Object.values(parts(+i || 0)).join('|'),
    dxf: (i) => { const x = slots(kid(st, 'dxfs'), 'dxf')[+i]; return x ? [kid(x, 'font')?.c.length ? font(kid(x, 'font')) : '', fill(kid(x, 'fill'), true), border(kid(x, 'border')), kid(x, 'numFmt')?.a.formatCode, align(kid(x, 'alignment'))].map((v) => v || '').join('|') : '' },
  }
}

// 글 하나를 [글꼴, 글]들로. 모두 같은 글꼴이면 글만
export const said = (e, look) => {
  const runs = kids(e, 'r')
  if (!runs.length) return { t: kids(e, 't').map((t) => t.t).join(''), rich: '' }
  const t = runs.map((r) => kids(r, 't').map((x) => x.t).join('')).join('')
  const fonts = runs.map((r) => { const p = kid(r, 'rPr'); return p ? look.font({ ...p, c: p.c.map((x) => (x.n === 'rFont' ? { ...x, n: 'name' } : x)) }) : '' })
  return { t, rich: fonts.some((f) => f) ? runs.map((r, i) => (i && fonts[i] === fonts[i - 1] ? '' : '\u0002' + fonts[i] + '\u0001') + kids(r, 't').map((x) => x.t).join('')).join('') : '' }
}
