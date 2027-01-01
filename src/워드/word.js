// 워드 편집기(word/ 폴더, 다른 주소에 올림)를 화면 안에 띄우고 말을 주고받는다
import { WORD_BASE } from '../config.js'

const WAIT = 180000 // 프로그램을 내려받는 시간 한도

const FAIL = {
  LOAD: '워드 화면을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요',
  GONE: '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요',
  LATE: '여는 데 너무 오래 걸립니다. 다시 눌러 주세요',
  LOCKED: '암호가 걸린 문서입니다',
}
export const reason = (e) => FAIL[e?.message] || '워드 파일을 열지 못했습니다'

// box 안에 띄우고 준비되면 부르는 함수 ask(할 일, { ... }) 를 돌려준다
// hear = { print: 문서를 누른 채 Ctrl+P 를 쳤을 때, save: Ctrl+S 를 쳤을 때, edit: 고칠 때마다, live: 함께 쓰는 문서의 알림 }
export const start = (box, title, hear) => new Promise((ok, no) => {
  const f = document.createElement('iframe')
  f.title = title
  f.allow = 'local-fonts; clipboard-read; clipboard-write'
  const waits = new Map()
  let n = 0
  let here = false
  const ask = (what, q = {}) => new Promise((yes, fail) => {
    const id = ++n
    const t = setTimeout(() => { waits.delete(id); fail(new Error('LATE')) }, WAIT)
    waits.set(id, (r) => { clearTimeout(t); waits.delete(id); if (r.ok) yes(r); else fail(new Error(r.err)) })
    f.contentWindow.postMessage({ id, do: what, ...q }, WORD_BASE, q.bytes ? [q.bytes] : [])
  })
  const fail = () => { clearTimeout(t); removeEventListener('message', on); f.remove(); no(new Error('LOAD')) }
  const on = (e) => {
    if (e.source !== f.contentWindow || e.origin !== WORD_BASE) return
    if (e.data.word === 'here') here = true
    else if (e.data.word === 'ready') { clearTimeout(t); ok(ask) } else if (e.data.word === 'failed') fail()
    else if (e.data.word) hear[e.data.word]?.(e.data.say)
    else waits.get(e.data.id)?.(e.data)
  }
  const t = setTimeout(fail, WAIT)
  addEventListener('message', on)
  f.onload = () => setTimeout(() => { if (!here) fail() }, 3000) // 인터넷이 끊기면 크롬이 빈 오류 쪽을 대신 띄운다
  f.src = WORD_BASE + '/'
  box.append(f)
})
