// 옛 엑셀 형식(.xls, 97~2003)에서 보이는 시트의 칸 글을 뽑는다 → [{ name, rows: [[{ t, size, bold }]] }]
const utf16 = new TextDecoder('utf-16le')

// 묶음 파일(CFB) 안에서 이름이 맞는 스트림을 꺼낸다
export function stream(b, names) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const u32 = (p) => v.getUint32(p, true)
  const sec = 1 << v.getUint16(30, true)
  const fat = []
  const dif = Array.from({ length: 109 }, (_, i) => u32(76 + i * 4))
  for (let s = u32(68), n = u32(72); n > 0 && s < 0xFFFFFFFA; n--) {
    const p = (s + 1) * sec
    for (let i = 0; i < sec / 4 - 1; i++) dif.push(u32(p + i * 4))
    s = u32(p + sec - 4)
  }
  for (const s of dif) {
    if (s < 0xFFFFFFFA) for (let i = 0; i < sec / 4; i++) fat.push(u32((s + 1) * sec + i * 4))
  }
  const chain = (s, next, src, size, off) => {
    const out = []
    for (let n = 0; s < 0xFFFFFFFA && n <= next.length; n++) {
      const p = off(s)
      out.push(src.subarray(p, p + size))
      s = next[s]
    }
    const r = new Uint8Array(out.reduce((a, x) => a + x.length, 0))
    let at = 0
    out.forEach((x) => { r.set(x, at); at += x.length })
    return r
  }
  const big = (s) => chain(s, fat, b, sec, (n) => (n + 1) * sec)
  const dir = big(u32(48))
  const d = new DataView(dir.buffer)
  const list = []
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const len = d.getUint16(p + 64, true)
    if (len >= 2) list.push({ name: utf16.decode(dir.subarray(p, p + len - 2)), start: d.getUint32(p + 116, true), size: d.getUint32(p + 120, true) })
  }
  if (list.some((e) => e.name === 'EncryptedPackage')) throw new Error('암호')
  const e = names.map((n) => list.find((x) => x.name === n)).find(Boolean)
  if (!e) throw new Error('지원하지 않는 형식')
  if (e.size >= u32(56)) return big(e.start).subarray(0, e.size)
  const m = big(u32(60))
  const mini = Array.from({ length: m.length >> 2 }, (_, i) => new DataView(m.buffer).getUint32(i * 4, true))
  return chain(e.start, mini, big(list[0].start), 64, (n) => n * 64).subarray(0, e.size)
}

const chars = (b, p, n, wide) => (wide ? utf16.decode(b.subarray(p, p + n * 2)) : String.fromCharCode(...b.subarray(p, p + n)))

// 글 모음(SST). 글 하나가 여러 조각에 걸치면 조각마다 앞에 글자 폭 표시가 다시 붙는다
function strings(parts) {
  let i = 0
  let p = 8
  const more = () => { while (parts[i] && p >= parts[i].length) { i++; p = 0 } return parts[i] }
  const byte = () => more()[p++]
  const u16 = () => byte() | (byte() << 8)
  const skip = (n) => { while (n > 0 && more()) { const k = Math.min(n, parts[i].length - p); p += k; n -= k } }
  const total = new DataView(parts[0].buffer, parts[0].byteOffset).getUint32(4, true)
  const out = []
  while (out.length < total && more()) {
    let left = u16()
    let flag = byte()
    const runs = flag & 8 ? u16() : 0
    const ext = flag & 4 ? u16() | (u16() << 16) : 0
    let s = ''
    while (left > 0 && parts[i]) {
      if (p >= parts[i].length) {
        i++
        p = 0
        if (!parts[i]) break
        flag = parts[i][p++]
      }
      const k = Math.min(left, (parts[i].length - p) >> (flag & 1))
      if (!k) break
      s += chars(parts[i], p, k, flag & 1)
      p += k << (flag & 1)
      left -= k
    }
    skip(runs * 4 + ext)
    out.push(s)
  }
  return out
}

