// 엑셀 파일에서 보이는 시트의 칸 글을 뽑아 목록에 쓸 모양으로 줄인다 → { pages, items }. 파일 하나가 문서 한 건이다
import { strFromU8, unzipSync } from 'fflate'
import { describe } from './recog.js'
import { findBiz, findDate, findWon } from './facts.js'
import { readXls } from './xls.js'

const BIG = 300e6 // 압축을 풀었을 때 이보다 크면 읽지 않는다
const TEXT = 1e6 // 찾기에 쓰는 글은 여기까지

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m))
  .replace(/_x000D_/g, '').replace(/\r\n?/g, '\n')
const made = new Map()
const re = (key, src, flag) => made.get(key) || made.set(key, new RegExp(src, flag)).get(key)
const each = (xml, tag) => xml.matchAll(re('<' + tag, `<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g'))
const attr = (s, n) => plain(s.match(re(n, `(?:^|\\s)${n}="([^"]*)"`))?.[1] ?? '')
const part = (xml, tag) => [...each(xml, tag)][0]?.[2] || ''
const said = (xml) => [...each(xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''), 't')].map((m) => m[2] || '').join('')

// 칸의 숫자를 엑셀에서 보이는 것과 비슷하게 쓴다. code = 숫자 모양, id = 번호로만 적힌 기본 모양
export function shown(n, code, id, d1904) {
  const c = (code || '').split(';')[0]
  const bare = c.replace(/"[^"]*"|\[(?!h|m|s)[^\]]*\]|\\.|_.|\*./gi, '')
  const day = code ? /[yd]/i.test(bare) : (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 31) || (id >= 34 && id <= 36) || (id >= 50 && id <= 58)
  const time = code ? /[hs]/i.test(bare) && !/general/i.test(bare) : (id >= 18 && id <= 21) || id === 32 || id === 33 || (id >= 45 && id <= 47)
  if ((day || time) && n >= 0 && n < 2958466) {
    const t = new Date(Math.round((n + (d1904 ? 1462 : 0) - 25569) * 86400) * 1000)
    const hm = `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, '0')}`
    const ymd = `${t.getUTCFullYear()}.${t.getUTCMonth() + 1}.` + (!code || /d/i.test(bare) ? `${t.getUTCDate()}.` : '')
    return day ? ymd + (/h/i.test(bare) ? ' ' + hm : '') : hm
  }
  if (/%/.test(bare) || id === 9 || id === 10) return +(n * 100).toFixed(bare.match(/\.([0#]+)/)?.[1].length || (id === 10 ? 2 : 0)) + '%'
  const won = /원/.test(c) ? '원' : ''
  if (/[#0],[#0]/.test(bare) || (!code && (id === 3 || id === 4 || (id >= 37 && id <= 44)))) {
    const k = bare.match(/[#0](,+)(?![#0,])/)?.[1].length || 0 // 천 단위로 줄여 보이는 모양
    const d = bare.match(/\.([0#]+)/)?.[1].length || 0
    return (n / 1000 ** k).toLocaleString('ko-KR', { maximumFractionDigits: d }) + won
  }
  return String(+n.toPrecision(15)) + won
}

function styles(xml) {
  const codes = new Map([...each(part(xml, 'numFmts'), 'numFmt')].map((m) => [+attr(m[1], 'numFmtId'), attr(m[1], 'formatCode')]))
  const fonts = [...each(part(xml, 'fonts'), 'font')].map((m) => ({ size: +(m[2]?.match(/<sz\b[^>]*?val="([\d.]+)"/)?.[1] || 11), bold: /<b\s*\/>|<b\s+val="(1|true)"/.test(m[2] || '') }))
  return [...each(part(xml, 'cellXfs'), 'xf')].map((m) => {
    const id = +attr(m[1], 'numFmtId')
    return { id, code: codes.get(id), ...(fonts[+attr(m[1], 'fontId')] || { size: 11, bold: false }) }
  })
}

// 보이는 시트들 [{ name, rows: [[{ t: 글, size, bold, at: 'B3' }]] }]
function readXlsx(bytes) {
  let sum = 0
  const z = unzipSync(bytes, {
    filter: (f) => {
      if (!/\.(xml|rels)$/i.test(f.name) || /\/(drawings|charts|theme|pivotCache|media|externalLinks)\//i.test(f.name)) return false
      sum += f.originalSize
      if (sum > BIG) throw new Error('LATE')
      return true
    },
  })
  const get = (p) => {
    const b = z[p]
    delete z[p]
    const x = b ? strFromU8(b) : ''
    const pre = x.match(/<(\w+):(?:workbook|worksheet|sst|styleSheet)\b/)?.[1] // 이름 앞에 x: 같은 것을 붙이는 프로그램이 있다
    return pre ? x.replaceAll(`<${pre}:`, '<').replaceAll(`</${pre}:`, '</') : x
  }
  const from = (base, t) => (t.startsWith('/') ? t.slice(1) : base + t).replace(/[^/]+\/\.\.\//g, '')
  const rels = (p) => [...each(get(p), 'Relationship')].map((m) => ({ id: attr(m[1], 'Id'), type: attr(m[1], 'Type'), to: attr(m[1], 'Target') }))
  const book = from('', rels('_rels/.rels').find((r) => r.type.endsWith('/officeDocument'))?.to || 'xl/workbook.xml')
  const base = book.slice(0, book.lastIndexOf('/') + 1)
  const wb = get(book)
  if (!wb.includes('<sheet')) throw new Error('지원하지 않는 형식')
  const links = rels(base + '_rels/' + book.slice(base.length) + '.rels')
  const at = (type) => from(base, links.find((r) => r.type.endsWith('/' + type))?.to || '-')
  const sst = [...each(get(at('sharedStrings')), 'si')].map((m) => m[2] || '')
  const st = styles(get(at('styles')))
  const d1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb)
  let room = TEXT
  return [...each(part(wb, 'sheets'), 'sheet')].filter((m) => !/hidden/i.test(attr(m[1], 'state'))).map((m) => {
    const rid = m[1].match(/\w+:id="([^"]*)"/)?.[1]
    const rows = []
    const xml = room > 0 ? get(from(base, links.find((r) => r.id === rid)?.to || '-')) : ''
    for (const r of each(xml, 'row')) {
      const row = []
      for (const c of each(r[2] || '', 'c')) {
        if (!c[2]) continue
        const type = attr(c[1], 't')
        const s = st[+attr(c[1], 's')] || { id: 0, size: 11, bold: false }
        const v = type === 'inlineStr' ? '' : part(c[2], 'v')
        if (type === 'e' || (!v && type !== 'inlineStr')) continue
        const t = (type === 'inlineStr' ? plain(said(c[2])) : type === 's' ? plain(said(sst[+v] || '')) : type === 'str' || type === 'd' ? plain(v)
          : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : Number.isFinite(+v) ? shown(+v, s.code, s.id, d1904) : v).trim()
        if (t) row.push({ t, size: s.size, bold: s.bold, at: attr(c[1], 'r') })
        room -= t.length
      }
      if (row.length) rows.push(row)
      if (room < 0) break
    }
    return { name: attr(m[1], 'name'), rows }
  })
}

// 첫 시트의 맨 위 줄들을 recog.js 가 보는 덩어리로 바꾼다. 다른 칸보다 큰 글이 제목 후보다
function blocks(rows) {
  const top = rows.slice(0, 40)
  const n = new Map()
  rows.slice(0, 200).flat().forEach((c) => n.set(c.size, (n.get(c.size) || 0) + 1))
  const body = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 11
  const word = (c) => /[가-힣A-Za-z]/.test(c.t) && c.t.length <= 60
  const z = top.map((r) => {
    const c = r.filter((q) => word(q) && q.size >= Math.max(13, body * 1.2)).sort((a, b) => b.size - a.size)[0]
    return { x: r.map((q) => q.t), big: c ? [c.t.replace(/\s+/g, ' '), c.size] : null, tb: r.length > 1, pg: 1 }
  })
  const one = top[0]
  if (one?.length === 1 && one[0].bold && word(one[0]) && !z.slice(0, 8).some((q) => q.big)) z[0].big = [one[0].t.replace(/\s+/g, ' '), body]
  return z
}

export function sheetsOf(bytes) {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4B
  const cfb = bytes[0] === 0xD0 && bytes[1] === 0xCF
  if (!zip && !cfb) throw new Error('지원하지 않는 형식')
  return zip ? readXlsx(bytes) : readXls(bytes, shown, TEXT)
}

export function readExcel(bytes) {
  const sheets = sheetsOf(bytes)
  const rows = sheets.find((s) => s.rows.length)?.rows || []
  const z = blocks(rows)
  const lines = rows.slice(0, 60).filter((r) => r.length <= 6).flatMap((r) => r.map((c) => c.t))
  const unit = z.some((r) => r.x.some((t) => /단\s*위\s*[:：]?\s*(천|만|백만|억)/.test(t)))
  const sums = unit ? [] : rows.map((r) => (r.length > 1 ? findWon(r.map((c) => c.t)) : 0)).filter(Boolean)
  return {
    pages: sheets.length,
    items: [{
      n: 1, of: 1, pg: 1, at: null, ...describe(z),
      date: findDate(lines, true), // 대장에는 날짜가 많아, 작성일처럼 이름이 붙은 것만 본다
      biz: findBiz(lines),
      won: sums[0] || 0,
      text: sheets.flatMap((s) => [s.name, ...s.rows.flatMap((r) => r.map((c) => c.t))]).join('\n').slice(0, TEXT),
    }],
  }
}
