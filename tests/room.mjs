// 공유 서버(server/room.js)를 이 PC 안에서 띄운다. 인터넷으로 나가지 않는다. 화면 시험도 이것을 쓴다
import fs from 'node:fs'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'

// limit = 시험하려고 줄인 한도
export async function room(limit = {}, port = 0) {
  let code = fs.readFileSync(new URL('../server/room.js', import.meta.url), 'utf8')
  for (const [k, v] of Object.entries(limit)) {
    const was = code
    code = code.replace(new RegExp(`(\\b${k}: )[^,\\n]+(,)`), `$1${v}$2`)
    if (was === code) throw new Error('한도 이름 ' + k)
  }
  const mf = new Miniflare(convertV4MiniflareOptions({
    name: 'room', host: '127.0.0.1', port, compatibilityDate: '2026-12-01',
    modules: [{ type: 'ESModule', path: 'room.js', contents: code }, { type: 'ESModule', path: 'pack.js', contents: fs.readFileSync(new URL('../server/pack.js', import.meta.url), 'utf8') }],
    durableObjects: { ROOM: { className: 'Room', useSQLite: true }, GATE: { className: 'Gate', useSQLite: true } },
  }))
  const url = (await mf.ready).origin
  return { url, stop: () => mf.dispose() }
}
