// 파일에서 고른 페이지만 떼어 낸다. HWPX 묶음에서 그 문단만 남기고, 쪽 설정과 머리말을 옮겨 붙인다
// 문단 안은 건드리지 않으므로 표와 글자 모양이 원래와 같다
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

// 태그의 짝을 세어 맨 바깥 조각들의 [시작, 끝]을 찾는다(문단 안에 표, 표 안에 또 문단이 있어서)
function outer(xml, tag, from = 0, to = xml.length) {
  const re = new RegExp(`<${tag}(?=[\\s>/])[^>]*?(/?)>|</${tag}>`, 'g')
  re.lastIndex = from
  const out = []
  let depth = 0
  let start = 0
  for (let m = re.exec(xml); m && m.index < to; m = re.exec(xml)) {
    if (m[0][1] === '/') {
      if (--depth === 0) out.push([start, m.index + m[0].length])
    } else {
      if (depth === 0) start = m.index
      if (!m[1]) depth++
      else if (depth === 0) out.push([start, m.index + m[0].length])
    }
  }
  return out
}

// 지워질 문단에 든 것 가운데 뒤 문단에도 걸리는 것: 쪽 설정, 단, 머리말, 꼬리말, 쪽 번호
function carry(xml, dropped) {
  let sec = ''
  const ctrl = new Map()
  for (const [a, b] of dropped) {
    const p = xml.slice(a, b)
    if (!sec) {
      const s = outer(p, 'hp:secPr')[0]
      if (s) sec = p.slice(...s)
    }
    if (!/<hp:(colPr|header|footer|pageNum)[\s>]/.test(p)) continue
    // 표 안에 든 것은 그 표의 것이므로 문단 바로 아래(run 안)에 있는 것만 본다
    for (const [ra, rb] of outer(p, 'hp:run')) {
      const run = p.slice(ra, rb)
      const tbl = outer(run, 'hp:tbl')
      for (const [ca, cb] of outer(run, 'hp:ctrl')) {
        if (tbl.some(([x, y]) => ca > x && ca < y)) continue
        const c = run.slice(ca, cb)
        const m = c.match(/^<hp:ctrl[^>]*>\s*<hp:(colPr|header|footer|pageNum)[\s>/](?:[^>]*?applyPageType="(\w+)")?/)
        if (m) ctrl.set(m[1] + (m[2] || ''), c)
      }
    }
  }
  return sec + [...ctrl.values()].join('')
}

// 첫 문단이 쪽 맨 위에 오도록 저장된 줄 자리(vertpos)를 당긴다. 다음 쪽부터는 원래 값이 맞다
// 쪽 맨 위에서 시작하던 건의 작은 값은 「문단 위 간격」이라 그대로 둔다
const GAP = 3000
function lift(paras, top) {
  let base = null
  let done = false
  return paras.map((p) => {
    if (done) return p
    const at = p.lastIndexOf('<hp:linesegarray')
    if (at < 0) return p
    return p.slice(0, at) + p.slice(at).replace(/(<hp:lineseg\b[^>]*\bvertpos=")(-?\d+)/g, (all, head, v) => {
      if (base === null) base = top && +v < GAP ? 0 : +v
      if (done || !base || +v < base) { done = true; return all }
      return head + (+v - base)
    })
  })
}

// list = 남길 문단들 [{ from, to: 끝 다음(없으면 구역 끝), top: 쪽 맨 위에서 시작하는지 }]
function cutSection(xml, list) {
  const ps = outer(xml, 'hp:p')
  const head = xml.slice(0, ps[0][0])
  const tail = xml.slice(ps.at(-1)[1])
  let at = 0
  const kept = list.map(({ from, to, top }, k) => {
    const end = to ?? ps.length
    if (from < at || from >= end || end > ps.length) throw new Error('문단 자리가 맞지 않음')
    let keep = ps.slice(from, end).map(([a, b]) => xml.slice(a, b))
    if (from > at) {
      const more = carry(xml, ps.slice(at, from))
      const open = keep[0].match(/^<hp:p\b[^>]*>/)[0]
      const pr = keep[0].match(/<hp:run\b[^>]*charPrIDRef="(\d+)"/)?.[1] || '0'
      keep[0] = open.replace(/pageBreak="\d"/, `pageBreak="${k ? 1 : 0}"`).replace(/columnBreak="1"/, 'columnBreak="0"') // 떨어져 있던 것은 새 쪽에서
        + (more ? `<hp:run charPrIDRef="${pr}">${more}</hp:run>` : '') + keep[0].slice(open.length)
      keep = lift(keep, top)
    }
    at = end
    return keep.join('')
  })
  return head + kept.join('') + tail
}

