// 파일 하나를 문서(건)로 나누고 제목을 찾는다. AI 없이, 글자 크기와 늘 같은 자리에 나오는 칸 이름만 본다
// b = extract() 의 out
const SIGN = new Set(['결재', '담당', '담당자', '팀장', '과장', '국장', '사무국장', '부장', '원장', '시설장', '센터장', '관장', '기안', '기안자', '검토', '검토자', '협조자', '전결', '대리'])
export const FORM = /(품의서|결의서|신청서|보고서|계획서|확인서|요청서|의뢰서|명세서|견적서|청구서|동의서|회의록|일지|대장|휴가원|서약서|계약서|사유서|평가서|기안문|통지서|영수증|증명서|확인증)$/

export const tight = (s) => s.replace(/[\s:：]/g, '')
const valueLike = (t) => /\d/.test(t) || !/[가-힣A-Za-z]/.test(t)

// 칸 하나에서 칸 이름이 될 만한 글
export function labels(cell) {
  const o = []
  const add = (t) => {
    t = tight(t)
    if (t.length >= 2 && t.length <= 14 && !valueLike(t)) o.push(t)
  }
  const ls = cell.split('\n')
  if (ls.length > 1 && ls.length < 5 && tight(cell).length <= 8) add(ls.join('')) // 세로로 한 글자씩 쓴 칸
  for (let l of ls) {
    l = l.replace(/^\s*(?:\d{1,2}|[가-하])\s*[.)]\s*/, '')
    const m = l.match(/^([^:：]{1,16})[:：]/)
    add(m ? m[1] : l)
  }
  return o
}

