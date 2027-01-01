// 폴더의 파일 하나를 안전하게 읽고 쓰는 밑바탕
export async function find(dir, name) {
  try {
    return await dir.getFileHandle(name)
  } catch (e) {
    if (e.name === 'NotFoundError') return null
    throw e
  }
}

// 파일 내용의 지문. 시각은 드라이브가 바꿀 수 있어 내용으로 견준다. 빈 파일은 ''
export const print = async (buf) => !buf.byteLength ? '' : [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('')
export const printOf = async (handle) => {
  return print(await (await handle.getFile()).arrayBuffer())
}
export const equal = (a, b) => {
  if (a?.length !== b?.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
// 이름이 아니라 내용으로 형식을 안다
export const kindOf = (bytes) => (bytes[0] === 0x50 && bytes[1] === 0x4B ? 'hwpx' : 'hwp')

// 암호를 걸었거나 배포용으로 저장한 hwp 면 까닭을 돌려준다. 파일 머리의 표시(제품 이름 36바이트 뒤)를 본다
export function sealed(bytes) {
  const sign = 'HWP Document File'
  for (let i = bytes.indexOf(72); i >= 0 && i < bytes.length - 40; i = bytes.indexOf(72, i + 1)) {
    if (![...sign].every((c, k) => bytes[i + k] === c.charCodeAt(0))) continue
    return bytes[i + 36] & 2 ? 'LOCKED' : bytes[i + 36] & 4 ? 'DIST' : ''
  }
  return ''
}

// 끝까지 쓴 뒤에 한꺼번에 바뀐다(중간에 끊기면 원래대로). 쓴 다음 다시 읽어 견준다
// seen = 쓰기로 마음먹을 때 본 지문. 바꾸기 바로 앞에서 다시 보고, 그 사이 다른 PC 가 썼으면 그만둔다
export async function write(handle, bytes, hash, seen) {
  const s = await handle.createWritable()
  try {
    await s.write(bytes)
    if (await printOf(handle) !== seen) throw new Error('RACE')
    await s.close()
  } catch (e) {
    await s.abort().catch(() => {})
    throw e
  }
  if (await printOf(handle) !== hash) throw new Error('VERIFY')
}
