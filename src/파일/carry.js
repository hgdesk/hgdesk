// 파일 하나를 안전하게 옮기는 밑바탕. 휴지통과 옮기기·이름 바꾸기가 함께 쓴다
import { find, print, printOf, write } from '../새로쓰기/file.js'

export const one = (fn) => navigator.locks.request('hgdesk-save', fn) // 저장·되돌리기와 겹치지 않게 한 번에 하나씩
export async function go(dir, path, create = false) {
  for (const p of path) dir = await dir.getDirectoryHandle(p, { create })
  return dir
}

// 새 파일 as 를 만들어 넣는다. 실패하면 우리가 만든 것만 치운다
export async function put(to, as, bytes, hash) {
  const dst = await to.getFileHandle(as, { create: true })
  if ((await dst.getFile()).size) throw new Error('RACE') // 그 사이 다른 PC 가 만든 파일
  try {
    await write(dst, bytes, hash, '')
  } catch (e) {
    await clear(to, as, hash)
    throw e
  }
  return dst
}
// 비었거나 우리가 넣은 내용일 때만 지운다. 그 사이 다른 PC 가 쓴 것이면 둔다
async function clear(to, as, hash) {
  const now = await find(to, as).then((h) => h && printOf(h)).catch(() => null)
  if (now === '' || now === hash) await to.removeEntry(as).catch(() => {})
}

// 옮긴다. 베끼고, 다시 읽어 같은지 본 뒤에 원래 것을 지운다. 어디서 끊겨도 파일은 적어도 한 곳에 온전히 있다
export async function carry(from, name, to, as) {
  const src = await from.getFileHandle(name)
  const bytes = new Uint8Array(await (await src.getFile()).arrayBuffer())
  const hash = await print(bytes)
  const dst = await put(to, as, bytes, hash)
  let same = false
  try {
    same = await printOf(src) === hash
    if (!same) throw new Error('RACE') // 베끼는 사이 바뀜
    await from.removeEntry(name)
  } catch (e) {
    const left = await find(from, name).then(Boolean, () => null) // null = 알 수 없음
    if (left) await clear(to, as, hash) // 원래 것이 있는 것을 확인했을 때만 베낀 것을 치운다
    if (left === false && same) return dst // 오류는 났지만 지워졌다
    throw e
  }
  return dst
}