// 제목에서 숫자와 괄호를 뺀 것. 같은 양식인지 견줄 때 쓴다
export const key = (t) => tight(t).replace(/[(<[〔].*$/, '').replace(/\d+년?도?|[^가-힣A-Za-z]/g, '')

const labelSet = (b, i, e) => {
  const s = new Set()
  for (; i < e; i++) b[i].x.forEach((c) => labels(c).forEach((k) => s.add(k)))
  return s
}
const letter = (s) => s.has('수신') && (s.has('제목') || s.has('(경유)'))
const signed = (s) => [...s].filter((k) => SIGN.has(k)).length >= 2

// 앞쪽 몇 덩어리에서 가장 큰 글 = 제목
export function heading(b, i, e) {
  let t = null
  for (let k = i; k < Math.min(e, i + 8); k++) {
    if (b[k].big && (!t || b[k].big[1] > t.big[1])) t = { big: b[k].big, at: k }
  }
  if (t) {
    const n = b[t.at + 1]
    let s = t.big[0]
    // 제목이 두 줄이면 잇는다
    if (!b[t.at].tb && t.at + 1 < e && !n.tb && n.pg === b[t.at].pg && n.big?.[1] === t.big[1]
      && !/^\s*(\d|[가-하][.)])/.test(n.big[0]) && (s + n.big[0]).length < 40) s += ' ' + n.big[0]
    return { t: s, at: t.at, big: 1 }
  }
  for (let k = i; k < Math.min(e, i + 2); k++) {
    const c = b[k].x.find(Boolean)?.split('\n')[0] || ''
    if (c.length <= 24 && FORM.test(key(c))) return { t: c, at: k }
    if (b[k].wk) return { t: b[k].wk, at: k }
  }
  return null
}

// 건이 시작하는 자리들. 큰 제목이나 결재 칸, 「수신」이 다시 나올 때만 새 건으로 본다
export function split(b) {
  if (b.length < 2) return [0]
  const pg = []
  b.forEach((z, i) => { if (!i || z.pg !== b[i - 1].pg) pg.push(i) })
  const P = pg.map((s, n) => {
    const e = pg[n + 1] ?? b.length
    const l = labelSet(b, s, Math.min(e, s + 8))
    const h = heading(b, s, e)
    return { s, e, h, k: h ? key(h.t) : '', letter: letter(l), sign: signed(l) }
  })
  const A = P[0]
  const cnt = new Map()
  P.forEach((p) => p.k && cnt.set(p.k, (cnt.get(p.k) || 0) + 1))

  const st = new Set([0])
  const own = A.k.length >= 2 && A.h?.big && (FORM.test(A.k) || A.sign) && !A.letter
  P.forEach((p, n) => {
    if (n && (p.letter || (p.h?.big && (p.sign || (cnt.get(p.k) >= 2 && FORM.test(p.k)))) || (own && p.k === A.k))) st.add(p.s)
  })
  // 한 쪽에 같은 양식이 둘 이상일 때
  if (own) {
    b.forEach((z, i) => {
      if (i <= A.h.at || !z.big || key(z.big[0]) !== A.k) return
      const near = [...st].some((s) => s <= i && i - s < 8 && b[s].pg === z.pg && !b.slice(s, i).some((q) => q.big && key(q.big[0]) === A.k))
      if (!near) st.add(i)
    })
  }
  // 제목 글씨가 본문과 같은 크기인 파일: 되풀이되는 칸 이름으로 찾되, 양식 이름이거나 결재 칸이 함께 되풀이될 때만
  if (st.size === 1 && !A.h?.big && !A.letter) {
    const at = new Map()
    b.forEach((z, i) => new Set(z.x.flatMap(labels)).forEach((k) => at.set(k, [...(at.get(k) || []), i])))
    const rep = [...at].filter(([, a]) => a.length >= 2)
    const lim = Math.min(A.e, 8)
    let best = null
    for (const [k, a] of rep) {
      if (a[0] >= lim) continue
      let sc = 0
      for (const [q, z] of rep) {
        if (q === k) continue
        let hit = 0
        for (let i = 0; i < a.length; i++) if (z.filter((v) => v >= a[i] && v < (a[i + 1] ?? Infinity)).length === 1) hit++
        if (hit >= a.length * 0.8) sc++
      }
      const top = a.filter((i) => i - pg.findLast((s) => s <= i) < 8).length / a.length
      const sg = a.filter((i, n) => signed(labelSet(b, i, Math.min(a[n + 1] ?? b.length, i + 8)))).length / a.length
      if (sc >= 3 && (FORM.test(k) || (sg >= 0.7 && top >= 0.8)) && (!best || sc > best.sc || (sc === best.sc && a[0] < best.a[0]))) best = { sc, a }
    }
    best?.a.slice(1).forEach((i) => {
      let j = i
      while (j > 0 && b[j - 1].pg === b[i].pg && !st.has(j)) j--
      st.add(st.has(j) ? i : j)
    })
  }
  return [...st].sort((x, y) => x - y)
}

// 한 건의 제목과 양식 실마리. z = 그 건의 덩어리들
export function describe(z) {
  const cells = z.slice(0, 40).flatMap((q) => q.x.filter(Boolean))
  let sub = ''
  for (let q = 0; q < cells.length && !sub; q++) {
    for (const l of cells[q].split('\n')) {
      const m = l.match(/^\s*(?:\d{1,2}[.)])?\s*(?:제\s*목|건\s*명|행\s*사\s*명|사\s*업\s*명)(?:\s*[:：]\s*(.*)|\s*)$/)
      if (m) {
        sub = m[1] || (cells[q + 1] || '').split('\n')[0]
        break
      }
    }
  }
  const lt = letter(labelSet(z, 0, Math.min(z.length, 8)))
  const h = lt ? null : heading(z, 0, z.length)
  const title = h?.t || sub || ''
  return {
    lab: [...new Set(z.slice(0, 40).flatMap((q) => q.x.flatMap(labels)))],
    k: h ? key(h.t) : '',
    ht: h?.t || '',
    lt: lt ? (/내부/.test(cells.slice(0, 12).join(' ')) ? '내부결재' : '시행문') : '',
    title: join(title),
    sub: sub === title ? '' : sub,
  }
}

// 「구 입 품 의 서」 → 「구입품의서」
export const join = (t) => (/^\S(\s\S)+$/.test(t) ? t.replace(/\s/g, '') : t)
