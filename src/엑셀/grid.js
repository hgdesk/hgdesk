// GridCraft(public/gridcraft)를 화면 안에 띄운다. 보기와 고치기가 같이 쓴다
import { writing } from '../공통/field.js'

const WAIT = 180000 // 프로그램을 내려받는 시간 한도

export const FAIL = {
  LOAD: '엑셀 화면을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요',
  GONE: '파일을 찾지 못했습니다. 옮기거나 지운 파일인지 확인해 주세요',
  LATE: '여는 데 너무 오래 걸립니다. 다시 눌러 주세요',
  OPEN: '엑셀 파일을 열지 못했습니다',
}
export const reason = (e) => FAIL[e?.message] || (/did not answer/.test(String(e?.message || e)) ? FAIL.LATE : FAIL.OPEN)

export async function base64(blob) {
  const url = await new Promise((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(r.result)
    r.onerror = () => no(new Error('GONE'))
    r.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}
const bytesOf = (s) => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const t = atob(s)
  const b = new Uint8Array(t.length)
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i)
  return b
}

// box 안에 띄우고 명령을 받을 준비가 되면 돌려준다. hear(e) = 프로그램이 보내는 알림. files=host 는 그 안에서 다른 파일을 열지 못하게 한다
export const start = (box, { title, query = '', hear = () => {}, onKey }) => new Promise((ok, no) => {
  const f = document.createElement('iframe')
  f.title = title
  const end = (go) => { clearTimeout(t); go() }
  const fail = () => end(() => { removeEventListener('message', on); f.remove(); no(new Error('LOAD')) })
  const on = (e) => {
    if (e.source !== f.contentWindow || e.origin !== location.origin) return
    const type = e.data?.type
    if (type === 'gridcraft:ready') end(() => ok({ run: (id, q = {}) => f.contentWindow.gridcraft.execute(id, q), live: (id, q = {}) => f.contentWindow.gridcraft.live(id, JSON.stringify(q)), focus: () => f.contentWindow.document.querySelector('canvas')?.focus() }))
    else if (type === 'gridcraft:failed') fail()
    else hear(e.data)
  }
  const t = setTimeout(fail, WAIT)
  addEventListener('message', on)
  f.addEventListener('load', () => {
    if (onKey) f.contentWindow.addEventListener('keydown', onKey, true)
    // 가려 둔 동안(여는 중) 앱의 칸에 글을 치고 있으면 스스로 자판을 가져가지 못하게 한다
    const el = f.contentWindow.HTMLElement?.prototype
    const real = el?.focus
    if (real) el.focus = function (...a) { if (!f.closest('[inert]') || !writing()) real.apply(this, a) }
  })
  f.src = '/gridcraft/index.html?host=parent&chrome=none&files=host' + query
  box.append(f)
})

// 앞서 연 것을 닫고 새로 연다. 돌려주는 것의 warnings = 그대로 읽지 못한 것, quiet = 그것을 창으로 알리지 않는다
export async function load(grid, name, blob, quiet = false) {
  const data = await base64(blob)
  await grid.run('file.close', { force: true }).catch(() => {})
  return grid.run('file.open', { name, base64: data, quiet })
}

// 지금 내용. format = xlsx 또는 xlsm(매크로도 함께), leave = 입력하던 칸은 건드리지 않는다
export async function take(grid, format, leave) {
  const r = await grid.run('file.saveBytes', leave ? { format, drafts: 'leave', quiet: true } : { format })
  return { bytes: bytesOf(r.base64), doc: r.doc }
}
