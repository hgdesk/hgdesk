// 공유 화면 시험(share.mjs)을 네 묶음씩 함께 돌린다. npm run build 뒤에. 번호를 주면 그 묶음만
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const run = (n) => new Promise((ok) => {
  let log = ''
  const p = spawn(process.execPath, ['tests/share.mjs', n], { env: { ...process.env, SHARE: '1' } })
  p.stdout.on('data', (d) => { log += d })
  p.stderr.on('data', (d) => { log += d })
  p.on('close', (code) => {
    fs.mkdirSync('tests/out/log', { recursive: true })
    fs.writeFileSync(`tests/out/log/share${n}.log`, log)
    console.log(`${n}: ${code ? '틀림' : '모두 맞음'} (맞음 ${(log.match(/^맞음/gm) || []).length})`, (log.match(/^(틀림  .*|.*(Timeout|Error:).*)$/gm) || []).filter((t) => !t.includes('ECONN')).join('\n   '))
    ok(code)
  })
})
const all = process.argv.slice(2).length ? process.argv.slice(2) : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16']
let bad = 0
while (all.length) bad += (await Promise.all(all.splice(0, 4).map(run))).filter(Boolean).length
process.exit(bad ? 1 : 0)
