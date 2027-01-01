// 공유 서버 시험: node --test tests/room.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { pack } from '../server/pack.js'
import { room } from './room.mjs'

const rnd = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('')
const num = () => String(100000000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000000)
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const who = () => ({ id: rnd(), token: rnd(32), pub: 'PUB' + rnd(8), name: 'NAME' + rnd(8) })
const text = (t) => new TextEncoder().encode(t)
let main, small

const api = (s, no) => {
  const call = async (method, act, me, body, more = '') => {
    const r = await fetch(`${s.url}/api/rooms/${no}${act && '/' + act}${more}`, { method, body, headers: me ? { 'X-Hg-Who': `${me.id}.${me.token}` } : {} })
    const type = r.headers.get('Content-Type')
    return { status: r.status, ...(type.includes('json') ? await r.json() : { bytes: new Uint8Array(await r.arrayBuffer()) }) }
  }
  return {
    make: (me, bytes = text('첫 판'), save = rnd()) => call('PUT', '', null, pack({ file: 'FILE', task: 'TASK', due: Date.now() + 86400e3, save, ...me }, bytes)),
    look: () => call('GET', ''),
    knock: (me) => call('POST', 'knock', null, JSON.stringify(me)),
    state: (me) => call('GET', 'state', me),
    allow: (me, id) => call('POST', 'people', me, JSON.stringify({ id, to: 'in', wrapped: 'WRAP', name: 'CARD' })),
    out: (me, id) => call('POST', 'people', me, JSON.stringify({ id, to: 'no' })),
    base: (me, base, n, bytes, save = rnd()) => call('PUT', 'doc', me, pack({ base, n, save }, bytes)),
    doc: (me, ver) => call('GET', 'doc', me, undefined, '?ver=' + ver),
    talk: (me, b, id = rnd(8)) => call('POST', 'talk', me, JSON.stringify({ id, b })),
    heard: (me, from = 0) => call('GET', 'talk', me, undefined, '?from=' + from),
    end: (me, n) => call('POST', 'end', me, JSON.stringify({ n })),
    live: (me) => new Promise((ok, bad) => {
      const w = new WebSocket(`${s.url.replace('http', 'ws')}/api/rooms/${no}/live`, ['hg', `${me.id}.${me.token}`])
      const got = []
      w.onmessage = (e) => got.push(e.data === 'q' ? 'q' : JSON.parse(e.data))
      const of = (k) => got.filter((x) => x.k === k)
      const say = (v) => w.send(JSON.stringify(v))
      w.onopen = () => ok({
        w, got, of, last: () => got.filter((x) => x.state).at(-1), ops: () => of('op').map((x) => x.n + ':' + (x.b ?? '나')),
        join: async (from = 0, ver = 1, v = undefined) => { say({ k: 'join', from, ver, v }); await wait(80) },
        op: (id, b, ver = 1) => say({ k: 'op', id, ver, b }), at: (b) => say({ k: 'at', b }), bye: () => say({ k: 'bye' }), shut: () => w.close(),
      })
      w.onerror = () => bad(new Error('웹소켓이 이어지지 않음'))
    }),
  }
}
// 한 명을 들인 방
async function pair(s = main, more = {}) {
  const no = num(), a = { ...who(), ...more }, b = who(), r = api(s, no)
  assert.equal((await r.make(a)).state, 'in')
  assert.equal((await r.knock(b)).state, 'wait')
  assert.equal((await r.allow(a, b.id)).status, 200)
  return { no, a, b, r }
}

before(async () => { [main, small] = await Promise.all([room(), room({ make: 6, look: 4, after: 1500, grace: 300, talk: 3, all: 3000, log: 400, back: 600, rate: 60 })]) })
after(() => Promise.all([main.stop(), small.stop()]))

test('번호로 신청하고 허락받아야 문서를 받는다', async () => {
  const no = num(), a = who(), b = who(), r = api(main, no)
  assert.equal((await r.look()).status, 404)
  const made = await r.make(a)
  assert.equal(made.owner, true)
  assert.equal(made.ver, 1)
  assert.equal(made.n, 0)
  assert.deepEqual(Object.keys(await r.look()).sort(), ['pub', 'status']) // 번호만 아는 사람에게는 이름도 파일도 보이지 않는다
  assert.equal((await r.doc(b, 1)).status, 401)
  assert.deepEqual(await r.knock(b), { status: 200, state: 'wait' })
  assert.equal((await r.doc(b, 1)).status, 403)
  assert.equal((await r.base(b, 1, 0, text('몰래'))).status, 403)
  assert.equal((await r.state(a)).wait.length, 1)
  assert.equal((await r.allow(b, b.id)).status, 403) // 스스로 허락하지 못한다
  await r.allow(a, b.id)
  const s = await r.state(b)
  assert.equal(s.wrapped, 'WRAP')
  assert.equal(s.people.length, 2)
  assert.equal(s.wait.length, 0)
  assert.deepEqual((await r.doc(b, 1)).bytes, text('첫 판'))
})

