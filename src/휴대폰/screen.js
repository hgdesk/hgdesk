// 휴대폰 화면 맞추기. 문서는 PC 에서 보는 크기로 그려 통째로 줄여 보이고, 벌려 키우는 것은 편집기마다 스스로 한다(원격 데스크톱처럼)
import { useEffect } from 'react'

const WIDE = 900 // 줄이기 전 문서 화면의 너비. style.css 의 .pc 와 같아야 한다

export function useScreen(tab) {
  useEffect(() => {
    const v = window.visualViewport
    const css = document.documentElement.style
    const fit = () => {
      css.setProperty('--vh', v.height * v.scale + 'px') // 자판이 올라오면 남은 높이에 맞춘다
      css.setProperty('--pc', Math.min(1, document.documentElement.clientWidth / WIDE))
      if (v.scale < 1.01) window.scrollTo(0, 0)
    }
    fit()
    v.addEventListener('resize', fit)
    return () => v.removeEventListener('resize', fit)
  }, [])
  // 대화 글을 키워 보다가 탭을 바꾸면 제 크기로 되돌린다. 문서 탭에서는 브라우저가 화면을 통째로 키우지 않는다(.work)
  useEffect(() => {
    const meta = document.querySelector('meta[name=viewport]')
    const was = meta.content
    meta.content = was + ', maximum-scale=1'
    const back = () => { meta.content = was }
    const t = setTimeout(back, 300)
    return () => { clearTimeout(t); back() }
  }, [tab])
}
