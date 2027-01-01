// pdf.js 의 보기 화면을 우리 칸에 띄운다
import * as pdfjs from 'pdfjs-dist'
import 'pdfjs-dist/web/pdf_viewer.css'

globalThis.pdfjsLib = pdfjs // 보기 화면 부품이 여기서 찾는다
const { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer, TextLayerBuilder, GenericL10n } = await import('pdfjs-dist/web/pdf_viewer.mjs')
export { TextLayerBuilder } // 표시할 때 글을 고르는 층

// 메모의 그림. 자기 그림이 있는 메모(NoIcon)는 쪽 그림에 이미 있어 style.css 에서 감춘다
const MEMO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M1 1h18v13H9.5L4 18.5V14H1z" fill="#FFC93C" stroke="#D69E00"/><path d="M4.5 5h11M4.5 8h11M4.5 11H11" stroke="#4A3600" stroke-width="1.4"/></svg>') + '#'

// container = 스크롤하는 칸, tell({ page, of, zoom }) = 보는 자리가 바뀔 때
export function show(container, pdf, tell) {
  const eventBus = new EventBus()
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer' })
  const findController = new PDFFindController({ eventBus, linkService })
  const l10n = new GenericL10n('ko') // 메모 날짜와 쪽 이름. index.html 이 가리키는 public/pdf-ko.ftl 을 읽는다
  const viewer = new PDFViewer({ container, eventBus, linkService, findController, annotationMode: pdfjs.AnnotationMode.ENABLE, annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE, imageResourcesPath: MEMO, l10n })
  l10n.translate(container)
  linkService.setViewer(viewer)
  const say = () => tell({ page: viewer.currentPageNumber, of: pdf.numPages, zoom: Math.round(viewer.currentScale * 100) })
  const fit = () => { viewer.currentScaleValue = 'auto' }
  let ready = false
  let next = null
  const seek = (words) => {
    if (!ready) { next = words; return }
    eventBus.dispatch('find', { source: null, type: '', query: words, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: false, matchDiacritics: false })
  }
  eventBus.on('pagesinit', () => {
    if (!container.isConnected) return // 여는 중에 다른 문서로 갔다
    fit()
    ready = true
    if (next?.length) seek(next)
    say()
  })
  eventBus.on('pagechanging', say)
  eventBus.on('scalechanging', say)
  // 창 크기가 바뀌면 맞춘 폭을 다시 맞춘다
  const size = new ResizeObserver(() => {
    if (!ready || !container.clientWidth) return // 화면에서 빠지는 중
    const how = viewer.currentScaleValue
    if (Number.isNaN(+how)) viewer.currentScaleValue = how
    viewer.update()
  })
  size.observe(container)
  const zoom = (d) => (d > 0 ? viewer.increaseScale() : viewer.decreaseScale())
  const wheel = (e) => {
    if (!e.ctrlKey) return
    e.preventDefault()
    zoom(-e.deltaY)
  }
  container.addEventListener('wheel', wheel, { passive: false })
  viewer.setDocument(pdf)
  linkService.setDocument(pdf)
  return {
    seek, zoom,
    fit: () => { viewer.currentScaleValue = 'page-width' },
    // 막 켜던 중에 닫으면 오류가 나므로, 첫 준비와 뒤에서 읽던 쪽들이 끝난 뒤에 놓아준다
    close: async () => {
      size.disconnect()
      container.removeEventListener('wheel', wheel)
      await Promise.allSettled([pdf.getPage(1), pdf.getOptionalContentConfig()])
      await Promise.race([Promise.allSettled([viewer.pagesPromise]), new Promise((r) => { setTimeout(r, 10000) })])
      viewer.setDocument(null)
      linkService.setDocument(null)
      l10n.destroy()
    },
  }
}