test('비밀 글이 다르면 아무것도 못 한다', async () => {
  const { a, r } = await pair()
  const fake = { ...a, token: rnd(32) }
  assert.equal((await r.state(fake)).status, 401)
  assert.equal((await r.doc(fake, 1)).status, 401)
  assert.equal((await r.end(fake)).status, 401)
  await assert.rejects(r.live(fake))
})

test('같이 보내도 모두가 같은 차례로 받는다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await Promise.all([la.join(), lb.join()])
  for (let i = 1; i <= 20; i++) { la.op(i, 'A' + i); lb.op(i, 'B' + i) }
  for (let i = 0; i < 100 && (la.of('op').length < 40 || lb.of('op').length < 40); i++) await wait(50)
  const seen = (l) => l.of('op').map((x) => [x.n, x.who, x.id])
  assert.equal(seen(la).length, 40)
  assert.deepEqual(seen(la), seen(lb))
  assert.deepEqual(seen(la).map((x) => x[0]), Array.from({ length: 40 }, (_, i) => i + 1))
  assert.equal(la.of('op').filter((x) => x.b === undefined).length, 20) // 내가 보낸 것은 번호만 돌아온다
  assert.equal((await r.state(a)).n, 40)
})

test('끊겼다 이으면 못 받은 것부터 받고, 두 번 보낸 것은 한 번만 들어간다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await Promise.all([la.join(), lb.join()])
  la.op(3, 'one')
  await wait(100)
  la.shut()
  lb.op(1, 'two'); lb.op(2, 'three')
  await wait(200)
  const again = await r.live(a)
  await again.join(1)
  assert.deepEqual(again.ops(), ['2:two', '3:three'])
  assert.equal(again.of('here')[0].last, 3) // 내 마지막 일 번호를 알려 준다
  again.op(3, 'one'); again.op(2, 'zero') // 답을 못 받아 다시 보낸 것, 늦게 닿은 것
  again.op(5, 'four')
  await wait(200)
  assert.deepEqual(again.ops(), ['2:two', '3:three', '4:나'])
  const c = await r.live(b)
  await c.join()
  assert.deepEqual(c.ops(), ['1:one', '2:two', '3:three', '4:four'])
})

test('판이 다른 사람이 섞이면 새 판만 잇고, 옛 판이 새로고침해 오면 못 보낸 글까지 들어간다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await la.join(0, 1, 1)
  la.op(1, 'before')
  await wait(100)
  await lb.join(0, 1, 2) // 새 판이 들어오면 쓰던 옛 판을 내려놓는다
  assert.equal(la.of('old').length, 1)
  assert.equal(lb.of('old').length, 0)
  assert.deepEqual(lb.ops(), ['1:before'])
  assert.deepEqual((await r.state(a)).people.map((p) => p.on), [false, true])
  la.op(2, 'late'); lb.op(1, 'new')
  await wait(150)
  assert.deepEqual(lb.ops(), ['1:before', '2:나']) // 옛 판이 보낸 것은 받지 않는다
  assert.deepEqual(la.ops(), ['1:나'])
  await la.join(1, 1, 1) // 새로고침하지 않고 다시 이으려 한다
  assert.equal(la.of('old').length, 2)
  assert.equal(la.of('here').length, 1)
  la.shut()
  const again = await r.live(a)
  await again.join(1, 1, 2)
  assert.equal(again.of('here')[0].last, 1) // 받지 않은 글은 받은 것으로 세지 않는다
  again.op(2, 'late')
  await wait(150)
  assert.deepEqual(again.ops(), ['2:new', '3:나'])
  assert.deepEqual(lb.ops(), ['1:before', '2:나', '3:late'])
  assert.deepEqual((await r.state(a)).people.map((p) => p.on), [true, true])
})

test('새 판이 모두 나가면 옛 판도 다시 이어진다, 판을 적지 않은 앱은 가장 옛 판이다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await la.join(0, 1, 3)
  await lb.join()
  assert.equal(lb.of('old').length, 1)
  la.bye()
  await wait(100)
  await lb.join()
  assert.equal(lb.of('here').length, 1)
  lb.op(1, 'x')
  await wait(100)
  assert.deepEqual(lb.ops(), ['1:나'])
  await la.join(0, 1, 3)
  assert.equal(lb.of('old').length, 2)
  assert.deepEqual(la.ops(), ['1:x'])
})

