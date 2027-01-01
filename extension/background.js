// 어느 메일 탭에 무엇을 첨부할지 기억하고, 한결데스크 화면과 메일 화면 사이에서 말을 전한다. 파일은 여기에 두지 않는다
const SITES = {
  naver: () => 'https://mail.naver.com/v2/new', // 주소로 준 제목은 보낼 때 빠진다
  daum: () => 'https://mail.daum.net/',
  gmail: (subject) => 'https://mail.google.com/mail/?view=cm&fs=1&su=' + encodeURIComponent(subject),
}
const LIVE = 10 * 60 * 1000
const store = chrome.storage.session

// 그 탭의 할 일. 메일쓰기가 새 창으로 뜨면 그 창을 연 탭의 것으로 본다
async function find(tab) {
  for (const id of [tab?.id, tab?.openerTabId]) {
    const key = 'job:' + id
    const job = (await store.get(key))[key]
    if (job && Date.now() - job.at < LIVE) return { key, job }
  }
  return {}
}

async function answer(m, tab) {
  if (m.type === 'open') {
    if (!SITES[m.site]) return false
    const t = await chrome.tabs.create({ url: 'about:blank' })
    await store.set({ ['job:' + t.id]: { id: m.id, from: tab.id, subject: m.subject, files: m.files, at: Date.now() } })
    await chrome.tabs.update(t.id, { url: SITES[m.site](m.subject) })
    return true
  }
  const { key, job } = await find(tab)
  if (!job) return null
  if (m.type === 'piece') return chrome.tabs.sendMessage(job.from, { type: 'piece', id: job.id, n: m.n, at: m.at })
  if (m.type === 'take' || m.type === 'stop') { // 한 번 건네주면 지운다(두 번 첨부하지 않게)
    await store.remove(key)
    chrome.tabs.sendMessage(job.from, { type: 'free', id: job.id }).catch(() => {})
  }
  return job
}

let line = Promise.resolve() // 한 번에 하나씩. 두 창이 함께 달라고 해도 하나만 받는다
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  line = line.then(() => answer(m, sender.tab)).then(reply, () => reply(null))
  return true
})
// 크롬은 새로 여는 화면에만 app.js 를 넣는다. 이미 열려 있던 한결데스크에는 여기서 넣어, 새로고침하지 않아도 이어지게 한다
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: 'https://www.hgdesk.kr/*' })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['app.js'] }).catch(() => {})
})
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'https://www.hgdesk.kr/' }))