const letters = (n) => (n > 25 ? letters(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26)

export function readXls(bytes, shown, limit) {
  const b = stream(bytes, ['Workbook'])
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const u16 = (p) => v.getUint16(p, true)
  const sheets = []
  const fonts = []
  const codes = new Map()
  const xf = []
  let sst = []
  let d1904 = false
  for (let p = 0; p + 4 <= b.length;) {
    const [id, len] = [u16(p), u16(p + 2)]
    const at = p + 4
    p = at + len
    if (id === 0x0A) break
    if (id === 0x809 && u16(at) !== 0x600) throw new Error('지원하지 않는 형식')
    if (id === 0x2F) throw new Error('암호')
    if (id === 0x85 && b[at + 5] === 0) sheets.push({ pos: v.getUint32(at, true), hide: b[at + 4] & 3, name: chars(b, at + 8, b[at + 6], b[at + 7] & 1) })
    else if (id === 0x31) fonts.push({ size: u16(at) / 20, bold: u16(at + 6) >= 600 })
    else if (id === 0x41E) codes.set(u16(at), chars(b, at + 5, u16(at + 2), b[at + 4] & 1))
    else if (id === 0xE0) xf.push([u16(at), u16(at + 2)])
    else if (id === 0x22) d1904 = u16(at) === 1
    else if (id === 0xFC) {
      const parts = [b.subarray(at, p)]
      while (p + 4 <= b.length && u16(p) === 0x3C) {
        parts.push(b.subarray(p + 4, p + 4 + u16(p + 2)))
        p += 4 + u16(p + 2)
      }
      sst = strings(parts)
    }
  }
  const rk = (p) => {
    const n = v.getInt32(p, true)
    let x = n >> 2
    if (!(n & 2)) {
      const f = new DataView(new ArrayBuffer(8))
      f.setInt32(4, n & ~3, true)
      x = f.getFloat64(0, true)
    }
    return n & 1 ? x / 100 : x
  }
  let room = limit
  return sheets.filter((s) => !s.hide).map((s) => {
    const rows = new Map()
    const put = (p, t, col = u16(p + 2), x = u16(p + 4)) => {
      const [f, id] = xf[x] || [0, 0]
      const o = fonts[f > 4 ? f - 1 : f] || { size: 11, bold: false }
      const r = (typeof t === 'number' ? shown(t, codes.get(id), id, d1904) : t).trim()
      if (!r || room < 0) return
      room -= r.length
      if (!rows.has(u16(p))) rows.set(u16(p), [])
      rows.get(u16(p)).push({ t: r, col, at: letters(col) + (u16(p) + 1), ...o })
    }
    let depth = 0
    let wait = 0 // 글로 나온 수식. 다음 줄에 그 글이 온다
    for (let p = s.pos; p + 4 <= b.length;) {
      const [id, len] = [u16(p), u16(p + 2)]
      const at = p + 4
      p = at + len
      if (id === 0x809) depth++
      else if (id === 0x0A) { if (--depth <= 0) break }
      else if (depth !== 1) continue // 시트에 든 차트
      else if (id === 0xFD) put(at, sst[v.getUint32(at + 6, true)] || '')
      else if (id === 0x203) put(at, v.getFloat64(at + 6, true))
      else if (id === 0x27E) put(at, rk(at + 6))
      else if (id === 0xBD) for (let q = at + 4, c = u16(at + 2); q + 6 < p; q += 6, c++) put(at, rk(q + 2), c, u16(q))
      else if (id === 0x204) put(at, chars(b, at + 9, u16(at + 6), b[at + 8] & 1))
      else if (id === 0x06) {
        if (u16(at + 12) !== 0xFFFF) put(at, v.getFloat64(at + 6, true))
        else if (b[at + 6] === 0) wait = at
      } else if (id === 0x207 && wait) {
        put(wait, chars(b, at + 3, u16(at), b[at + 2] & 1))
        wait = 0
      }
    }
    return { name: s.name, rows: [...rows].sort((a, c) => a[0] - c[0]).map(([, r]) => r.sort((a, c) => a.col - c.col)) }
  })
}
