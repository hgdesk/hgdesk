// 글(JSON)과 문서를 한 묶음으로 보낸다. 앱과 서버가 같이 쓴다. 앞 4바이트 = 글의 길이
export function pack(info, bytes) {
  const head = new TextEncoder().encode(JSON.stringify(info))
  const out = new Uint8Array(4 + head.length + bytes.length)
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  out.set(bytes, 4 + head.length)
  return out
}

export function unpack(buf) {
  const all = new Uint8Array(buf)
  const n = all.length < 4 ? 0 : new DataView(buf).getUint32(0)
  if (!n || n > 8192 || 4 + n > all.length) throw new Error('BAD')
  return { info: JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), bytes: all.subarray(4 + n) }
}
