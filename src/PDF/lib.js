// pdf.js 를 켠다. 화면과 읽기 일꾼이 같이 쓴다. 글꼴표 등은 우리 주소(public/pdfjs)에서만 받는다
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const at = `${self.location.origin}${import.meta.env.BASE_URL}pdfjs/`
let engine = null

// 다 쓰면 돌려준 것의 destroy() 를 부른다. 문서는 .promise 로 기다린다
export function open(bytes) {
  engine ??= pdfjs.PDFWorker.create({ port: new Worker(workerUrl, { type: 'module' }) })
  return pdfjs.getDocument({
    data: bytes.slice(), worker: engine, useWorkerFetch: true,
    cMapUrl: at + 'cmaps/', cMapPacked: true, standardFontDataUrl: at + 'standard_fonts/', wasmUrl: at + 'wasm/', iccUrl: at + 'iccs/',
  })
}

export const canCopy = async (doc) => {
  const p = await doc.getPermissions()
  return !p || p.has(pdfjs.PermissionFlag.COPY)
}
