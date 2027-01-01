// GridCraft 웹 빌드 결과를 public/gridcraft 에 놓는다. node tools/put-gridcraft.mjs <wasm-bindgen 결과 폴더> <GridCraft 소스 폴더>
// 파일 이름에 내용의 지문을 붙여, 판을 바꾸면 브라우저가 새로 받고 아니면 받아 둔 것을 쓴다
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const [from, src] = process.argv.slice(2)
const to = 'public/gridcraft'
const id = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12)
const wasm = fs.readFileSync(path.join(from, 'opt.wasm'))
// 빌드한 PC 의 사용자 이름이 오류 자리 표시로 들어 있다. 길이를 그대로 두고 지운다
const me = os.userInfo().username
for (const slash of ['\\', '/']) {
  const word = Buffer.from(`Users${slash}${me}${slash}`)
  for (let i = wasm.indexOf(word); i >= 0; i = wasm.indexOf(word, i)) wasm.fill('x', i + 6, i + 6 + Buffer.byteLength(me))
}
const js = fs.readFileSync(path.join(from, 'gridcraft-web.js'))
const [w, j] = [`gridcraft-${id(wasm)}.wasmz`, `gridcraft-${id(js)}.js`]
fs.mkdirSync(to, { recursive: true })
for (const f of fs.readdirSync(to)) if (/^gridcraft-[\da-f]{12}\.(wasm|wasmz|js)$/.test(f)) fs.rmSync(path.join(to, f))
fs.rmSync(path.join(to, 'snippets'), { recursive: true, force: true })
// 클라우드플레어는 한 파일 25MiB 까지만 받는다. 압축해서 올리고 받는 쪽에서 푼다
// 이름이 .gz 로 끝나면 스스로 풀어 보내는 서버(vite)가 있어 두 번 풀게 된다
const packed = zlib.gzipSync(wasm, { level: 9 })
fs.writeFileSync(path.join(to, w), packed)
fs.writeFileSync(path.join(to, j), js)
fs.cpSync(path.join(from, 'snippets'), path.join(to, 'snippets'), { recursive: true })
for (const f of ['LICENSE-MIT', 'LICENSE-APACHE', 'NOTICE', 'ATTRIBUTION.md']) fs.copyFileSync(path.join(src, f), path.join(to, f))
fs.writeFileSync(path.join(to, 'index.html'), `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <title>엑셀 보기</title>
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #fff; }
    #gridcraft_canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  </style>
  <script type="module">
    import init from './${j}'
    // 메뉴 글꼴은 앱과 같은 것. 못 받으면 PC 글꼴로 보이고, 늦게 오면 그때 바뀐다
    const font = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-gov-dynamic-subset.min.css' })
    const words = '홈삽입페이지레이아웃수식데이터검토보기클립보드글꼴맞춤표시형식스타일셀편집붙여넣기잘라내기복사서식조건부삭제자동합계정렬필터찾기일반'
    const ready = new Promise((done) => {
      font.onload = () => Promise.all([400, 700].map((w) => document.fonts.load(w + ' 14px "Pretendard GOV Variable"', words))).then(done, done)
      font.onerror = done
      setTimeout(done, 1500)
    })
    document.head.append(font)
    try {
      // 보기와 고치기가 같은 것을 동시에 받으면 브라우저가 한쪽을 끊는다. 바깥 화면이 한 번 받아 나눠 쓴다
      parent.gridcraftWasm ||= parent.fetch(new URL('./${w}', location.href)).then((r) => {
        if (!r.ok) throw new Error('엑셀 프로그램을 받지 못했습니다 (' + r.status + ')')
        const wasm = r.body.pipeThrough(new parent.DecompressionStream('gzip'))
        return parent.WebAssembly.compileStreaming(new parent.Response(wasm, { headers: { 'content-type': 'application/wasm' } }))
      })
      const wasm = await parent.gridcraftWasm
      await ready
      await init({ module_or_path: wasm })
    } catch (e) {
      parent.gridcraftWasm = null // 다시 누르면 새로 받는다
      parent.postMessage({ type: 'gridcraft:failed', error: String(e) }, location.origin)
      throw e
    }
  </script>
</head>
<body>
  <canvas id="gridcraft_canvas" data-ui-font="'Pretendard GOV Variable', Pretendard, system-ui, sans-serif" data-cell-font="'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"></canvas>
  <div id="gridcraft_loading" hidden></div>
</body>
</html>
`)
console.log(w, (wasm.length / 1e6).toFixed(1) + 'MB → ' + (packed.length / 1e6).toFixed(1) + 'MB', j)
