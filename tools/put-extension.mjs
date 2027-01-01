// 메일 확장 프로그램을 크롬 웹 스토어에 올릴 압축 파일로 만든다. node tools/put-extension.mjs
import fs from 'node:fs'
import { zipSync } from 'fflate'

const { version, icons } = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'))
const files = fs.readdirSync('extension', { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => fs.statSync('extension/' + f).isFile()).sort()
const extra = files.filter((f) => !/^([a-z]+\.js|manifest\.json|icons\/\d+\.png)$/.test(f))
if (extra.length) throw new Error('올리지 않을 파일이 있습니다: ' + extra.join(', '))
for (const f of Object.values(icons)) if (!files.includes(f)) throw new Error('아이콘이 없습니다: ' + f)

const to = `dist-extension/hgdesk-mail-${version}.zip`
fs.rmSync('dist-extension', { recursive: true, force: true })
fs.mkdirSync('dist-extension')
fs.writeFileSync(to, zipSync(Object.fromEntries(files.map((f) => [f, new Uint8Array(fs.readFileSync('extension/' + f))]))))
console.log(to, `${files.length}개`, files.join(' '))
