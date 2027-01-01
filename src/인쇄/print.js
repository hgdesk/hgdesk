// 문서를 브라우저 인쇄 창으로 보낸다. 편집기를 거치지 않고 같은 엔진으로 쪽 그림을 만든다
import { toHtml } from '../마크다운/html.js'
import { desk } from '../새로쓰기/desk.js'

const LIMIT = 120000 // 쪽이 많은 문서
const mm = (px) => Math.round(px * 254 / 96) / 10

// 보이지 않는 종이 틀을 만들어 fill(틀의 문서)로 채우고 인쇄 창을 띄운다. head = 틀에 먼저 넣을 것
async function paper(fill, name, onReady, head = '') {
  const f = document.createElement('iframe')
  f.className = 'paper'
  f.title = '인쇄'
  f.sandbox = 'allow-same-origin allow-modals' // 문서 속의 것이 앱에서 돌지 못하게
  f.srcdoc = `<!doctype html><html lang="ko"><head>${head}</head><body></body></html>`
  const ready = new Promise((r) => { f.onload = r })
  document.body.append(f)
  const title = document.title
  try {
    await ready
    const d = f.contentDocument
    fill(d)
    await d.fonts.ready
    await Promise.all([...d.body.children].flatMap((p) => [...(p.shadowRoot?.querySelectorAll('image') || [])]).map((i) => i.decode?.().catch(() => {})))
    document.title = name // PDF 로 저장할 때 파일 이름이 된다
    onReady?.()
    f.contentWindow.print()
  } finally {
    document.title = title
    f.remove()
  }
}

export async function printPages({ bytes, n = 1, of = 1, name }, onReady) {
  const { svgs } = await desk('print', { buf: bytes.slice().buffer, n, of }, LIMIT)
  await paper((d) => {
    const sizes = new Map() // 가로 쪽이 섞여 있어도 쪽마다 제 종이 크기로
    for (const s of svgs) {
      const page = d.createElement('div')
      page.attachShadow({ mode: 'open' }).innerHTML = s // 쪽마다 따로 두어 그림 속 이름이 겹치지 않게
      const svg = page.shadowRoot.querySelector('svg')
      const w = mm(svg.width.baseVal.value)
      const h = mm(svg.height.baseVal.value)
      if (!sizes.has(w + 'x' + h)) sizes.set(w + 'x' + h, { id: 'p' + sizes.size, w, h })
      page.className = sizes.get(w + 'x' + h).id
      svg.style.cssText = 'display:block;width:100%;height:100%'
      d.body.append(page)
    }
    const css = d.createElement('style')
    css.textContent = 'body{margin:0}div{overflow:hidden;break-after:page}div:last-child{break-after:auto}'
      + [...sizes.values()].map(({ id, w, h }) => `@page ${id}{size:${w}mm ${h}mm;margin:0}.${id}{page:${id};width:${w}mm;height:${h}mm}`).join('')
    d.head.append(css)
  }, name, onReady)
  return svgs.length
}

// PDF 는 크롬이 파일 그대로 인쇄한다. 인쇄 창을 연 뒤에도 파일을 읽으므로, 틀은 다음에 인쇄할 때 치운다
let clear = () => {}
export async function printPdf(bytes, onReady) {
  clear()
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const f = document.createElement('iframe')
  f.className = 'paper'
  f.title = '인쇄'
  f.src = url
  clear = () => { f.remove(); URL.revokeObjectURL(url) }
  const ready = new Promise((r) => { f.onload = r })
  document.body.append(f)
  await ready
  onReady?.()
  f.contentWindow.print()
}

// md 는 화면에 보이는 모양(style.css 의 .md) 그대로 A4 에 찍는다
export function printMd(text, name, onReady) {
  const font = document.querySelector('link[rel=stylesheet][href*=pretendard]')?.outerHTML || ''
  return paper((d) => {
    const css = d.createElement('style')
    css.textContent = '@page{size:A4;margin:18mm}body{margin:0}'
      + [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules] } catch { return [] } }).filter((r) => r.selectorText?.startsWith('.md ') || r.selectorText === '.md').map((r) => r.cssText).join('')
    d.head.append(css)
    const m = d.createElement('div')
    m.className = 'md'
    m.innerHTML = toHtml(text)
    d.body.append(m)
  }, name, onReady, font)
}
