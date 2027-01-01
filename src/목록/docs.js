// 읽은 파일들을 목록에 보일 문서(건)로 바꾼다. 화면은 여기서 만든 것만 쓴다
import { bare, isExcel, isHwp } from '../공통/kind.js'
import { FORM, key as titleKey } from '../읽기/recog.js'
import { forms } from './forms.js'

const DAY = 86400000
const toDate = ([y, m, d]) => new Date(y, m - 1, d).getTime()
// 전각 「１Ａ」를 「1A」로. 글자 수는 그대로라 자리가 밀리지 않는다
const half = (t) => t.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
export const flat = (t) => half(t).replace(/[\s,]/g, '').toLowerCase()
// 수정한 날짜 ['2026-12-28', '오전 10:41']
export function stamp(ms) {
  const d = new Date(ms)
  const two = (n) => String(n).padStart(2, '0')
  return [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}:${two(d.getMinutes())}`]
}
export const won = (n) => n.toLocaleString('ko-KR')

export function makeDocs(files, folders) {
  const names = new Map(folders.map((f) => [f.id, f.name]))
  const docs = []
  const bad = []
  for (const f of files.values()) {
    if (!names.has(f.fid)) continue
    const path = [names.get(f.fid), ...f.dir]
    if (f.bad) {
      bad.push({ key: f.key, name: f.name, path, why: f.bad })
      continue
    }
    const m = new Date(f.mtime)
    const saved = [m.getFullYear(), m.getMonth() + 1, m.getDate()]
    const own = f.items.map((x) => (x.date && toDate(x.date) <= f.mtime + 400 * DAY ? x.date : null))
    // 모아 둔 파일은 고친 날이 다 같으므로, 가장 늦은 건만 고친 날로 치고 나머지는 문서 날짜로 줄 세운다
    let top = f.items.length - 1
    own.forEach((d, i) => { if (d && (!own[top] || toDate(d) > toDate(own[top]))) top = i })
    let prev = null
    f.items.forEach((x, i) => {
      prev = own[i] || prev
      const day = own[i] || (x.of === 1 ? saved : prev)
      const base = bare(f.name)
      const title = x.title || base
      const excel = isExcel(f.name)
      const sub = x.sub || (!isHwp(f.name) && title !== base ? base : '') // 엑셀·워드·md·PDF 는 제목이 다 같은 일이 많아 파일 이름을 함께 보인다
      const plain = FORM.test(titleKey(title)) && !sub // 제목이 양식 이름뿐인 문서
      docs.push({
        ...x,
        id: f.key + '#' + x.n,
        file: f,
        name: f.name,
        path,
        dirKey: [f.fid, ...f.dir].join('/'),
        title,
        sub,
        excel,
        day,
        rank: i === top || x.of === 1 ? f.mtime : day ? toDate(day) : 0,
        same: plain ? '' : titleKey(FORM.test(titleKey(title)) ? sub : title),
        hay: flat([title, sub, f.name, path.join(' '), x.text].join('\n')),
      })
    })
  }
  docs.sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id))
  const kinds = forms(docs)
  docs.forEach((x) => { x.kind = x.form < 0 ? '' : kinds[x.form].name })
  bad.sort((a, b) => a.name.localeCompare(b.name))
  return { docs, bad }
}

// 파일마다 한 줄, 최근에 수정한 것부터. 모아 둔 파일은 맨 뒤 건을 대표로 두어, 누르면 그 자리가 열린다
export function filesOf(docs) {
  const by = new Map()
  docs.forEach((x) => { if (!(by.get(x.file.key)?.n > x.n)) by.set(x.file.key, x) })
  return [...by.values()].sort((a, b) => b.file.mtime - a.file.mtime || a.name.localeCompare(b.name, 'ko', { numeric: true }))
}

export const words = (q) => half(q).replace(/,/g, '').toLowerCase().trim().split(/\s+/).filter(Boolean)
export const match = (x, ws) => ws.every((w) => x.hay.includes(w))

// 찾은 말이 제목 줄에 없으면, 글 속에서 그 말이 든 줄을 보여 준다
export function hitLine(x, ws) {
  if (!ws.length) return ''
  const head = flat(x.title + x.sub)
  const w = ws.find((v) => !head.includes(v))
  if (!w) return ''
  const re = finder([w])
  const line = x.text.split('\n').find((l) => re.test(l)) || (flat(x.name).includes(w) ? x.name : x.path.join(' / '))
  const at = line.search(re)
  return at > 14 ? '…' + line.slice(at - 10, at + 70) : line.slice(0, 80)
}

// 띄어쓰기·쉼표·전각이 달라도 찾는 정규식
const one = (c) => {
  const e = c.replace(/[^\w가-힣]/g, '\\$&')
  return /[!-~]/.test(c) ? `[${e}${String.fromCharCode(c.charCodeAt(0) + 0xfee0)}]` : e
}
export const finder = (ws) => new RegExp('(' + ws.map((w) => [...w].map(one).join('[\\s,]*')).join('|') + ')', 'i')

// 화살표로 넘기는 목록의 묶음 [{ key, name, docs, note? }]
export const VIEWS = ['작년 이맘때', '양식별', '업체별', '자주 쓴 것']
export function groupsOf(view, docs, today) {
  if (view === 0) {
    const y = today.getFullYear()
    const m = today.getMonth()
    return [0, 1].map((p) => {
      const t = new Date(y - 1, m + p, 1)
      const [yy, mm] = [t.getFullYear(), t.getMonth() + 1]
      const now = yy * 12 + mm + 12
      const list = docs.filter((x) => x.day && x.day[0] === yy && x.day[1] === mm).sort((a, b) => a.day[2] - b.day[2])
      const did = new Set(docs.filter((x) => x.same && x.day && Math.abs(x.day[0] * 12 + x.day[1] - now) <= 1).map((x) => x.same))
      return { key: `${yy}-${mm}`, name: `${yy}년 ${mm}월`, docs: list, done: did }
    }).filter((g) => g.docs.length)
  }
  const by = new Map()
  for (const x of docs) {
    const k = view === 1 ? x.kind || '양식 모름' : view === 2 ? x.biz.replace(/\s/g, '') : x.same
    if (k) by.set(k, [...(by.get(k) || []), x])
  }
  const out = [...by].map(([k, a]) => ({ key: k, name: view === 2 ? a[0].biz : view === 3 ? (FORM.test(titleKey(a[0].title)) ? a[0].sub : a[0].title) : k, docs: a }))
    .filter((g) => view === 1 || g.docs.length > 1)
  return out.sort((a, b) => (a.key === '양식 모름') - (b.key === '양식 모름') || b.docs.length - a.docs.length).slice(0, 60)
}