test('새 바탕은 지금 끝까지 든 것만 받고, 옛 바탕에서 보낸 것은 받지 않는다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await Promise.all([la.join(), lb.join()])
  la.op(1, 'x'); la.op(2, 'y')
  await wait(100)
  assert.equal((await r.base(a, 1, 1, text('모자란 것'))).no, 'OLD')
  const id = rnd()
  const both = await Promise.all([r.base(a, 1, 2, text('둘째'), id), r.base(a, 1, 2, text('둘째'), id)]) // 두 번 보내도 하나
  assert.deepEqual(both.map((x) => [x.ver, x.base]), [[2, 2], [2, 2]])
  assert.equal((await r.base(b, 1, 2, text('늦은 사람'))).no, 'OLD')
  await wait(100)
  assert.deepEqual(lb.of('base'), [{ k: 'base', ver: 2, n: 2 }])
  lb.op(1, 'old', 1)
  lb.op(1, 'new', 2)
  await wait(100)
  assert.deepEqual(la.ops(), ['1:나', '2:나', '3:new'])
  // 옛 바탕을 연 채 끊겨 있던 사람: 새 바탕의 자리에서 옮기라고 알린다
  const c = await r.live(b)
  await c.join(1, 1)
  assert.deepEqual(c.got.filter((x) => ['op', 'base'].includes(x.k)).map((x) => x.k + x.n), ['op2', 'base2', 'op3'])
  const d = await r.live(b)
  await d.join(2, 1)
  assert.deepEqual(d.got.filter((x) => ['op', 'base'].includes(x.k)).map((x) => x.k + x.n), ['base2', 'op3'])
  const e = await r.live(b)
  await e.join(2, 2)
  assert.deepEqual(e.got.filter((x) => ['op', 'base'].includes(x.k)).map((x) => x.k + x.n), ['op3'])
  assert.deepEqual((await r.doc(a, 2)).bytes, text('둘째'))
})

test('커서 자리는 남에게만 지나가고 남지 않는다. 문서를 닫으면 받지 않는다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  la.op(1, 'early') // 들어오기 전에 보낸 것은 버린다
  await Promise.all([la.join(), lb.join()])
  la.at('here')
  await wait(100)
  assert.deepEqual(lb.of('at'), [{ k: 'at', who: a.id, b: 'here' }])
  assert.equal(la.of('at').length, 0)
  assert.equal(la.last().people.filter((x) => x.on).length, 2)
  lb.bye()
  await wait(100)
  la.op(1, 'z')
  await wait(100)
  assert.equal(lb.of('op').length, 0)
  assert.equal(la.last().people.filter((x) => x.on).length, 1)
})

test('큰 그림도 그대로 오간다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  await Promise.all([la.join(), lb.join()])
  const big = Buffer.from(crypto.getRandomValues(new Uint8Array(65536))).toString('base64').replace(/=/g, '').repeat(110) // 9MB 쯤
  la.op(1, big)
  for (let i = 0; i < 100 && !lb.of('op')[0]; i++) await wait(100)
  assert.equal(lb.of('op')[0]?.b === big, true)
  const c = await r.live(b)
  await c.join()
  for (let i = 0; i < 100 && !c.of('op')[0]; i++) await wait(100)
  assert.equal(c.of('op')[0]?.b === big, true)
})

test('너무 많이 쌓이면 새 바탕을 올릴 때까지 받지 않는다. 오래 끊겨 있던 사람은 이을 수 없다고 안다', async () => {
  const { a, b, r } = await pair(small)
  const l = await r.live(a)
  await l.join()
  for (let i = 1; i <= 201; i++) { l.op(i, 'abc'); if (i % 40 === 0) await wait(1100) }
  await wait(300)
  assert.equal(l.of('full').length, 1)
  const { n } = await r.state(a)
  assert.equal(n, 200)
  assert.equal((await r.base(a, 1, n, text('둘째'))).ver, 2)
  l.op(201, 'abc', 2)
  await wait(200)
  assert.equal(l.ops().at(-1), '201:나')
  const c = await r.live(b)
  await c.join(3, 1)
  assert.equal(c.of('far').length, 1)
  const d = await r.live(b)
  await d.join(200, 2)
  assert.deepEqual(d.ops(), ['201:abc'])
})

test('방 만들기를 두 번 보내도 방은 하나, 남의 번호는 못 쓴다', async () => {
  const no = num(), a = who(), r = api(main, no)
  const both = await Promise.all([r.make(a), r.make(a)])
  assert.deepEqual(both.map((x) => [x.status, x.ver]), [[200, 1], [200, 1]])
  assert.equal((await r.make(who())).no, 'TAKEN')
})

