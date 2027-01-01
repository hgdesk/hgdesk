// 일꾼 여럿에게 파일을 나눠 준다. 오래 걸리거나 멈춘 일꾼은 버리고 새로 켠다
import { EDITOR_BASE } from '../config.js'
import { isExcel, isMd, isPdf, isWord } from '../공통/kind.js'

const LIMIT = 20000 // 파일 하나를 읽는 시간 한도
const FETCH = 60000 // 드라이브에서 내려받는 시간 한도

let enginePromise = null
function engine() {
  enginePromise ??= (async () => {
    let f = { js: 'rhwp.js', wasm: 'rhwp_bg.wasm' }
    try {
      const r = await fetch(EDITOR_BASE + '/engine/current.json', { cache: 'no-cache' })
      if (r.ok) f = await r.json()
    } catch { /* 고정 이름으로 받는다 */ }
    const r = await fetch(EDITOR_BASE + '/engine/' + f.wasm)
    if (!r.ok) throw new Error('엔진을 받지 못함')
    return { js: EDITOR_BASE + '/engine/' + f.js, mod: await WebAssembly.compile(await r.arrayBuffer()) }
  })().catch((e) => {
    enginePromise = null
    throw e
  })
  return enginePromise
}

export function ask(w, q, ms) {
  return new Promise((ok) => {
    const end = (r) => { clearTimeout(t); ok(r) }
    const t = setTimeout(() => { w.terminate(); ok({ err: 'LATE', dead: 1 }) }, ms)
    w.onmessage = (e) => end(e.data)
    w.onerror = () => { w.terminate(); end({ err: 'CRASH', dead: 1 }) }
    w.postMessage(q, q.buf ? [q.buf] : [])
  })
}

export async function hire() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  const r = await ask(w, await engine(), 60000)
  if (!r.ready) {
    w.terminate()
    throw new Error(r.err)
  }
  return w
}

export const why = (e) => (e === 'LATE' ? '너무 큼'
  : e === 'FETCH' ? '파일을 못 가져옴'
    : e === 'CRASH' ? '읽다가 멈춤'
      : /비밀번호|암호/.test(e) ? '암호 걸림'
        : /지원하지 않|UNSUPPORTED/.test(e) ? '모르는 형식' : '파일 깨짐')

async function bytes(handle) {
  let t
  try {
    return await Promise.race([
      handle.getFile().then((f) => f.arrayBuffer()),
      new Promise((_, no) => { t = setTimeout(() => no(new Error('FETCH')), FETCH) }),
    ])
  } finally {
    clearTimeout(t)
  }
}

// jobs = [{ h, name, ... }], done(job, 결과). 결과 = { pages, items } 또는 { bad: 까닭, retry: 다음에 다시 읽을지 }
export async function readAll(jobs, done, stopped) {
  let i = 0
  const lane = async () => {
    let w = await hire()
    try {
      while (i < jobs.length && !stopped()) {
        const job = jobs[i++]
        let buf
        try {
          buf = await bytes(job.h)
        } catch {
          await done(job, { bad: why('FETCH'), retry: true })
          continue
        }
        const r = await ask(w, { buf, excel: isExcel(job.name), word: isWord(job.name), md: isMd(job.name), pdf: isPdf(job.name) }, LIMIT)
        if (r.ok) await done(job, { pages: r.pages, items: r.items })
        else {
          await done(job, { bad: why(r.err), retry: r.err === 'CRASH' })
          if (r.dead || !/비밀번호|암호|지원하지/.test(r.err)) {
            w.terminate()
            w = await hire()
          }
        }
      }
    } finally {
      w.terminate()
    }
  }
  const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2), jobs.length)
  await Promise.all(Array.from({ length: n }, lane))
}
