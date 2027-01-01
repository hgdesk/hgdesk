// 글꼴 파일에서 이름과 모양 값을 읽는다. 앱에 담을 때(tools/put-word.mjs)와 이 PC 의 글꼴을 볼 때(fonts.js) 같이 쓴다
const utf16 = new TextDecoder('utf-16be')

// read(자리, 길이) → DataView. 묶음 파일(ttc)이면 그 안의 글꼴마다 하나씩
// → [{ i: 묶음 안의 차례, ps, en: 영어 이름, ko: 한글 이름, bold, it, mono, pan: 모양 분류 10개, sets: 글자 범위 6개, nums: 굵기·폭·분류·평균 폭·높이 값 }]
export async function faces(read) {
  const h = await read(0, 12)
  let starts = [0]
  if (h.getUint32(0) === 0x74746366) {
    const l = await read(12, h.getUint32(8) * 4)
    starts = Array.from({ length: l.byteLength / 4 }, (_, i) => l.getUint32(i * 4))
  }
  const out = []
  for (const [i, s] of starts.entries()) {
    const n = (await read(s, 12)).getUint16(4)
    const d = await read(s + 12, n * 16)
    const T = {}
    for (let k = 0; k < n; k++) T[String.fromCharCode(...[0, 1, 2, 3].map((j) => d.getUint8(k * 16 + j)))] = [d.getUint32(k * 16 + 8), d.getUint32(k * 16 + 12)]
    if (!T.name || !T.head || !T.hhea || !T['OS/2']) continue
    const [v, head, hhea, os, post] = await Promise.all([T.name, T.head, T.hhea, T['OS/2'], T.post || T.head].map((t) => read(...t)))
    const say = {}
    for (let k = 0, all = v.getUint16(2); k < all; k++) {
      const e = 6 + k * 12
      if (v.getUint16(e) !== 3) continue
      const o = v.getUint16(4) + v.getUint16(e + 10)
      if (o + v.getUint16(e + 8) > v.byteLength) continue
      say[v.getUint16(e + 6) + '/' + v.getUint16(e + 4)] ??= utf16.decode(new Uint8Array(v.buffer, v.byteOffset + o, v.getUint16(e + 8)))
    }
    const any = (id) => say[id + '/1033'] ?? Object.entries(say).find(([k]) => k.startsWith(id + '/'))?.[1] ?? ''
    const k = 1000 / head.getUint16(18)
    const more = os.getUint16(0) >= 2 && os.byteLength >= 90
    const sel = os.getUint16(62)
    out.push({
      i, ps: any(6), en: any(1), ko: say['1/1042'] || '', bold: +!!(sel & 32), it: +!!(sel & 1), mono: T.post ? +(post.getUint32(12) > 0) : 0,
      pan: Array.from({ length: 10 }, (_, j) => os.getUint8(32 + j)),
      sets: [42, 46, 50, 54, 78, 82].map((p) => (p + 4 <= os.byteLength ? os.getUint32(p) : 0)),
      nums: [os.getUint16(4), os.getUint16(6), os.getInt16(30), 1, ...[os.getInt16(2), hhea.getInt16(4), hhea.getInt16(6), hhea.getInt16(8), more ? os.getInt16(86) : 0, more ? os.getInt16(88) : 0].map((x) => Math.trunc(x * k)), 0],
      legal: [any(0), any(13), any(14)], no: (os.getUint16(8) & 15) === 2, vary: !!T.fvar,
    })
  }
  return out
}