test('10MB 문서도 그대로 오간다. 넘으면 받지 않는다', async () => {
  const { a, b, r } = await pair()
  const big = new Uint8Array(10 * 1024 * 1024)
  for (let i = 0; i < big.length; i += 65536) crypto.getRandomValues(big.subarray(i, i + 65536))
  assert.equal((await r.base(a, 1, 0, big)).ver, 2)
  assert.ok(Buffer.from((await r.doc(b, 2)).bytes).equals(Buffer.from(big)))
  assert.equal((await r.base(a, 2, 0, new Uint8Array(10 * 1024 * 1024 + 2000))).no, 'BIG')
  await r.base(a, 2, 0, new Uint8Array(12 * 1024 * 1024)).then((x) => assert.equal(x.no, 'BIG'), () => {}) // 다 받지 않고 끊기도 한다
  assert.equal((await r.state(a)).ver, 2)
})

test('앞의 바탕은 하나까지 남긴다', async () => {
  const { a, r } = await pair()
  for (let i = 1; i < 5; i++) await r.base(a, i, 0, text('판 ' + (i + 1)))
  assert.equal((await r.doc(a, 3)).status, 404)
  assert.deepEqual((await r.doc(a, 4)).bytes, text('판 4'))
})

test('이어 둔 화면에 바로 알린다. 뺀 사람은 끊긴다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)])
  lb.w.send('p')
  await wait(200)
  assert.equal(lb.last().people.filter((x) => x.on).length, 0) // 이어 두기만 한 것은 문서를 연 것이 아니다
  assert.ok(lb.got.includes('q'))
  const c = who()
  await r.knock(c)
  await wait(200)
  assert.equal(la.last().wait[0].id, c.id)
  assert.equal(lb.last().wait.length, 0) // 신청은 공유한 사람에게만
  await r.out(a, b.id)
  await wait(300)
  assert.equal(lb.last().state, 'no')
  assert.equal(lb.w.readyState, 3)
  assert.equal((await r.doc(b, 1)).status, 403)
  assert.equal((await r.knock(b)).state, 'no')
  la.w.close()
})

test('끝내면 문서가 지워지고 모두 안다', async () => {
  const { a, b, r } = await pair()
  assert.equal((await r.end(b)).no, 'OWNER')
  const lb = await r.live(b)
  await lb.join()
  lb.op(1, 'late')
  await wait(100)
  assert.equal((await r.end(a, 0)).no, 'OLD') // 내 폴더에 저장한 뒤 누가 더 고쳤다
  assert.equal((await r.end(a, 1)).state, 'end')
  await wait(200)
  assert.equal(lb.last().state, 'end')
  assert.equal((await r.state(b)).state, 'end')
  assert.equal((await r.doc(b, 1)).status, 410)
  assert.equal((await r.look()).status, 404)
  assert.equal((await r.end(a)).state, 'end') // 두 번 눌러도 된다
  assert.equal((await r.make(who())).no, 'TAKEN')
})

test('허락을 기다리는 사람은 다섯까지', async () => {
  const no = num(), r = api(main, no)
  await r.make(who())
  const got = []
  for (let i = 0; i < 6; i++) got.push(await r.knock(who()))
  assert.deepEqual(got.map((x) => x.status), [200, 200, 200, 200, 200, 429])
})

test('이상한 것을 보내면 받지 않는다', async () => {
  const no = num(), a = who(), r = api(main, no)
  assert.equal((await r.make({ ...a, name: '<b>이름</b>' })).status, 400)
  assert.equal((await r.make({ ...a, pub: 'x'.repeat(5000) })).status, 400)
  assert.equal((await r.look()).status, 404)
  assert.equal((await fetch(`${main.url}/api/rooms/12`)).status, 404)
  assert.equal((await fetch(`${main.url}/api/rooms/${no}`, { method: 'PUT', body: 'abc' })).status, 400)
  await r.make(a)
  assert.equal((await r.state({ ...a, id: "' OR 1=1" })).status, 401)
  const l = await r.live(a)
  l.w.send('{'); l.w.send('null'); l.w.send('[]')
  await l.join()
  l.op(1, '<b>'); l.op(-1, 'x'); l.op('1', 'x'); l.op(1, '')
  await wait(100)
  assert.equal(l.of('op').length, 0)
  for (let i = 0; i < 90; i++) l.at('x')
  await wait(200)
  assert.equal(l.w.readyState, 3) // 마구 보내는 창은 끊는다
})

