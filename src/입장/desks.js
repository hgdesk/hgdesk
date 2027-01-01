// 입장 화면의 하얀 책상 여덟. 책상 윗면이 y = 0, 바닥이 y = DOWN, 위로 UP 까지. 색은 모니터 화면에만 있다(한글 파랑, 엑셀 초록, PDF 빨강, md 회색)
export const UP = 236, DOWN = 84, H = UP + DOWN
const r = (x, y, w, h, q = 0, c = 'w') => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${q}"/>`
const p = (d, c = 'w', a = '') => `<path class="${c}" d="${d}" ${a}/>`
const c = (x, y, q, k = 'w') => `<circle class="${k}" cx="${x}" cy="${y}" r="${q}"/>`
const at = (x, y, s, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot})">${s}</g>`

/* 화면 속 그림: 파일 종류마다 하나 */
const ART = {
  hwp: (w, h) => { const a = h * .58, x = (w - a) / 2, y = h * .12; return r(x, y, a, h * .76, 2, 'p') + p(`M${x + a * .3} ${y + h * .13}h${a * .4}M${x + 8} ${y + h * .27}h${a - 16}M${x + 8} ${y + h * .38}h${a - 16}M${x + 8} ${y + h * .49}h${a - 16}M${x + 8} ${y + h * .6}h${(a - 16) * .6}`, 'hl') },
  xls: (w, h) => { let s = r(w * .12, h * .18, w * .76, h * .15, 1, 'p'); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += r(w * .12 + j * w * .193, h * (.39 + i * .125), w * .181, h * .09, 1, 'p'); return s },
  pdf: (w, h) => { const a = h * .5, y = h * .17, o = (x, q) => r(x, y, a, h * .68, 2, 'p') + p(`M${x + 8} ${y + 12}h${a - 16}M${x + 8} ${y + 21}h${(a - 16) * q}`, 'rl') + r(x + 8, y + 29, a - 16, 14, 1, 'pdf'); return o(w / 2 - a - 5, .6) + o(w / 2 + 5, .8) },
  md: (w, h) => p(`M${w * .13} ${h * .25}h${w * .34}M${w * .13} ${h * .43}h${w * .56}M${w * .13} ${h * .57}h${w * .47}M${w * .13} ${h * .71}h${w * .62}`, 'pl', 'style="stroke-width:4.5"') + p(`M${w * .13} ${h * .25}h${w * .34}`, 'pl', 'style="stroke-width:8"'),
}
const screen = (x, y, w, kind) => { const h = w * 1610 / 2848; return [[x, y, w, h], `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${r(0, 0, w, h, 0, kind)}${ART[kind](w, h)}</svg>`] }

/* 모니터 세 가지: [화면 자리, 그림] */
const mac = (x, w, kind) => { const h = w * .5653, y = -(h + 53), [m, s] = screen(x + 7, y + 7, w - 14, kind), b = x + w / 2; return [m, r(x, y, w, h + 17, 8) + p(`M${b - 15} ${y + h + 16}h30l5 30h-40z`) + r(b - 32, -7, 64, 7, 3) + s] }
const flat = (x, w, kind, up = 30) => { const h = w * .5653, y = -(h + up + 6), [m, s] = screen(x + 5, y + 5, w - 10, kind), b = x + w / 2; return [m, r(x, y, w, h + 5, 4) + r(b - 7, y + h, 14, up + 6) + r(b - 36, -6, 72, 6, 3) + s] }
const lap = (x, w, kind) => { const h = w * .5653, y = -(h + 13), [m, s] = screen(x + 6, y + 6, w - 12, kind); return [m, r(x, y, w, h + 8, 7) + p(`M${x - 16} -7h${w + 32}v1q0 6 -8 6h${-(w + 16)}q-8 0 -8 -6z`) + s] }

/* 책상 */
const round = (w) => p(`M0 ${DOWN}V14Q0 0 14 0H${w - 14}Q${w} 0 ${w} 14V${DOWN}h-11V20Q${w - 11} 11 ${w - 20} 11H20Q11 11 11 20V${DOWN}z`)
const splay = (w) => r(0, 0, w, 11, 5) + p(`M34 9h13L25 ${DOWN}H14zM${w - 34} 9h-13l22 ${DOWN - 9}h11z`)
const drawer = (w, left) => { const x = left ? 6 : w - 78, o = left ? w - 19 : 8; return r(0, 0, w, 11, 4) + r(x, 8, 72, DOWN - 12, 3) + r(o, 8, 11, DOWN - 8) + [0, 1, 2].map((i) => p(`M${x + 27} ${25 + i * 21}h18`, 'gl', 'stroke-width="4"')).join('') + p(`M${x + 6} 36h60M${x + 6} 57h60`, 'gl', 'stroke-width="2"') }
const trestle = (w) => r(0, 0, w, 10, 3) + [44, w - 44].map((x) => p(`M${x - 6} 8L${x - 26} ${DOWN}M${x + 6} 8L${x + 26} ${DOWN}M${x - 18} 56h36`, 'l', 'stroke-width="8"')).join('')
const plain = (w) => r(0, 0, w, 11, 2) + r(10, 8, 11, DOWN - 8) + r(w - 21, 8, 11, DOWN - 8)

