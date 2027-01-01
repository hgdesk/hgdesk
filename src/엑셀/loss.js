// 엑셀 프로그램(GridCraft)이 열었다 저장하기만 해도 달라지는 것을 찾는다. 원본과 그대로 다시 저장한 것을 견준다
// 결과: [{ sheet: 시트 이름 또는 '', what: 무엇, n: 몇 곳, ids: 어디(점검할 때만 본다) }]
import { looks, said, yes } from './look.js'
import { attrs, cut, deep, inner, kid, kids, open, plain, rowsOf, tree } from './parts.js'

const TORN = '첫 칸 없음' // 이어진 수식의 첫 칸이 없어져 깨진 것
const spots = (s) => s.trim().split(/\s+/).map((x) => x.replace(/^(\$?[A-Z]+\$?\d+):\1$/, '$1')).sort().join(' ') // B6:B6 은 B6 과 같다
const near = (a, b, d) => Math.abs((+a || 0) - (+b || 0)) <= d
const code = (s) => s.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((x, i) => (i % 2 ? x : x.replace(/\s+/g, '').replace(/_xlfn\.|_xlws\.|_xlpm\./g, '').toUpperCase())).join('').replace(/^=/, '')
// 이름·속성·글을 순서 있는 글로. 뜻 없는 것(uid, 번호)은 뺀다
const flat = (e, skip = /^$/) => `${e.n}(${Object.entries(e.a).filter(([k, v]) => !/^:?uid$/.test(k) && !skip.test(k) && v !== '').sort().map(([k, v]) => `${k}=${v === 'true' ? 1 : v === 'false' ? 0 : v}`)})[${e.c.filter((x) => x.n !== 'extLst').map((x) => flat(x, skip))}]${e.t}`
const pick = (e, names, std = {}) => names.map((n) => (e?.a[n] ?? std[n] ?? '')).map((v) => (v === 'true' ? '1' : v === 'false' ? '0' : v)).map((v, i) => (v === (std[names[i]] ?? '0') ? '' : v)).join(',')