export const countParas = (hwpx, sec) => outer(strFromU8(unzipSync(hwpx)[`Contents/section${sec}.xml`]), 'hp:p').length

// hwpx = 파일 바이트, parts = 차례대로 남길 것 [{ from: [구역, 문단], to: 끝 다음의 [구역, 문단](없으면 null), top: 쪽 맨 위에서 시작하는지 }] → 그것만 든 hwpx 바이트
export function cutParts(hwpx, parts) {
  const z = unzipSync(hwpx)
  const name = (n) => `Contents/section${n}.xml`
  const total = Object.keys(z).filter((k) => /^Contents\/section\d+\.xml$/.test(k)).length
  const kept = []
  for (let s = 0; s < total; s++) {
    const list = parts.filter(({ from, to }) => from[0] <= s && (!to || s < to[0] || (s === to[0] && to[1] > 0)))
      .map(({ from, to, top }) => ({ from: s === from[0] ? from[1] : 0, to: to && s === to[0] ? to[1] : null, top }))
    if (!list.length) continue
    if (!z[name(s)]) throw new Error('구역을 찾지 못함')
    kept.push(cutSection(strFromU8(z[name(s)]), list))
  }
  if (!kept.length) throw new Error('남길 것이 없음')
  for (let s = 0; s < total; s++) delete z[name(s)]
  kept.forEach((x, i) => { z[name(i)] = strToU8(x) })

  let hpf = strFromU8(z['Contents/content.hpf'])
  for (let s = kept.length; s < total; s++) {
    hpf = hpf.replace(new RegExp(`<opf:item\\b[^>]*href="Contents/section${s}\\.xml"[^>]*/>`), '')
      .replace(new RegExp(`<opf:itemref\\b[^>]*idref="section${s}"[^>]*/>`), '')
  }
  // 떼지 않은 곳에만 쓰인 그림은 파일에 남기지 않는다
  let head = strFromU8(z['Contents/header.xml']).replace(/(<hh:head\b[^>]*\bsecCnt=")\d+/, `$1${kept.length}`)
  const rest = head + kept.join('') + Object.keys(z).filter((k) => k.startsWith('Contents/masterpage')).map((k) => strFromU8(z[k])).join('')
  hpf = hpf.replace(/<opf:item\b[^>]*href="(BinData\/[^"]+)"[^>]*\/>/g, (all, href) => {
    const id = all.match(/\bid="([^"]+)"/)?.[1]
    if (!id || rest.includes(`"${id}"`)) return all
    delete z[href]
    return ''
  })
  z['Contents/header.xml'] = strToU8(head)
  z['Contents/content.hpf'] = strToU8(hpf)
  // 미리보기에는 원래 파일의 첫머리가 들어 있다
  if (z['Preview/PrvText.txt']) z['Preview/PrvText.txt'] = new Uint8Array([13, 0, 10, 0])
  if (z['Preview/PrvImage.png']) {
    delete z['Preview/PrvImage.png']
    hpf = hpf.replace(/<opf:item\b[^>]*href="Preview\/PrvImage\.png"[^>]*\/>/, '')
    z['Contents/content.hpf'] = strToU8(hpf)
  }
  const { mimetype, ...others } = z
  return zipSync({ mimetype: [mimetype || strToU8('application/hwp+zip'), { level: 0 }], ...others }, { level: 6 })
}
