// 도장 그림. 한 번 쓴 것은 이 브라우저에 기억해 다음에 바로 고른다
const KEY = 'hgdesk-stamps'
const MANY = 8
const SIDE = 600 // 이보다 크면 줄인다

// [{ id, url: PNG, w, h }]
export const stamps = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
const keep = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MANY))) } catch { /* 이번에만 쓴다 */ } }
export const forget = (id) => keep(stamps().filter((x) => x.id !== id))

// 그림 파일 → 도장. 어떤 형식이든 PNG 로 바꿔 둔다
export async function addStamp(file) {
  const img = await createImageBitmap(file)
  const k = Math.min(1, SIDE / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * k))
  canvas.height = Math.max(1, Math.round(img.height * k))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/png')
  const old = stamps()
  const x = old.find((o) => o.url === url) || { id: crypto.randomUUID(), url, w: canvas.width, h: canvas.height }
  keep([x, ...old.filter((o) => o !== x)])
  return x
}
export const bytesOf = (url) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))