// 부품의 종류. 세어서 견줄 것만
const KIND = [[/\/(slicers|slicerCaches)\//, '슬라이서'], [/\/(timelines|timelineCaches)\//, '시간 표시 막대'], [/\/threadedComments\//, '댓글'], [/\/externalLinks\/[^/]+\.xml$/, '다른 파일 연결'], [/\/embeddings\//, '넣은 개체'],
  [/\/(connections\.xml|queryTables\/|model\/)/, '바깥 자료 연결'], [/vbaProject\.bin$/, '매크로'], [/vbaProjectSignature\w*\.bin$/, '매크로 서명'], [/\/(ctrlProps|activeX)\/[^/]+\.xml$/, '양식 버튼'], [/\/diagrams\/data/, '스마트아트'], [/\/(chartsheets|dialogsheets|macrosheets)\/[^/]+\.xml$/, '특수 시트'], [/\/(media)\//, ''], [/^docProps\/custom\.xml$/, '문서 속성']]
// 따로 견주거나, 없어도 되는 부품. 여기에도 KIND 에도 없는 것이 사라지면 「그 밖의 내용」으로 알린다
const CORE = /\/$|\.rels$|\.vml$|^\[Content_Types\]|^docProps\/|\/(?:sharedStrings|styles|metadata|calcChain|comments\d*)\.xml$|\/(?:worksheets|theme|drawings|media|charts|tables|persons|comments|pivotTables|pivotCache|printerSettings|diagrams)\//

function sheetFacts(b, s, put) {
  const xml = b.get(s.path)
  const look = b.look
  const w = cut(xml)
  if (!w) return
  const top = tree(w.head + '<x/>' + w.tail)
  const rels = b.rels(s.path)
  put('시트', '보임', s.state)
  const pr = kid(top, 'sheetPr')
  put('시트 탭 색', '', kid(pr, 'tabColor') ? look.color(kid(pr, 'tabColor')) : '')
  put('묶기', '방향', pick(kid(pr, 'outlinePr'), ['summaryBelow', 'summaryRight'], { summaryBelow: '1', summaryRight: '1' }))
  const f = kid(top, 'sheetFormatPr')?.a || {}
  put('줄 높이', '기본', +(f.defaultRowHeight || 15), 0.4)
  put('줄 높이', '숨김', yes(f.zeroHeight) ? '1' : '')
  put('열 너비', '기본', +(f.defaultColWidth || (+(f.baseColWidth || 8) + 0.6)), 0.7)
  const v = kid(top, 'sheetViews', 'sheetView')
  put('보기', '', pick(v, ['showGridLines', 'showZeros', 'showRowColHeaders', 'rightToLeft', 'showFormulas', 'view', 'zoomScale'], { showGridLines: '1', showZeros: '1', showRowColHeaders: '1', view: 'normal', zoomScale: '100' }))
  const pane = kid(v, 'pane')
  put('틀 고정', '', pane ? ['xSplit', 'ySplit', 'state'].map((n) => pane.a[n] || '').join(',').replace('frozenSplit', 'frozen') : '')
  // 열: 같은 것이 이어지는 자리마다
  const cols = []
  for (const c of kids(kid(top, 'cols'), 'col')) for (let i = +c.a.min; i <= Math.min(+c.a.max, 700); i++) cols[i] = [yes(c.a.hidden) ? 'h' : +(c.a.width || 0), +c.a.outlineLevel || 0, look.key(c.a.style)]
  cols.forEach((c, i) => { put('열 너비', i, c[0], 0.2); put('묶기', '열' + i, c[1]); put('칸 서식', '열' + i, c[2] === b.std ? '' : c[2]) })
  // 칸. 한꺼번에 적힌 수식은 첫 칸에만 글이 있다. 첫 칸이 없으면 깨진 수식이다
  const heads = new Set([...w.data.matchAll(/<f\b([^>]*[^/>])>[^<]/g)].map((m) => attrs(m[1])).filter((g) => g.t === 'shared').map((g) => g.si))
  for (const r of rowsOf(w.data)) {
    const a = attrs(r.a)
    if (a.ht) put('줄 높이', r.r, +a.ht, 0.4)
    put('줄 높이', '숨김' + r.r, yes(a.hidden) ? 'h' : '')
    put('묶기', '줄' + r.r, +a.outlineLevel || 0)
    if (yes(a.customFormat)) put('칸 서식', '줄' + r.r, look.key(a.s))
    for (const c of r.cells) {
      const q = attrs(c.a)
      const key = look.key(q.s)
      put('칸 서식', c.ref, key === b.std ? '' : key)
      if (yes(look.xfs[+q.s]?.a.quotePrefix)) put('글자 표시(\')', c.ref, 1)
      if (!c.in) continue
      const fx = inner(c.in, 'f')
      const val = plain(inner(c.in, 'v')?.[2] ?? '')
      if (fx) {
        const g = attrs(fx[1])
        const kin = g.t === 'shared' && !fx[2]
        put('수식', c.ref, kin ? (heads.has(g.si) ? null : TORN) : code(plain(fx[2] || '')) + (g.t === 'array' && g.ref !== c.ref ? ' ' + g.ref : '') + (g.t === 'dataTable' ? 'data' : ''))
        if (q.t !== 'e' && val !== '') put('계산한 값', c.ref, 'ok')
      } else if (q.t === 's' || q.t === 'inlineStr') {
        const e = q.t === 's' ? b.words(+val) : said(tree(c.in.match(/<is\b[\s\S]*<\/is>/)?.[0] || '<is/>'), look)
        put('글', c.ref, e.t.replace(/\r\n?|_x000D_\n?/g, '\n'))
        if (e.rich) put('글자 일부 서식', c.ref, e.rich)
      } else if (val !== '') put('글', c.ref, q.t === 'str' || q.t === 'e' || q.t === 'd' ? val : q.t === 'b' ? 'b' + val : String(+(+val).toPrecision(15)))
    }
  }
  for (const m of kids(kid(top, 'mergeCells'), 'mergeCell')) if (m.a.ref.includes(':')) put('합친 칸', m.a.ref, 1)
  // 조건부 서식: 옛 자리와 새 자리(extLst)를 함께
  const rule = (area, r) => {
    const id = r.a.dxfId ? look.dxf(r.a.dxfId) : ''
    if (r.a.type === 'iconSet') kid(r, 'iconSet').a.iconSet ||= '3TrafficLights1'
    const skip = /^(priority|dxfId|:?id|percent|rank|aboveAverage|equalAverage|stopIfTrue|activePresent|pivot)$/
    put('조건부 서식', spots(area) + '/' + r.a.type + '/' + kids(r, 'formula').map((x) => code(x.t)).join(';'), id + pick(r, ['percent', 'rank', 'aboveAverage', 'equalAverage', 'stopIfTrue', 'operator', 'timePeriod', 'text', 'bottom', 'stdDev'], { aboveAverage: '1' }) + r.c.filter((x) => !['formula', 'extLst'].includes(x.n)).map((x) => flat(x, skip)))
  }
  for (const c of kids(top, 'conditionalFormatting')) kids(c, 'cfRule').forEach((r) => rule(c.a.sqref, r))
  const ext = kid(top, 'extLst')
  for (const c of deep(ext, 'conditionalFormatting')) put('조건부 서식', 'x' + (kid(c, 'sqref')?.t || ''), kids(c, 'cfRule').map((r) => r.a.type + (kid(r, 'dataBar') ? flat(kid(r, 'dataBar')) : '')).join())
  const dv = (area, d, q) => put('고르기 목록', spots(area), pick(d, ['type', 'operator', 'allowBlank', 'showDropDown', 'showInputMessage', 'showErrorMessage', 'errorStyle', 'errorTitle', 'error', 'promptTitle', 'prompt'], { type: 'none', operator: 'between', errorStyle: 'stop' }) + code(q('formula1')) + '/' + code(q('formula2')))
  for (const d of kids(kid(top, 'dataValidations'), 'dataValidation')) dv(d.a.sqref, d, (n) => kid(d, n)?.t || '')
  for (const d of deep(ext, 'dataValidation')) dv(kid(d, 'sqref')?.t || '', d, (n) => kid(d, n, 'f')?.t || '')
  for (const g of deep(ext, 'sparkline')) put('작은 차트', kid(g, 'sqref')?.t || '', code(kid(g, 'f')?.t || ''))
  for (const h of kids(kid(top, 'hyperlinks'), 'hyperlink')) put('링크', h.a.ref, `${rels[h.a[':id']]?.to || ''}#${(h.a.location || '').replace(/^#/, '')} ${h.a.tooltip || ''}`.replace(/\/(?=#)/, ''))
  const af = kid(top, 'autoFilter')
  put('필터', '', af ? flat(af) : '')
  const lock = kid(top, 'sheetProtection')
  put('시트 보호', '', lock && yes(lock.a.sheet) ? flat(lock) : '')
  for (const p of kids(kid(top, 'protectedRanges'), 'protectedRange')) put('시트 보호', p.a.sqref, p.a.name)
  // 인쇄
  const fit = yes(kid(pr, 'pageSetUpPr')?.a.fitToPage)
  put('인쇄 설정', '맞춤', fit ? 1 : 0)
  put('인쇄 설정', '모양', pick(kid(top, 'printOptions'), ['horizontalCentered', 'verticalCentered', 'headings', 'gridLines']))
  const ps = kid(top, 'pageSetup')
  put('인쇄 설정', '종이', pick(ps, ['paperSize', 'orientation', 'blackAndWhite', 'draft', 'cellComments', 'errors', 'pageOrder', ...(fit ? ['fitToWidth', 'fitToHeight'] : ['scale']), ...(yes(ps?.a.useFirstPageNumber) ? ['firstPageNumber'] : [])], { paperSize: '1', orientation: 'portrait', cellComments: 'none', errors: 'displayed', pageOrder: 'downThenOver', scale: '100', fitToWidth: '1', fitToHeight: '1' }).replace('default', ''))
  const pm = kid(top, 'pageMargins')?.a || {}
  for (const [n, d] of [['left', 0.7], ['right', 0.7], ['top', 0.75], ['bottom', 0.75], ['header', 0.3], ['footer', 0.3]]) put('인쇄 설정', n, +(pm[n] ?? d), 0.02)
  const hf = kid(top, 'headerFooter')
  put('머리글과 바닥글', '', hf ? pick(hf, ['differentOddEven', 'differentFirst', 'scaleWithDoc', 'alignWithMargins'], { scaleWithDoc: '1', alignWithMargins: '1' }).replace(/^,,,$/, '') + hf.c.filter((x) => x.t).map((x) => x.n + x.t).join() : '')
  for (const n of ['rowBreaks', 'colBreaks']) put('쪽 나누기', n, kids(kid(top, n), 'brk').filter((x) => +x.a.id).map((x) => x.a.id).join())
  // 그림·도형·차트·메모·표
  const pic = kid(top, 'drawing') && rels[kid(top, 'drawing').a[':id']]?.to
  if (pic) drawingFacts(b, pic, put)
  if (kid(top, 'picture')) put('시트 배경 그림', '', 1)
  if (kid(top, 'legacyDrawingHF')) put('머리글과 바닥글', '그림', 1)
  put('넣은 개체', '', deep(top, 'oleObject').length)
  put('양식 버튼', '', new Set(deep(top, 'control').map((x) => x.a.name || x.a.shapeId)).size)
  for (const l of Object.values(rels)) {
    if (l.type === 'comments') {
      const c = tree(b.get(l.to))
      for (const e of kids(kid(c, 'commentList'), 'comment')) put('메모', e.a.ref, said(kid(e, 'text'), look).t.trim())
    }
    if (l.type === 'table') {
      const t = tree(b.get(l.to))
      put('표', t.a.displayName, pick(t, ['ref', 'totalsRowCount', 'headerRowCount'], { headerRowCount: '1' }) + flat(kid(t, 'tableStyleInfo') || tree('<x/>')) + deep(t, 'tableColumn').map((x) => `${x.a.name}/${x.a.totalsRowFunction || ''}${x.a.totalsRowLabel || ''}${code(kid(x, 'calculatedColumnFormula')?.t || '')}`) + (kid(t, 'autoFilter') ? flat(kid(t, 'autoFilter')) : ''))
    }
    if (l.type === 'pivotTable') {
      const t = tree(b.get(l.to))
      put('피벗 테이블', t.a.name, kid(t, 'location')?.a.ref + pick(t, ['rowGrandTotals', 'colGrandTotals', 'compact'], { rowGrandTotals: '1', colGrandTotals: '1', compact: '1' }) + (kid(t, 'pivotTableStyleInfo')?.a.name || '') + ['rowFields', 'colFields', 'pageFields', 'dataFields'].map((n) => kid(t, n)?.c.map((x) => `${x.a.x ?? x.a.fld}${x.a.name || ''}${x.a.subtotal || ''}`).join() || ''))
    }
  }
}

const STAY = /^(id|:embed|:link|:id|:dm|:lo|:qs|:cs|macro|textlink|spid|:pict)$/
function drawingFacts(b, path, put) {
  const rels = b.rels(path)
  const seen = {}
  const media = (e) => deep(e, 'blip').map((x) => b.size(rels[x.a[':embed']]?.to)).join()
  for (const w of tree(b.get(path)).c) {
    const obj = w.c.find((x) => !['from', 'to', 'ext', 'pos', 'clientData', 'extLst'].includes(x.n))
    if (!obj || (([w.n, obj.n].includes('AlternateContent') || deep(obj, 'compatExt').length) && deep(obj, 'cNvPr')[0]?.a.hidden === '1')) continue // 숨은 것은 양식 버튼의 자리
    const name = deep(obj, 'cNvPr')[0]?.a.name || ''
    const ch = deep(obj, 'chart').find((x) => x.a[':id'])
    const what = ch ? '차트' : obj.n === 'pic' ? '그림' : '도형'
    const id = `${name}#${seen[name] = (seen[name] || 0) + 1}`
    const spot = (n) => (kid(w, n) ? ['col', 'row'].map((k) => kid(w, n, k)?.t).join() + ['colOff', 'rowOff'].map((k) => ',' + Math.round((+kid(w, n, k)?.t || 0) / 30000)).join('') : '')
    put(what, id + ' 자리', spot('from').split(',').slice(0, 2).join())
    if (ch) {
      const at = rels[ch.a[':id']]?.to
      put(what, id, flat(tree(b.get(at).replace(/<c:(num|str|multiLvlStr)Cache>[\s\S]*?<\/c:\1Cache>/g, '')), /^(:id)$/))
    } else put(what, id, flat(obj, STAY) + media(obj))
  }
}

function bookFacts(b, put) {
  const names = b.sheets.map((s) => s.name)
  put('시트', '순서', names.join('/'))
  const all = kids(kid(b.wb, 'sheets'), 'sheet').map((s) => s.a.name)
  for (const d of kids(kid(b.wb, 'definedNames'), 'definedName')) if (!/^_xlnm\._FilterDatabase$|^_xlchart/.test(d.a.name)) put(d.a.name.startsWith('_xlnm.Print') ? '인쇄 설정' : '이름', `${d.a.name}@${d.a.localSheetId ? all[+d.a.localSheetId] : ''}`, code(d.t).replaceAll("'", '') + (yes(d.a.hidden) ? ' h' : ''))
  put('계산 방식', '', pick(kid(b.wb, 'calcPr'), ['calcMode', 'iterate', 'fullPrecision'], { calcMode: 'auto', fullPrecision: '1' }) + (yes(kid(b.wb, 'workbookPr')?.a.date1904) ? '1904' : ''))
  const p = kid(b.wb, 'workbookProtection')
  put('파일 보호', '', p && (yes(p.a.lockStructure) || yes(p.a.lockWindows)) ? flat(p) : '')
  put('파일 보호', '읽기', kid(b.wb, 'fileSharing') ? 1 : '')
  const n = {}
  for (const k of Object.keys(b.z)) { const t = KIND.find(([r]) => r.test(k))?.[1]; if (t) n[t] = (n[t] || 0) + 1; else if (t === undefined && !CORE.test(k) && k !== b.book) put('그 밖의 내용', k.replace(/\d+/g, '#'), 1) }
  for (const [k, v] of Object.entries(n)) put(k, '수', v)
}

export function facts(bytes) {
  const b = open(bytes)
  b.look = looks(tree(b.get(b.styles)))
  b.std = b.look.key(0)
  let sst = null
  const read = []
  b.words = (i) => { sst ??= [...b.get(b.sst).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => m[1] || ''); return read[i] ??= said(tree(`<si>${sst[i] || ''}</si>`), b.look) }
  b.size = (p) => b.z[p]?.length || 0
  const out = new Map()
  const put = (sheet) => (what, id, v, d) => out.set(`${sheet}\t${what}\t${id}`, d ? { v, d } : v)
  bookFacts(b, put(''))
  for (const s of b.sheets) sheetFacts(b, s, put(s.name))
  return out
}

const none = (v) => v === undefined || v === '' || v === 0 || v === '0'
export const same = (p, q) => p === q || (p === null && q !== TORN) || (none(p) && none(q)) || (!!p?.d && !!q?.d && near(p.v, q.v, p.d))

// a = 원본, b = 그대로 다시 저장한 것
export function lost(a, b) {
  const [x, y] = [facts(a), facts(b)]
  const out = new Map()
  for (const k of new Set([...x.keys(), ...y.keys()])) {
    const [p, q] = [x.get(k), y.get(k)]
    if (same(p, q)) continue
    const [sheet, what, id] = k.split('\t')
    if ((p?.d || q?.d) && !(p && q) && what === '줄 높이') continue // 높이를 적지 않은 줄은 글에 맞춘다
    if (what === '계산한 값' && none(p)) continue // 비어 있던 답을 채운 것
    const g = `${sheet}\t${what}`
    if (!out.has(g)) out.set(g, { sheet, what, n: 0, ids: [] })
    const e = out.get(g)
    e.n++
    if (e.ids.length < 5) e.ids.push([id, p?.v ?? p, q?.v ?? q])
  }
  return [...out.values()]
}
