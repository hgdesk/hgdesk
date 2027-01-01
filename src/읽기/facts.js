// 문서 글에서 날짜, 업체, 금액을 찾는다. 못 찾으면 비워 둔다
import { tight } from './recog.js'

const LONG = /(?<!\d)(20\d\d)\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/
const SHORT = /(?<!\d)[’']?(\d\d)\s*[.년]\s*(\d{1,2})\s*[.월]\s*(\d{1,2})(?!\d)/

function dateIn(line) {
  const m = line.match(LONG) || line.match(SHORT)
  if (!m) return null
  const y = m[1].length === 2 ? 2000 + +m[1] : +m[1]
  const [mo, d] = [+m[2], +m[3]]
  return y >= 2005 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? [y, mo, d] : null
}

const OWN = /^(기안일|작성일|결의일|발의일|신청일|보고일|시행)/
const ANY = /^(일자|일시|날짜|■?일자|회의일)/

// 문서 날짜: 기안일·작성일 곁 → 일자·일시 곁 → 처음 나오는 날짜(「관련」 줄은 다른 문서 날짜라 뺀다). own = 기안일·작성일 곁만
export function findDate(lines, own) {
  for (const re of own ? [OWN] : [OWN, ANY]) {
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(tight(lines[i]))) continue
      const d = dateIn(lines[i]) || (tight(lines[i]).length <= 8 && lines[i + 1] ? dateIn(lines[i + 1]) : null)
      if (d) return d
    }
  }
  for (const l of own ? [] : lines) {
    if (/관\s*련|근\s*거/.test(l)) continue
    const d = dateIn(l)
    if (d) return d
  }
  return null
}

const BIZ = /^(?:\d{1,2}[.)])?(업체명?|거래처명?|상호명?|공급업체명?|공급자|납품업체명?|구입처|계약업체명?|시공업체명?)$/
const NOT = /^(품목|품명|수량|단가|금액|규격|대표자?|대표자명|성명|연락처|전화번호|전화|주소|사업자등록번호|사업자번호|등록번호|비고|내용|담당자?|계좌번호|은행명?|예금주|합계|제목|기안일|구분|선정|업태|종목|적요|일자|날짜|번호|순번)$/

export function findBiz(lines) {
  const good = (t) => {
    t = (t || '').trim()
    const k = tight(t)
    return k.length >= 2 && k.length <= 20 && /[가-힣A-Za-z]/.test(k) && !NOT.test(k) && !BIZ.test(k) && !/^(성명|서명)|\(인\)$/.test(k) ? t : ''
  }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([^:：]{2,14})\s*[:：]\s*(.+)$/)
    const hit = m ? BIZ.test(tight(m[1].replace(/^\s*[가-하]\s*[.)]/, ''))) && good(m[2]) : BIZ.test(tight(lines[i])) && good(lines[i + 1])
    if (hit) return hit
  }
  return ''
}

const num = (t) => {
  const m = t.replace(/\s/g, '').match(/^[₩\\금일]*(\d{1,3}(?:,\d{3})+(?!\d)|\d{4,}(?=원))원?(?:정|\(.*)?$/)
  return m ? +m[1].replace(/,/g, '') : 0
}
export function findWon(lines) {
  if (lines.some((l) => /단\s*위\s*[:：]?\s*(천|만|백만|억)/.test(l))) return 0 // 단위가 원이 아닌 표
  for (let i = 0; i < lines.length; i++) {
    if (!/^(합계|총계|총액|총금액|합계금액|소요예산|소요금액)$/.test(tight(lines[i]).replace(/\(.*$/, ''))) continue
    for (let k = i + 1; k <= i + 6 && k < lines.length; k++) {
      const n = num(lines[k])
      if (n) return n
    }
  }
  for (const l of lines) {
    const m = l.match(/(?:합\s*계|총\s*액|금\s*액|예\s*산)\s*[:：]\s*금?\s*([\d,]{4,})\s*원/)
    if (m) return +m[1].replace(/,/g, '')
  }
  return 0
}