/* 책상 위와 벽에 두는 것. 놓는 자리는 바닥 가운데가 (0, 0) */
const arm = p('M0 -6L22 -78L-14 -136', 'l', 'stroke-width="6"') + c(22, -78, 6) + r(-24, -8, 48, 8, 4) + at(-14, -136, r(-8, -16, 16, 16, 4) + p('M-27 26Q-26 -6 0 -6T27 26z') + p('M-9 29A9 9 0 0 0 9 29z'), 32)
const cup = p('M-13 -30H13V-5Q13 0 8 0H-8Q-13 0 -13 -5z') + p('M13 -24h4q7 0 7 8t-7 8h-4', 'l', 'stroke-width="4"')
const straw = p('M-12 -36H12L8 0H-8z') + r(-15, -42, 30, 7, 3) + p('M2 -40L9 -62', 'l', 'stroke-width="4"')
const leaf = (a, l, w = 11) => at(0, -36, p(`M0 0Q${-w} ${-l * .5} 0 ${-l}Q${w} ${-l * .5} 0 0`), a)
const plant = p('M-20 -38H20L15 0H-15z') + leaf(-58, 46) + leaf(-30, 64) + leaf(0, 78) + leaf(30, 62) + leaf(58, 46)
const tree = p('M-17 -34H17L13 0H-13z') + p('M0 -30V-96M0 -62L-24 -92M0 -74L22 -102', 'l', 'stroke-width="5"') + c(-28, -104, 19) + c(0, -124, 24) + c(28, -112, 18)
const files = r(-40, -78, 17, 78, 2) + r(-21, -78, 17, 78, 2) + r(-2, -70, 15, 70, 2) + at(18, 0, r(0, -78, 17, 78, 2), 13) + [-31.5, -12.5, 5.5].map((x) => r(x - 3, -62, 6, 18, 2, 'g')).join('')
const books = r(-34, -12, 68, 12, 2) + r(-29, -25, 58, 11, 2) + r(-32, -38, 60, 11, 2)
const cat = p('M-44 0Q-50 -34 -18 -38Q2 -42 16 -32L18 -50L27 -42H37L46 -50Q50 -24 44 -14Q42 0 34 0z') + p('M-40 -4Q-66 -2 -62 -22', 'l', 'stroke-width="8"')
const fan = c(0, -70, 38) + c(0, -70, 31, 'g') + [0, 120, 240].map((a) => at(0, -70, p('M0 0Q-22 -8 -9 -27Q10 -27 0 0'), a)).join('') + c(0, -70, 6) + r(-4, -34, 8, 30) + r(-24, -7, 48, 7, 3)
const phones = r(-4, -70, 8, 66) + r(-20, -6, 40, 6, 3) + p('M-22 -42V-56Q-22 -80 0 -80T22 -56V-42', 'l', 'stroke-width="6"') + r(-29, -50, 13, 27, 6) + r(16, -50, 13, 27, 6)
const clock = c(0, 0, 29) + p('M0 -17V0L12 8', 'gl', 'stroke-width="4"')
const calendar = r(-44, -38, 88, 82, 4) + r(-44, -22, 88, 3, 0, 'g') + [0, 1, 2, 3].flatMap((j) => [0, 1, 2, 3, 4].map((i) => i + j * 5 === 12 ? c(-30 + i * 15, -7 + j * 13, 5.5, 'g') : r(-33.5 + i * 15, -10 + j * 13, 7, 6, 1, 'g'))).join('') + p('M-22 -44v10M22 -44v10', 'l', 'stroke-width="5"')
const picture = r(-36, -46, 72, 92, 3) + p('M-27 34V-2L-8 -22L8 0L16 -8L27 8V34z', 'g') + c(13, -26, 7, 'g')
const notes = [[-33, -30], [-3, -34], [27, -29], [-30, 2], [1, -1]].map(([x, y], i) => at(x, y, r(-12, -12, 25, 25, 1), [-5, 3, -3, 4, -4][i])).join('')
const shelf = r(-62, 0, 124, 7, 2) + [[-54, 34, 11], [-41, 40, 12], [-27, 30, 10], [-15, 37, 13]].map(([x, h, w]) => r(x, -h, w, h, 1)).join('') + at(22, 0, r(-9, -20, 18, 20, 3) + leaf(-40, 0) + p('M0 -18Q-20 -26 -22 -40Q-4 -38 0 -18Q4 -42 22 -42Q20 -24 0 -18')) + c(48, -10, 10)
const hang = p(`M0 ${-60}V-20`, 'l', 'stroke-width="3"') + p('M-30 6Q-28 -22 0 -22T30 6z') + c(0, 9, 7)

// mon = 모니터 화면의 자리(x, y, 너비, 높이)
const desk = (w, body, [mon, art], { wall, top }) => ({ w, mon, svg: wall + body(w) + art + top })
export const DESKS = [
  desk(318, round, mac(58, 164, 'hwp'), { wall: '', top: at(276, 0, arm) + at(30, 0, cup) }),
  desk(352, (w) => drawer(w), flat(148, 176, 'xls'), { wall: at(66, -168, calendar), top: at(62, 0, files) }),
  desk(306, splay, lap(66, 150, 'pdf'), { wall: at(141, -172, hang), top: at(268, 0, plant) }),
  desk(336, round, mac(28, 170, 'hwp'), { wall: at(262, -150, clock), top: at(268, 0, cat) }),
  desk(330, plain, flat(30, 188, 'md', 26), { wall: at(276, -166, notes), top: at(272, 0, phones) }),
  desk(344, trestle, lap(132, 158, 'xls'), { wall: at(214, -176, shelf), top: at(62, 0, fan) }),
  desk(330, splay, mac(98, 160, 'hwp'), { wall: at(44, -150, picture), top: at(46, 0, books) + at(292, 0, straw) }),
  desk(340, (w) => drawer(w, true), flat(42, 172, 'pdf'), { wall: '', top: at(284, 0, tree) }),
]
