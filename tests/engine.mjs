// 시험이 쓰는 한글 엔진. 앱이 읽을 때 쓰는 것과 같은 판이다
// 이 PC 에 편집기 파일이 없으면 올라가 있는 것을 한 번 받아 tests/out/engine 에 둔다. 새 판으로 다시 받으려면 그 폴더를 지운다
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const HERE = '../hwp-test/editor-site/public/engine'
const KEEP = 'tests/out/engine'
const WEB = 'https://room.hangyeol-desk-editor.pages.dev/engine/'

async function folder() {
  if (fs.existsSync(HERE + '/current.json')) return HERE
  if (fs.existsSync(KEEP + '/current.json')) return KEEP
  const get = async (name) => {
    const r = await fetch(WEB + name)
    if (!r.ok) throw new Error(`엔진을 받지 못했습니다: ${WEB + name} (${r.status})`)
    return Buffer.from(await r.arrayBuffer())
  }
  const now = await get('current.json')
  const { js, wasm } = JSON.parse(now)
  for (const name of [js, wasm]) {
    fs.mkdirSync(path.dirname(path.join(KEEP, name)), { recursive: true })
    fs.writeFileSync(path.join(KEEP, name), await get(name))
  }
  fs.writeFileSync(KEEP + '/current.json', now) // 다 받은 뒤에만 둔다
  return KEEP
}

export async function engine() {
  const dir = await folder()
  const { js, wasm } = JSON.parse(fs.readFileSync(dir + '/current.json', 'utf8'))
  const m = await import(pathToFileURL(path.resolve(dir, js)).href)
  globalThis.measureTextWidth = (_, t) => [...t].length * 9
  await m.default({ module_or_path: fs.readFileSync(path.join(dir, wasm)) })
  return m
}
