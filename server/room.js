// 공동작업 서버(클라우드플레어). 일 한 건에 파일 하나, 방 하나. 방 이름이 초대 번호다.
// 방에는 바탕 문서와 그 뒤에 고친 것들, 그리고 대화가 온 차례대로 있다. 서버는 차례(n)만 정하고, 넣는 것은 저마다의 편집기가 한다
// 방에는 잠근 것만 있다. 푸는 열쇠는 들어온 사람의 브라우저에만 있어 서버는 문서와 대화와 이름을 읽지 못한다(src/공유/lock.js). 읽을 수 있는 것은 마감 시각뿐이다
import { DurableObject } from 'cloudflare:workers'
import { unpack } from './pack.js'

const MB = 1024 * 1024
const DAY = 86400e3
const LIMIT = {
  doc: 10 * MB, piece: MB, vers: 2, // 문서 크기, 나눠 담는 크기, 남기는 바탕 문서
  op: 24 * MB, log: 60 * MB, rate: 40, // 한 번에 고친 것의 크기, 쌓인 고친 것의 크기, 한 창이 1초에 보내는 수
  back: 14 * DAY, // 새 바탕에 든 뒤에도 고친 것을 남기는 동안. 그 사이 끊겨 있던 사람이 쓰던 글을 옮겨 싣는다
  wait: 5, people: 5, // 허락을 기다리는 사람, 들어온 사람
  due: 8.5 * DAY, grace: 60e3, after: 7 * DAY, // 가장 먼 마감(이레 뒤의 밤), 마감 바로 앞에 친 글이 닿기를 기다리는 동안, 마감 뒤 지울 때까지
  word: 6000, talk: 2000, fast: 20, // 대화: 글 하나의 길이, 남기는 수, 한 사람이 10초에 보내는 수
  make: 50, look: 200, // 한 곳(인터넷 주소)에서 하루에: 새 공유, 번호 넣어 보기. 한 기관이 주소 하나를 같이 쓰는 것까지 본 수
  all: 4096 * MB, // 모두 합친 보관. 넘으면 새 공유를 받지 않는다(무료 5GB)
  life: 30 * DAY, knock: DAY, // 끝난 방(과 마감이 없던 때의 방)을 지울 때까지, 신청이 남는 동안
}
// what = say 한 말, in 들어옴, out 나감(b 는 그 사람의 이름)
const TALK = 'CREATE TABLE IF NOT EXISTS talk (n INTEGER PRIMARY KEY, who TEXT, id TEXT, what TEXT, at INTEGER, b TEXT, UNIQUE (who, id))'

const json = (v, status = 200) => Response.json(v, { status, headers: { 'Cache-Control': 'no-store' } })
const no = (status, why, more) => json({ no: why, ...more }, status)
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const hash = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
const word = (t, max) => typeof t === 'string' && t.length > 0 && t.length <= max && !/[^\w+/=-]/.test(t)
const whole = (n) => Number.isSafeInteger(n) && n >= 0

export default {
  async fetch(req, env) {
    const [, room, act = ''] = new URL(req.url).pathname.match(/^\/api\/rooms\/(\d{9})(?:\/([a-z]+))?$/) || []
    if (!room) return no(404, 'NONE')
    // 크기를 밝히지 않은 것은 받지 않는다. 받다가 넘치면 방이 멈춘다
    if (req.method !== 'GET' && !(+(req.headers.get('Content-Length') ?? NaN) <= LIMIT.doc + 16384)) return no(413, 'BIG')
    const from = req.headers.get('CF-Connecting-IP') || 'here'
    const gate = env.GATE.get(env.GATE.idFromName('gate'))
    // 번호를 마구 넣어 보거나 마구 만들지 못하게 센다
    if (!act && req.method === 'GET' && !await gate.count('look', from, LIMIT.look)) return no(429, 'MANY')
    if (!act && req.method === 'PUT') {
      if (!await gate.room()) return no(503, 'FULL')
      if (!await gate.count('make', from, LIMIT.make)) return no(429, 'MANY')
    }
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req)
  },
}