test('마감이 지나면 문서를 고치지 못하고, 더 지나면 지워진다', async () => {
  const { a, b, r } = await pair(small, { due: Date.now() + 1200 })
  const [l, lb] = await Promise.all([r.live(a), r.live(b)])
  await Promise.all([l.join(), lb.join()])
  l.op(1, 'x')
  await wait(1200)
  l.op(2, 'y') // 마감 바로 앞에 친 것이 조금 늦게 닿았다
  await wait(500)
  l.op(3, 'z')
  await wait(100)
  assert.deepEqual(lb.ops(), ['1:x', '2:y'])
  assert.equal(l.of('late').length, 1)
  assert.equal((await r.talk(a, 'after')).status, 200) // 대화는 된다
  assert.equal((await r.state(a)).n, 2)
  await wait(1300)
  assert.equal((await r.state(a)).status, 404)
  assert.equal(l.last().state, 'end')
})

test('마감은 이레 뒤까지만 정한다', async () => {
  const r = api(main, num()), day = 86400e3
  for (const due of [undefined, 'x', 0, Date.now() - 1, Date.now() + 9 * day]) assert.equal((await r.make({ ...who(), due })).status, 400)
  const s = await r.make({ ...who(), due: Date.now() + 8 * day })
  assert.equal(s.ends, s.due + 7 * day)
  assert.equal(s.task, 'TASK')
})

test('대화는 모두에게 같은 차례로 가고, 두 번 보낸 것은 하나다', async () => {
  const { a, b, r } = await pair()
  const [la, lb] = await Promise.all([r.live(a), r.live(b)]) // 문서를 열지 않은 채
  const c = who()
  await r.knock(c)
  const lc = await r.live(c)
  const id = rnd(8)
  const both = await Promise.all([r.talk(a, 'one', id), r.talk(a, 'one', id)])
  assert.deepEqual(both.map((x) => x.row.n), [2, 2])
  await r.talk(b, 'two')
  await wait(100)
  const said = [[2, a.id, 'one'], [3, b.id, 'two']]
  for (const l of [la, lb]) assert.deepEqual(l.of('talk').map(({ row }) => [row.n, row.who, row.b]), said)
  assert.equal(lc.of('talk').length, 0) // 아직 허락받지 않은 사람
  assert.equal((await r.talk(c, 'three')).status, 403)
  assert.equal((await r.heard(c)).status, 403)
  assert.deepEqual((await r.heard(b)).rows.map((x) => [x.n, x.what, x.b]), [[1, 'in', 'CARD'], [2, 'say', 'one'], [3, 'say', 'two']]) // 들어온 것도 남는다
  assert.deepEqual((await r.heard(b, 2)).rows.map((x) => x.n), [3])
  assert.equal((await r.state(a)).talk, 3)
  await r.out(a, b.id)
  assert.deepEqual((await r.heard(a, 3)).rows.map((x) => [x.what, x.who, x.b]), [['out', b.id, 'CARD']]) // 나간 뒤에도 누가 한 말인지 안다
  for (const v of ['', '<b>', 'x'.repeat(6001)]) assert.equal((await r.talk(a, v)).status, 400)
  await r.end(a)
  assert.equal((await r.talk(a, 'four')).status, 410)
  la.shut(); lc.shut()
})

test('대화는 정한 만큼만 남기고, 마구 보내면 막는다', async () => {
  const { a, r } = await pair(small)
  for (let i = 1; i < 6; i++) await r.talk(a, 'm' + i)
  assert.deepEqual((await r.heard(a)).rows.map((x) => x.b), ['m3', 'm4', 'm5'])
  const m = await pair()
  let last
  for (let i = 0; i < 21; i++) last = await m.r.talk(m.a, 'm')
  assert.equal(last.no, 'FAST')
})

test('나를 포함해 다섯까지 들어온다', async () => {
  const no = num(), a = who(), r = api(main, no)
  await r.make(a)
  for (let i = 0; i < 4; i++) { const p = who(); await r.knock(p); assert.equal((await r.allow(a, p.id)).status, 200) }
  assert.equal((await r.knock(who())).no, 'CROWD')
  assert.equal((await r.state(a)).people.length, 5)
})

test('한 곳에서 마구 만들거나 번호를 넣어 보면 막는다', async () => {
  const made = []
  for (let i = 0; i < 7; i++) made.push((await api(small, num()).make(who())).status)
  assert.equal(made.at(-1), 429)
  const seen = []
  for (let i = 0; i < 5; i++) seen.push((await api(small, num()).look()).status)
  assert.deepEqual(seen, [404, 404, 404, 404, 429])
})
