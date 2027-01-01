// 앱에 든 정부 서식(public/forms, 만들기는 tools/get-forms.py). 폴더 칸의 「정부 서식」과 그 아래 규칙별 묶음
import { flat } from '../목록/docs.js'

export const GOV = 'gov' // 폴더 칸에서 쓰는 자리 이름. 규칙은 gov/0, gov/1
export const isGov = (key) => key === GOV || key.startsWith(GOV + '/')

let job = null
// [{ id, no: 제6호, title, law, dirKey, group, hay }]
export function loadGov() {
  job ??= fetch('/forms/list.json').then((r) => { if (!r.ok) throw new Error('FETCH'); return r.json() }).then((laws) => laws.flatMap((l, i) => l.forms.map((f) => ({
    id: f.id, no: f.no, title: f.name, law: l.law, day: l.day, dirKey: `${GOV}/${i}`, group: l.name, hay: flat(`${f.name} ${l.law} ${l.name} ${f.no} 정부 서식 ${f.text}`),
  }))))
  job.catch(() => { job = null })
  return job
}

export async function govBytes(id) {
  const r = await fetch(`/forms/${id}.hwpx`)
  const b = new Uint8Array(await r.arrayBuffer())
  if (!r.ok || b[0] !== 0x50 || b[1] !== 0x4B) throw new Error('FETCH')
  return b
}