// 문지기: 하루에 센 것과 방마다의 크기
export class Gate extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS seen (day INTEGER, who TEXT, n INTEGER, PRIMARY KEY (day, who)); CREATE TABLE IF NOT EXISTS sizes (room TEXT PRIMARY KEY, n INTEGER)')
  }

  async count(what, from, max) {
    const day = Math.floor(Date.now() / DAY)
    const who = what + (await hash(`${day} ${from}`)).slice(0, 24) // 주소는 남기지 않는다
    const n = this.sql.exec('SELECT n FROM seen WHERE day = ? AND who = ?', day, who).toArray()[0]?.n || 0
    if (n >= max) return false
    if (!n) this.sql.exec('DELETE FROM seen WHERE day < ?', day)
    this.sql.exec('INSERT INTO seen VALUES (?, ?, 1) ON CONFLICT (day, who) DO UPDATE SET n = n + 1', day, who)
    return true
  }

  room() {
    return (this.sql.exec('SELECT SUM(n) AS n FROM sizes').one().n || 0) < LIMIT.all
  }

  size(room, n) {
    if (n) this.sql.exec('INSERT INTO sizes VALUES (?, ?) ON CONFLICT (room) DO UPDATE SET n = excluded.n', room, n)
    else this.sql.exec('DELETE FROM sizes WHERE room = ?', room)
  }
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.busy = new WeakMap() // 창마다 이번 초에 보낸 수
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q')) // 살아 있는지 묻고 답하기. 방을 깨우지 않는다
  }

  // 표는 방을 만들 때 둔다. 없는 번호를 넣어 본 것으로는 아무것도 남지 않는다
  get made() {
    if (this.has) return true
    this.has = this.sql.exec("SELECT name FROM sqlite_master WHERE name = 'log'").toArray().length > 0
    if (this.has) this.sql.exec(TALK) // 대화가 없던 때에 만든 방
    return this.has
  }
  get info() { return JSON.parse(this.sql.exec('SELECT v FROM room').one().v) }
  set info(v) { this.sql.exec('INSERT INTO room VALUES (1, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', JSON.stringify(v)) }
  person(id) { return this.sql.exec('SELECT * FROM people WHERE id = ?', id).toArray()[0] }
  last() { return this.sql.exec('SELECT * FROM vers ORDER BY ver DESC LIMIT 1').toArray()[0] }
  heard() { return this.sql.exec('SELECT MAX(n) AS n FROM talk').one().n || 0 } // 마지막 대화
  tail() { return this.sql.exec('SELECT n, at FROM log ORDER BY n DESC LIMIT 1').toArray()[0] || this.last() } // 마지막으로 고친 것

  async fetch(req) {
    const act = new URL(req.url).pathname.split('/')[4] || ''
    const key = `${req.method} ${act}`
    try {
      if (key === 'PUT ') return await this.make(req)
      if (!this.made || this.info.end) {
        // 끝난 방도 들어와 있던 사람에게는 끝났다고 답한다
        const who = this.made && await this.who(req)
        return who ? act === 'live' ? this.live(who) : json({ state: 'end' }, act ? 410 : 200) : no(404, 'NONE')
      }
      if (key === 'GET ') return json({ pub: this.info.pub })
      if (key === 'POST knock') return await this.knock(req)
      const me = await this.who(req)
      if (!me) return no(401, 'WHO')
      if (key === 'GET live') return this.live(me)
      if (key === 'GET state') return json(this.view(me))
      if (me.state !== 'in') return no(403, 'OUT')
      if (key === 'GET doc') return this.read(req)
      if (key === 'PUT doc') return await this.rebase(req, me)
      if (key === 'POST people') return await this.people(req, me)
      if (key === 'POST talk') return await this.talk(req, me)
      if (key === 'GET talk') return json({ state: 'in', rows: this.sql.exec('SELECT * FROM talk WHERE n > ? ORDER BY n', +new URL(req.url).searchParams.get('from') || 0).toArray() })
      if (key === 'POST end') return await this.end(req, me)
      return no(404, 'NONE')
    } catch (e) {
      if (e.message === 'BAD' || e instanceof SyntaxError) return no(400, 'BAD')
      throw e
    }
  }

  // 누구인지: 브라우저마다 만든 번호와 비밀 글. 비밀 글은 지문만 남긴다. 웹소켓은 머리글을 못 붙여 규약 이름 자리에 넣는다
  async who(req) {
    const t = req.headers.get('X-Hg-Who') || req.headers.get('Sec-WebSocket-Protocol')?.split(',')[1]?.trim() || ''
    const [id, token] = t.split('.')
    if (!word(id, 40) || !word(token, 80)) return null
    const h = await hash(token)
    const p = this.person(id)
    return p && p.hash === h ? p : null
  }

  // 방 만들기. 답을 못 받아 같은 것을 다시 보내면 만든 방을 돌려준다
  async make(req) {
    const { info: v, bytes } = unpack(await req.arrayBuffer())
    if (!word(v.id, 40) || !word(v.token, 80) || !word(v.pub, 400) || !word(v.name, 600) || !word(v.file, 1200) || !word(v.task, 600) || !whole(v.due) || !word(v.save, 40) || !bytes.length) throw new Error('BAD')
    if (bytes.length > LIMIT.doc + 1024) return no(413, 'BIG')
    const h = await hash(v.token)
    if (this.made) {
      const p = this.person(v.id)
      return p?.owner && p.hash === h && !this.info.end ? json(this.view(p)) : no(409, 'TAKEN')
    }
    const now = Date.now()
    if (v.due <= now || v.due > now + LIMIT.due) return no(400, 'DUE')
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`CREATE TABLE room (k INTEGER PRIMARY KEY, v TEXT);
        CREATE TABLE people (id TEXT PRIMARY KEY, hash TEXT, state TEXT, owner INTEGER, pub TEXT, name TEXT, wrapped TEXT, at INTEGER);
        CREATE TABLE vers (ver INTEGER PRIMARY KEY, save TEXT, n INTEGER, at INTEGER, size INTEGER);
        CREATE TABLE parts (ver INTEGER, i INTEGER, b BLOB, PRIMARY KEY (ver, i));
        CREATE TABLE log (n INTEGER PRIMARY KEY, who TEXT, id INTEGER, at INTEGER, size INTEGER, b TEXT); ${TALK}`)
      this.info = { pub: v.pub, file: v.file, task: v.task, due: v.due, end: 0 }
      this.sql.exec("INSERT INTO people VALUES (?, ?, 'in', 1, ?, ?, '', ?)", v.id, h, v.pub, v.name, now)
      this.keep(1, v.save, 0, bytes, now)
    })
    this.has = true
    await this.plan()
    await this.weigh()
    return json(this.view(this.person(v.id)))
  }

  // 바탕 문서 하나. n = 몇 번째 고친 것까지 들어 있나
  keep(ver, save, n, bytes, at) {
    for (let i = 0; i * LIMIT.piece < bytes.length; i++) this.sql.exec('INSERT INTO parts VALUES (?, ?, ?)', ver, i, bytes.slice(i * LIMIT.piece, (i + 1) * LIMIT.piece).buffer)
    this.sql.exec('INSERT INTO vers VALUES (?, ?, ?, ?, ?)', ver, save, n, at, bytes.length)
    this.sql.exec('DELETE FROM parts WHERE ver > 0 AND ver <= ?', ver - LIMIT.vers)
    this.sql.exec('DELETE FROM vers WHERE ver <= ?', ver - LIMIT.vers)
  }

  // 들어가고 싶다고 알리기. 같은 브라우저가 다시 보내도 한 번
  async knock(req) {
    const v = await req.json()
    if (!word(v.id, 40) || !word(v.token, 80) || !word(v.pub, 400) || !word(v.name, 600)) throw new Error('BAD')
    const h = await hash(v.token)
    const now = Date.now()
    const was = this.person(v.id)
    if (was) return was.hash === h ? json(this.view(was)) : no(409, 'TAKEN')
    this.sql.exec("DELETE FROM people WHERE state = 'wait' AND at < ?", now - LIMIT.knock)
    const n = (s) => this.sql.exec('SELECT COUNT(*) AS n FROM people WHERE state = ?', s).one().n
    if (n('wait') >= LIMIT.wait || n('in') >= LIMIT.people) return no(429, 'CROWD')
    this.sql.exec("INSERT INTO people VALUES (?, ?, 'wait', 0, ?, ?, '', ?)", v.id, h, v.pub, v.name, now)
    this.tell()
    return json(this.view(this.person(v.id)))
  }

  // 허락(in), 거절과 빼기(no). 공유한 사람만. 스스로 나가는 것은 누구나
  async people(req, me) {
    const v = await req.json()
    const p = word(v.id, 40) && this.person(v.id)
    if (!me.owner && !(v.to === 'no' && v.id === me.id)) return no(403, 'OWNER')
    if (!p || p.owner) return no(404, 'GONE')
    if (v.to === 'in') {
      if (!word(v.wrapped, 400) || !word(v.name, 600)) throw new Error('BAD')
      if (p.state === 'wait' && this.sql.exec("SELECT COUNT(*) AS n FROM people WHERE state = 'in'").one().n >= LIMIT.people) return no(429, 'CROWD')
      if (p.state === 'no') return no(409, 'GONE')
      if (p.state === 'wait') this.ctx.storage.transactionSync(() => {
        this.sql.exec("UPDATE people SET state = 'in', wrapped = ?, name = ? WHERE id = ?", v.wrapped, v.name, p.id)
        this.note(p.id, 'in', 'in', v.name)
      })
    } else if (v.to === 'no') {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec("UPDATE people SET state = 'no', wrapped = '', name = '' WHERE id = ?", p.id)
        if (p.state === 'in') this.note(p.id, 'out', 'out', p.name)
      })
    } else throw new Error('BAD')
    this.tell()
    return json(this.view(this.person(me.id)))
  }

  // 대화 하나. 같은 글을 다시 보내면 앞서 받은 것을 돌려준다
  async talk(req, me) {
    const v = await req.json()
    if (!word(v.id, 40) || !word(v.b, LIMIT.word)) throw new Error('BAD')
    // 받는 동안 바뀌었을 수 있어 여기서부터 다시 본다. 이 아래는 끼어들 수 없다
    if (this.info.end) return json({ state: 'end' }, 410)
    if (this.person(me.id)?.state !== 'in') return no(403, 'OUT')
    let row = this.sql.exec('SELECT * FROM talk WHERE who = ? AND id = ?', me.id, v.id).toArray()[0]
    if (!row) {
      if (this.sql.exec('SELECT COUNT(*) AS n FROM talk WHERE who = ? AND at > ?', me.id, Date.now() - 10e3).one().n >= LIMIT.fast) return no(429, 'FAST')
      row = this.note(me.id, v.id, 'say', v.b)
      this.hear(row)
    }
    return json({ state: 'in', row })
  }

  note(who, id, what, b) {
    const row = { n: this.heard() + 1, who, id, what, at: Date.now(), b }
    this.sql.exec('INSERT INTO talk VALUES (?, ?, ?, ?, ?, ?)', ...Object.values(row))
    this.sql.exec('DELETE FROM talk WHERE n <= ?', row.n - LIMIT.talk)
    return row
  }

  // 들어와 있는 모두에게. 문서를 닫아 두었어도 간다
  hear(row) {
    const ids = new Set(this.sql.exec("SELECT id FROM people WHERE state = 'in'").toArray().map((x) => x.id))
    for (const w of this.ctx.getWebSockets()) if (ids.has(w.deserializeAttachment()?.id)) this.say(w, { k: 'talk', row })
  }

  // 새 바탕. 고친 것이 많이 쌓였을 때 편집기 하나가 지금 문서를 통째로 올린다.
  // 그 사이 하나라도 더 왔으면 받지 않는다. 문서 조각과 번호는 한 묶음으로 들어간다
  async rebase(req, me) {
    const { info: v, bytes } = unpack(await req.arrayBuffer())
    if (!whole(v.base) || !whole(v.n) || !word(v.save, 40) || !bytes.length) throw new Error('BAD')
    if (bytes.length > LIMIT.doc + 1024) return no(413, 'BIG')
    // 받는 동안 바뀌었을 수 있어 여기서부터 다시 본다. 이 아래는 끼어들 수 없다
    const now = Date.now()
    const last = this.last()
    if (!last) return json({ state: 'end' }, 410)
    if (this.person(me.id)?.state !== 'in') return no(403, 'OUT')
    if (last.save !== v.save) { // 같은 것을 다시 보냈으면 이미 들어가 있다
      if (last.ver !== v.base || this.tail().n !== v.n) return no(409, 'OLD', { room: this.view(me) })
      const ver = last.ver + 1
      this.ctx.storage.transactionSync(() => {
        this.keep(ver, v.save, v.n, bytes, now)
        this.trim(v.n, now - LIMIT.back)
      })
      this.cast({ k: 'base', ver, n: v.n })
      await this.plan()
      await this.weigh()
    }
    return json(this.view(me))
  }

  // 바탕에 이미 든 옛 고친 것을 치운다. 너무 크면 남길 때가 안 됐어도
  trim(n, before) {
    const { b, old } = this.sql.exec('SELECT SUM(size) AS b, MAX(CASE WHEN at < ? THEN n END) AS old FROM log WHERE n <= ?', before, n).one()
    const to = b > LIMIT.log ? n : old
    if (to === null) return
    this.sql.exec('DELETE FROM log WHERE n <= ?', to)
    this.sql.exec('DELETE FROM parts WHERE ver < 0 AND ver >= ?', -to)
  }

  // 함께 쓰기 시작, 또는 끊겼다 이어짐. from = 그 사람이 받은 데, ver = 그 사람이 연 바탕
  // v = 그 사람 앱의 판. 판이 다르면 같은 글도 다르게 들어갈 수 있어, 지금 쓰는 사람 가운데 가장 새 판만 잇고 옛 판에게는 새로고침하라고 한다
  join(ws, me, m) {
    if (!whole(m.from) || !whole(m.ver)) return
    const v = whole(m.v) ? m.v : 0
    const others = this.ctx.getWebSockets().map((w) => [w, w.deserializeAttachment()]).filter(([w, x]) => w !== ws && x?.on)
    if (others.some(([, x]) => (x.v || 0) > v)) return this.say(ws, { k: 'old' })
    for (const [w, x] of others) if ((x.v || 0) < v) {
      w.serializeAttachment({ ...x, on: false })
      this.say(w, { k: 'old' })
    }
    const base = this.last()
    const { n } = this.tail()
    const low = this.sql.exec('SELECT MIN(n) AS n FROM log').one().n
    if (m.from > n || (m.ver !== base.ver && m.from < Math.min(low === null ? n : low - 1, base.n))) return this.say(ws, { k: 'far' }) // 이을 수 없을 만큼 오래됐다
    const last = Math.max(this.sql.exec('SELECT MAX(id) AS id FROM log WHERE who = ?', me.id).one().id || 0, ...this.mine(me.id).map((x) => x.last || 0))
    this.say(ws, { k: 'here', n, last, ver: base.ver })
    const move = () => { if (m.ver !== base.ver) this.say(ws, { k: 'base', ver: base.ver, n: base.n }) }
    if (m.from >= base.n) move()
    for (const x of this.sql.exec('SELECT n, who, id, size, b FROM log WHERE n > ? ORDER BY n', m.from)) {
      this.say(ws, { k: 'op', n: x.n, who: x.who, id: x.id, b: x.b || this.long(x.n) })
      if (x.n === base.n) move()
    }
    ws.serializeAttachment({ ...me, on: true, last, v })
    if (!me.on) this.tell()
  }

  // 고친 것 하나. 온 차례가 곧 번호다
  async op(ws, me, m) {
    if (!whole(m.id) || !m.id || !word(m.b, LIMIT.op)) return
    if (m.ver !== this.last().ver) return // 옛 바탕에서 보낸 것. 새 바탕으로 옮긴 뒤 다시 보낸다
    if (m.id <= Math.max(...this.mine(me.id).map((x) => x.last || 0))) return // 두 번 온 것
    if (this.info.due && Date.now() > this.info.due + LIMIT.grace) return this.say(ws, { k: 'late' }) // 마감이 지났다
    if (this.heavy) return this.say(ws, { k: 'full' })
    const n = this.tail().n + 1
    const long = m.b.length > LIMIT.piece
    try {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO log VALUES (?, ?, ?, ?, ?, ?)', n, me.id, m.id, Date.now(), m.b.length, long ? '' : m.b)
        for (let i = 0; long && i * LIMIT.piece < m.b.length; i++) this.sql.exec('INSERT INTO parts VALUES (?, ?, ?)', -n, i, new TextEncoder().encode(m.b.slice(i * LIMIT.piece, (i + 1) * LIMIT.piece)).buffer)
      })
    } catch (e) { // 하루에 쓸 수 있는 양을 넘었다. 글은 보낸 사람의 브라우저에 남아 있다
      console.error('op', e.message)
      return this.say(ws, { k: 'full' })
    }
    ws.serializeAttachment({ ...me, last: m.id })
    this.cast({ k: 'op', n, who: me.id, id: m.id, b: m.b }, ws)
    this.say(ws, { k: 'op', n, who: me.id, id: m.id }) // 보낸 사람은 내용을 갖고 있다
    if (long || n % 200 === 0) await this.weigh()
  }

  // 나눠 담은 긴 것
  long(n) {
    let t = ''
    for (const { b } of this.sql.exec('SELECT b FROM parts WHERE ver = ? ORDER BY i', -n)) t += new TextDecoder().decode(b)
    return t
  }

  read(req) {
    const ver = +new URL(req.url).searchParams.get('ver')
    const row = this.sql.exec('SELECT size FROM vers WHERE ver = ?', ver).toArray()[0]
    if (!row) return no(404, 'VER')
    const out = new Uint8Array(row.size)
    let at = 0
    for (const { b } of this.sql.exec('SELECT b FROM parts WHERE ver = ? ORDER BY i', ver)) { out.set(new Uint8Array(b), at); at += b.byteLength }
    return new Response(out, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } })
  }

  // 끝내기. n = 내 폴더에 저장한 데. 그 사이 누가 더 고쳤으면 끝내지 않는다. 문서와 대화는 바로 지우고, 들어와 있던 사람에게 끝났다고 답할 것만 남긴다
  async end(req, me) {
    const { n } = await req.json()
    if (!me.owner) return no(403, 'OWNER')
    if (this.info.end) return json({ state: 'end' })
    if (n !== undefined && n !== this.tail().n) return no(409, 'OLD', { room: this.view(me) })
    this.ctx.storage.transactionSync(() => {
      this.info = { pub: '', file: '', task: '', due: 0, end: Date.now() }
      this.sql.exec("DELETE FROM parts; DELETE FROM vers; DELETE FROM log; DELETE FROM talk; UPDATE people SET name = '', wrapped = '', pub = ''")
    })
    this.tell()
    await this.plan()
    await this.weigh()
    return json({ state: 'end' })
  }

  // 그 사람에게 보일 방의 모습. 기다리는 사람에게는 아무것도 보이지 않는다. t = 언제 것인지(늦게 온 옛 모습을 앱이 버린다)
  view(me) {
    const { info } = this
    if (info.end) return { state: 'end' }
    const p = this.person(me.id)
    if (p?.state !== 'in') return { state: p?.state || 'no' }
    const { ver, n: base } = this.last()
    const { n, at } = this.tail()
    const all = this.sql.exec('SELECT id, state, owner, pub, name, at FROM people ORDER BY at').toArray()
    const on = new Set(this.ctx.getWebSockets().map((w) => w.deserializeAttachment()).filter((x) => x?.on).map((x) => x.id)) // 지금 문서를 열어 둔 사람
    return {
      state: 'in', t: Date.now(), me: p.id, owner: !!p.owner, wrapped: p.wrapped, pub: info.pub, file: info.file, task: info.task || '', due: info.due || 0, talk: this.heard(),
      ver, base, n, at, ends: this.ends(),
      people: all.filter((x) => x.state === 'in').map((x) => ({ id: x.id, name: x.name, owner: !!x.owner, on: on.has(x.id) })),
      wait: p.owner ? all.filter((x) => x.state === 'wait' && x.at > Date.now() - LIMIT.knock).map(({ id, pub, name }) => ({ id, pub, name })) : [],
    }
  }

  live(me) {
    const [a, b] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(b, [me.id])
    b.serializeAttachment({ id: me.id, at: Date.now() })
    this.tell()
    return new Response(null, { status: 101, webSocket: a, headers: { 'Sec-WebSocket-Protocol': 'hg' } })
  }

  // 이어져 있는 모두에게 바뀐 모습을 보낸다. 내보낸 사람과 끝난 방은 알리고 끊는다
  tell() {
    for (const w of this.ctx.getWebSockets()) {
      const me = w.deserializeAttachment()
      if (!me) continue // 막 끊긴 것
      const v = this.view(me)
      this.say(w, v)
      if (v.state === 'no' || v.state === 'end') try { w.close(1000, v.state) } catch { /* 이미 끊긴 것 */ }
    }
  }

  say(ws, v) { try { ws.send(JSON.stringify(v)) } catch { /* 이미 끊긴 것 */ } }
  // 문서를 열어 둔 모두에게. but = 뺄 창
  cast(v, but) {
    const t = JSON.stringify(v)
    for (const w of this.ctx.getWebSockets()) if (w !== but && w.deserializeAttachment()?.on) try { w.send(t) } catch { /* 이미 끊긴 것 */ }
  }
  mine(id) { return this.ctx.getWebSockets(id).map((w) => w.deserializeAttachment()).filter(Boolean) }

  // 앱이 보내는 것: 「p」(저절로 답한다), join 함께 쓰기 시작(v 앱의 판), op 고친 것, at 커서 자리(남기지 않는다), bye 문서를 닫음
  async webSocketMessage(ws, t) {
    const me = ws.deserializeAttachment()
    if (!me || !this.made || this.info.end || typeof t !== 'string') return
    const now = Math.floor(Date.now() / 1000)
    const c = this.busy.get(ws)
    this.busy.set(ws, c?.s === now ? { s: now, n: c.n + 1 } : { s: now, n: 1 })
    if (c?.s === now && c.n > LIMIT.rate) return ws.close(1008, 'RATE')
    if (this.person(me.id)?.state !== 'in') return
    let m
    try { m = JSON.parse(t) } catch { return }
    if (m?.k === 'join') return this.join(ws, me, m)
    if (!me.on) return
    if (m.k === 'op') return this.op(ws, me, m)
    if (m.k === 'at' && word(m.b, 4000)) this.cast({ k: 'at', who: me.id, b: m.b }, ws)
    if (m.k === 'bye') {
      ws.serializeAttachment({ ...me, on: false })
      this.tell()
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000) } catch { /* 이미 닫힘 */ }
    await this.left(ws)
  }

  async webSocketError(ws) { await this.left(ws) }

  async left(ws) {
    if (!this.made || this.info.end) return
    const was = ws.deserializeAttachment()
    ws.serializeAttachment(null)
    if (was?.on) this.tell()
  }

  // 방을 지울 때. 마감이 없던 때의 방은 고칠 때마다 미뤄지므로, 깨어났을 때 다시 본다
  ends() { return this.info.end ? this.info.end + LIMIT.life : this.info.due ? this.info.due + LIMIT.after : this.tail().at + LIMIT.life }
  plan() { return this.ctx.storage.setAlarm(this.ends()) }

  async alarm() {
    if (!this.made) return this.ctx.storage.deleteAll() // 자리를 잡아 돌아가며 쓰던 때의 방
    if (this.ends() > Date.now()) return this.plan()
    for (const w of this.ctx.getWebSockets()) { this.say(w, { state: 'end' }); try { w.close(1000, 'end') } catch { /* 이미 끊긴 것 */ } }
    await this.weigh(true)
    this.has = false
    return this.ctx.storage.deleteAll()
  }

  // 방의 크기를 문지기에게. 못 알려도 저장은 끝난 것이다
  async weigh(gone) {
    const sum = (q, ...v) => (gone === undefined && this.sql.exec(q, ...v).one().n) || 0
    const docs = sum('SELECT SUM(size) AS n FROM vers')
    const all = sum('SELECT SUM(size) AS n FROM log')
    const talk = sum('SELECT SUM(LENGTH(b)) AS n FROM talk')
    this.heavy = all > LIMIT.log && sum('SELECT SUM(size) AS n FROM log WHERE n > ?', this.last().n) > LIMIT.log // 새 바탕을 올릴 때까지 받지 않는다
    try { await this.env.GATE.get(this.env.GATE.idFromName('gate')).size(this.ctx.id.toString(), docs + all + talk) } catch (e) { console.error('weigh', e.message) }
  }
}
