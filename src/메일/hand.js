// 메일 회사의 메일쓰기로 파일 보내기. 확장 프로그램(extension/)이 있으면 맡기고, 없으면 내려받고 메일쓰기만 연다
const HEAD = 'hgdesk-mail'
export const STORE = 'https://chromewebstore.google.com/detail/gjcbadjhnopenpkpmigpppnhmmkmapla'
export const SITES = { naver: '네이버', daum: '다음', gmail: '지메일' }
const URLS = {
  naver: () => 'https://mail.naver.com/v2/new',
  daum: () => 'https://mail.daum.net/',
  gmail: (subject) => 'https://mail.google.com/mail/?view=cm&fs=1&su=' + encodeURIComponent(subject),
}

// 확장 프로그램에게 말하고 답을 듣는다(extension/app.js). ms 안에 답이 없으면 null
const talk = (m, ms) => new Promise((ok) => {
  const id = crypto.randomUUID()
  let timer = 0
  const end = (v) => {
    clearTimeout(timer)
    window.removeEventListener('message', hear)
    ok(v)
  }
  const hear = (e) => { if (e.source === window && e.data?.from === HEAD + '-ext' && e.data.id === id) end(e.data.ok) }
  timer = setTimeout(() => end(null), ms)
  window.addEventListener('message', hear)
  window.postMessage({ from: HEAD, id, ...m }, location.origin)
})
export const look = () => talk({ type: 'hi' }, 600) // true 있음, false 새로고침해야 됨, null 없음
export const give = (site, subject, files) => talk({ type: 'open', site, subject, files }, 10000)

// 확장 프로그램이 없을 때. 메일쓰기를 못 열면(크롬이 새 창을 막음) false
export const open = (site, subject) => !!window.open(URLS[site](subject), '_blank')
export function save(files) {
  for (const f of files) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  }
}
