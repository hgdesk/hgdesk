// 칸 이름이 비슷한 문서끼리 양식으로 묶는다. docs = [{ lab, k, ht, lt, name(파일 이름) }]
// docs 마다 form(몇 번째 양식, 없으면 -1)을 적고, 양식들 [{ name, m: 문서 번호들 }]을 돌려준다
const NAME = /(품의서|결의서|신청서|보고서|계획서|확인서|요청서|의뢰서|명세서|견적서|청구서|동의서|회의록|일지|대장|내부결재|휴가원|신청|서약서|계약서)$/

export function forms(docs) {
  const df = new Map()
  docs.forEach((x) => x.lab.forEach((k) => df.set(k, (df.get(k) || 0) + 1)))
  const sig = docs.map((x) => x.lab.filter((k) => df.get(k) >= 3))
  const jac = (a, b) => {
    let c = 0
    for (const k of a) if (b.has(k)) c++
    return c / (a.length + b.size - c || 1)
  }
  const finger = (m) => {
    const n = new Map()
    m.forEach((i) => sig[i].forEach((k) => n.set(k, (n.get(k) || 0) + 1)))
    return new Set([...n].filter(([, v]) => v >= m.length * 0.6).map(([k]) => k))
  }

  let cl = []
  sig.forEach((s, i) => {
    if (s.length < 3) return
    let b = null
    let v = 0.5
    for (const c of cl) {
      const j = jac(s, c.fp)
      if (j >= v) { v = j; b = c }
    }
    if (!b) cl.push({ m: [i], fp: new Set(s) })
    else {
      b.m.push(i)
      if (b.m.length < 12 || b.m.length % 50 === 0) b.fp = finger(b.m)
    }
  })
  for (let r = 0; r < 3; r++) {
    cl = cl.filter((c) => c.m.length >= 2)
    cl.forEach((c) => { c.fp = finger(c.m) })
    cl = cl.filter((c) => c.fp.size >= 3).sort((a, b) => b.m.length - a.m.length)
    const keep = []
    for (const c of cl) {
      const t = keep.find((k) => {
        const h = [...c.fp].filter((q) => k.fp.has(q)).length
        return jac([...c.fp], k.fp) >= 0.5 && h / Math.min(c.fp.size, k.fp.size) >= 0.7
      })
      if (t) t.m.push(...c.m)
      else keep.push(c)
    }
    cl = keep
    cl.forEach((c) => { c.fp = finger(c.m); c.m = [] })
    cl = cl.filter((c) => c.fp.size >= 3)
    sig.forEach((s, i) => {
      const S = new Set(s)
      let b = null
      let bs = 0
      for (const c of cl) {
        let h = 0
        c.fp.forEach((k) => S.has(k) && h++)
        const q = h / c.fp.size
        const z = q * Math.sqrt(h) * (0.5 + (0.5 * h) / Math.max(1, S.size))
        if (q >= 0.6 && h >= 3 && z > bs) { bs = z; b = c }
      }
      if (b) b.m.push(i)
    })
  }
  cl = cl.filter((c) => c.m.length >= 3).sort((a, b) => b.m.length - a.m.length)

  docs.forEach((x) => { x.form = -1 })
  const used = new Map()
  return cl.map((c, n) => {
    c.m.forEach((i) => { docs[i].form = n })
    const name = nameOf(c, docs, df)
    const k = (used.get(name) || 0) + 1
    used.set(name, k)
    return { name: k > 1 ? `${name} ${k}` : name, m: c.m }
  })
}

// 양식 이름: 가장 많이 나온 맨 위 제목 → 편지 모양이면 내부결재·시행문 → 칸 이름 → 파일 이름
function nameOf(c, docs, df) {
  const L = [...c.fp]
  const tk = new Map()
  const lt = new Map()
  c.m.forEach((i) => {
    const x = docs[i]
    if (x.k.length > 1) {
      const v = tk.get(x.k) || { n: 0, t: x.ht }
      v.n++
      tk.set(x.k, v)
    }
    if (x.lt) lt.set(x.lt, (lt.get(x.lt) || 0) + 1)
  })
  const tb = [...tk.values()].sort((a, b) => b.n - a.n)[0]
  const lb = [...lt].sort((a, b) => b[1] - a[1])[0]
  if (lb && lb[1] >= c.m.length * 0.5) return lb[0]
  if (tb && tb.n >= c.m.length * 0.4) {
    const t = tb.t.replace(/\s*[(<[〔].*$/, '').replace(/(\S)\s(?=\S(\s|$))/g, '$1').trim()
    if (t) return t
  }
  const lab = L.filter((k) => NAME.test(k) && k.length > 2).sort((a, b) => df.get(a) - df.get(b))[0]
  if (lab) return lab
  const w = new Map()
  c.m.forEach((i) => new Set(docs[i].name.replace(/\.\w+$/, '').split(/[\s_\-.,()[\]]+/).filter((t) => t.length > 1 && !/\d/.test(t)))
    .forEach((t) => w.set(t, (w.get(t) || 0) + 1)))
  const t = [...w].sort((a, b) => b[1] - a[1])[0]
  return t && t[1] >= c.m.length * 0.5 ? t[0] : L.slice(0, 3).join('·')
}
