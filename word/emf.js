// 윈도우 벡터 그림(EMF, WMF)을 PNG 로 바꿔 둔 워드 파일을 만든다. x2t 는 이 그림을 만나면 멈춘다
// 화면에 보이는 것만 바뀐다. 저장할 때는 원본의 그림을 그대로 둔다(src/워드/settle.js)
import { convertMetafileToDataUrl } from 'emf-converter'
import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

const OLD = /\.(emf|wmf|emz|wmz)$/i
const NONE = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function draw(b) {
  try {
    if (b[0] === 0x1F && b[1] === 0x8B) b = gunzipSync(b)
    const url = await convertMetafileToDataUrl(b.slice().buffer, { dpiScale: 2, gdiAntialias: true, ansiCodePage: 949, maxCanvasDimension: 4000, timeoutMs: 5000 })
    return url ? new Uint8Array(await (await fetch(url)).arrayBuffer()) : NONE
  } catch {
    return NONE
  }
}

export async function plain(bytes) {
  const z = unzipSync(bytes)
  const olds = Object.keys(z).filter((n) => OLD.test(n))
  if (!olds.length) return bytes
  for (const n of olds) {
    z[n + '.png'] = await draw(z[n])
    delete z[n]
  }
  for (const n of Object.keys(z)) {
    if (/\.rels$/i.test(n)) z[n] = strToU8(strFromU8(z[n]).replace(/(Target="[^"]*\.(?:emf|wmf|emz|wmz))"/gi, '$1.png"'))
  }
  const T = '[Content_Types].xml'
  const s = strFromU8(z[T]).replace(/(PartName="[^"]*)\.(emf|wmf|emz|wmz)"\s+ContentType="[^"]*"/gi, '$1.$2.png" ContentType="image/png"')
  z[T] = strToU8(/Extension="png"/i.test(s) ? s : s.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>'))
  return zipSync(z, { level: 0 })
}
