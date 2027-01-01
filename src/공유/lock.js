// 공유 문서와 이름을 잠그고 푼다. 문서 열쇠는 들어온 사람의 브라우저에만 있고, 서버에는 잠근 것만 간다
// what = 그 글이 무엇인지 적은 것. 서버가 다른 자리의 것이나 옛 판을 바꿔 주면 풀리지 않는다
const S = crypto.subtle
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const utf = (t) => new TextEncoder().encode(t)
const STEP = 0x8000 // 그림이 든 것은 수십 MB 라 나눠서 바꾼다
const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += STEP) s += String.fromCharCode(...b.subarray(i, i + STEP)); return btoa(s) }
const toBytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0))

export const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('')
// 초대 번호 아홉 자리. 100000000 부터
export function newNo() {
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1))
    if (n < 3600000000) return String(100000000 + (n % 900000000)) // 어느 번호나 고르게 나오도록
  }
}

export const newKey = () => S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
// 사람마다의 자물쇠(pub, 남에게 준다)와 그 열쇠(priv, 이 브라우저 밖으로 꺼낼 수 없다)
export async function newPair() {
  const p = await S.generateKey(CURVE, false, ['deriveBits'])
  return { priv: p.privateKey, pub: toText(new Uint8Array(await S.exportKey('raw', p.publicKey))) }
}

// 두 사람만 아는 열쇠. 내 열쇠와 상대의 자물쇠로 만든다
async function between(priv, pub, no) {
  const bits = await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', toBytes(pub), CURVE, false, []) }, priv, 256)
  const base = await S.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf(no), info: utf('hgdesk') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function seal(key, bytes, what) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const c = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: utf(what) }, key, bytes))
  const out = new Uint8Array(12 + c.length)
  out.set(iv)
  out.set(c, 12)
  return out
}
export const unseal = async (key, b, what) => new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: utf(what) }, key, b.subarray(12)))
export const sealText = async (key, t, what) => toText(await seal(key, utf(t), what))
export const unsealText = async (key, t, what) => new TextDecoder().decode(await unseal(key, toBytes(t), what))

// 문서에 고친 것들과 커서 자리. 길면 줄여서 잠근다. 첫 글자 = 줄였나
const squeeze = async (b, way) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(way)).arrayBuffer())
const LONG = 1000
export async function sealLong(key, t, what) {
  const b = utf(t)
  const z = b.length > LONG
  const c = z ? await squeeze(b, new CompressionStream('deflate-raw')) : b
  const all = new Uint8Array(1 + c.length)
  all[0] = z ? 1 : 0
  all.set(c, 1)
  return toText(await seal(key, all, what))
}
export async function unsealLong(key, t, what) {
  const b = await unseal(key, toBytes(t), what)
  return new TextDecoder().decode(b[0] ? await squeeze(b.subarray(1), new DecompressionStream('deflate-raw')) : b.subarray(1))
}

// 들어오려는 사람의 이름. 공유한 사람만 읽는다
export const sealName = async (s, name) => sealText(await between(s.priv, s.host, s.no), name, `${s.no}:hi:${s.id}`)
export const unsealName = async (s, p) => unsealText(await between(s.priv, p.pub, s.no), p.name, `${s.no}:hi:${p.id}`)
// 문서 열쇠 건네기. 그 사람의 브라우저만 푼다
export const giveKey = async (s, p) => toText(await seal(await between(s.priv, p.pub, s.no), new Uint8Array(await S.exportKey('raw', s.key)), `${s.no}:key:${p.id}`))
export const takeKey = async (s, wrapped) => S.importKey('raw', await unseal(await between(s.priv, s.host, s.no), toBytes(wrapped), `${s.no}:key:${s.id}`), 'AES-GCM', false, ['encrypt', 'decrypt'])
