// 입장 화면: 하얀 책상들이 왼쪽에서 오른쪽으로 천천히 흐르고, 앱이 준비되면 한가운데 책상의 모니터로 들어간다
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SOURCE_URL } from '../config.js'
import { DESKS, DOWN, H, UP } from './desks.js'

const SIZE = .5 // 책상 크기
const GAP = 74, SPEED = 26, ZOOM = 1900 // 책상 사이, 1초에 가는 거리, 들어가는 시간(ms)
const LOOP = DESKS.reduce((a, d) => a + d.w + GAP, 0) // 책상 여덟이 한 바퀴 도는 길이
const ROW = [0, 1, 2].flatMap((r) => DESKS.map((d, i) => ({ d, x: r * LOOP + DESKS.slice(0, i).reduce((a, b) => a + b.w + GAP, 0) }))) // 세 벌을 이어 빈틈이 없게
const ART = ROW.map(({ d }) => `<svg width="${d.w}" height="${H}" viewBox="0 ${-UP} ${d.w} ${H}">${d.svg}</svg>`).join('')
const ease = (x) => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2

// say = 설명 자리에 둘 것(없으면 PC 의 설명), foot = 단추 자리에 둘 것, into = 들어간다(뒤에 놓인 앱이 모니터 속에서 커져 나온다), onIn = 다 들어갔을 때
export default function Entrance({ say, foot, into, onIn }) {
  const box = useRef(null)
  const start = useRef(null)
  const done = useRef(onIn)
  const [going, setGoing] = useState(false)
  useEffect(() => { done.current = onIn })
  useLayoutEffect(() => {
    const el = box.current
    const [cam, say, foot] = ['.cam', '.enter-say', '.enter-go'].map((q) => el.querySelector(q))
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let off = 0, last = performance.now(), hit = null, slide, t0, id, app
    // 설명과 단추 사이 한가운데에 책상 줄을 놓는다. k = 책상 크기, base = 책상 바닥
    const size = () => {
      const w = el.clientWidth, h = el.clientHeight, u = say.getBoundingClientRect().bottom, d = foot.getBoundingClientRect().top
      const k = Math.min(1.35, h / 860, (d - u - 24) / 330) * SIZE
      return { w, h, k, base: (u + d) / 2 + 156 * k }
    }
    // c = 책상 가운데가 놓일 곳, s = 가운데에 가까울수록 조금 크게
    const place = (o, { w, k }) => {
      const x = ((o.x + off) % (LOOP * 3) + LOOP * 3) % (LOOP * 3) - LOOP * 1.5
      const c = (x + o.d.w / 2) * k + w / 2
      return { d: o.d, c, s: 1 + .16 * Math.exp(-(((c - w / 2) / (230 * k)) ** 2)) }
    }
    const draw = (t) => {
      const z = size(), { w, h, k, base } = z
      const at = ROW.map((o) => place(o, z))
      at.forEach((o, i) => { cam.children[i].style.transform = `translate(${o.c - o.d.w / 2}px,${base - H}px) scale(${o.s * k})` })
      if (hit === null) return
      // 가운데 책상의 모니터가 창에 꽉 찰 때까지 다가간다
      const { d, c, s: big } = at[hit], [mx, my, mw, mh] = d.mon, q = big * k
      const cx = c + (mx + mw / 2 - d.w / 2) * q, cy = base - (DOWN - my - mh / 2) * q
      const full = Math.max(w / (mw * q), h / (mh * q)) * 1.004, s = full ** t, a = (s - 1) / (full - 1)
      const X = cx + (w / 2 - cx) * a, Y = cy + (h / 2 - cy) * a, W2 = (mw / 2 + 1) * q * s, H2 = (mh / 2 + 1) * q * s
      cam.style.transform = `translate(${X - s * cx}px,${Y - s * cy}px) scale(${s})`
      // 모니터가 보이는 만큼만 앱을 그린다(하얀 테두리 안쪽으로 1 넉넉히)
      const l = Math.max(0, X - W2), r = Math.min(w, X + W2), u = Math.max(0, Y - H2), b = Math.min(h, Y + H2), g = Math.max((r - l) / w, (b - u) / h)
      const x = (l + r - w * g) / 2, y = (u + b - h * g) / 2
      Object.assign(app.style, {
        position: 'relative', zIndex: 41, background: '#fff', transformOrigin: '0 0', opacity: Math.min(1, Math.max(0, (t - .3) / .3)),
        transform: `translate(${x}px,${y}px) scale(${g})`,
        clipPath: `inset(${(u - y) / g}px ${w - (r - x) / g}px ${h - (b - y) / g}px ${(l - x) / g}px)`,
      })
    }
    const tick = (now) => {
      const dt = Math.min(50, now - last)
      last = now
      const p = hit === null ? 0 : Math.min(1, (now - t0) / ZOOM)
      if (hit === null) off += still ? 0 : SPEED * dt / 1000
      else off = slide[0] + slide[1] * ease(Math.min(1, p * 1.6)) // 다가가는 동안 책상도 가운데로 와서 선다
      draw(ease(p))
      if (p === 1) done.current()
      else id = requestAnimationFrame(tick)
    }
    start.current = () => {
      if (still) return done.current()
      app = document.querySelector('.app')
      app.inert = true
      const z = size(), far = ROW.map((o) => Math.abs(place(o, z).c - z.w / 2))
      hit = far.indexOf(Math.min(...far))
      slide = [off, (z.w / 2 - place(ROW[hit], z).c) / z.k]
      t0 = performance.now()
      draw(0)
      setGoing(true)
    }
    id = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(id)
      if (app) { app.style.cssText = ''; app.inert = false }
    }
  }, [])
  useLayoutEffect(() => { if (into) start.current() }, [into])
  return (
    <div className={'enter' + (into ? ' into' : '') + (going ? ' going' : '')} ref={box}>
      <div className="enter-row" aria-hidden="true"><div className="cam" dangerouslySetInnerHTML={{ __html: ART }} /></div>
      <header><span><img src="/favicon.svg" alt="" />한결데스크</span><nav><a href={SOURCE_URL} target="_blank" rel="noreferrer">소스</a><a href="/privacy" target="_blank">개인정보 처리방침</a></nav></header>
      <main>
        <div className="enter-say">{say || <><h1>모든 파일을 브라우저 하나에서</h1><p>한글(hwp, hwpx), 엑셀(xls, xlsx), 워드(doc, docx), PDF, md를 한곳에서 열어 보고 바로 고칩니다.</p><p>문서에 초대해 실시간으로 공동작업하세요.</p></>}</div>
        <div className="enter-go">{foot}</div>
      </main>
    </div>
  )
}
