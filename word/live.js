// 함께 쓰기의 편집기 쪽. 앱(src/공유/live.js)이 준 차례대로 남이 고친 것을 편집기에 넣고, 내가 고친 것을 꺼내 준다
// 기록 한 줄: { who, seen, id, ops: [편집기의 고친 글], cur: 커서 자리, want: 차례를 달라, free: 차례를 놓는다, drop·since: 답이 없는 사람을 뺀다, media: { 그림 이름: base64 } }
//
// 이 편집기는 「지금까지의 것을 모두 본 사람」이 고친 것만 바르게 섞는다. 그래서 고친 것은 줄 맨 앞에 선 사람의 것만 받는다.
// 누가 맨 앞인지는 기록에 적힌 차례대로 저마다 세고(rule), 모두 같은 답이 나온다. 맨 앞사람은 남이 달라고 할 때까지 차례를 갖고 있는다
const GAP = 250 // 이만큼 모아서 보낸다
const DEAF = 8000 // 맨 앞사람이 이만큼 아무 말이 없으면 뺀다
const GONE = 2000 // 나간 사람이면 이만큼
const STILL = 3000 // 모두 이만큼 가만히 있으면 저마다 가진 문서가 같은지 견준다
const HURT = 4000 // 편집기 안에서 오류가 난 뒤 이만큼 아무것도 못 하면 새로 연다
const STUCK = 400 // 달라는 사람이 있는데 편집기가 바빠(끄는 중 등) 이만큼 못 보내면 그냥 놓는다

const MINE = /^(isSaveLock|unSaveLock|saveChanges|unLockDocument|getLock|cursor)$/

// 기록 한 줄을 줄(line)에 적용하고, 고친 것을 받을지 답한다
export function rule(st, r, n) {
  const head = st.line[0]
  if (r.drop && r.drop === head && r.since === st.since) st.line.shift()
  const ok = r.ops.length > 0 && st.line[0] === r.who
  if (r.free) st.line = st.line.filter((x) => x !== r.who)
  if (r.want && !st.line.includes(r.who)) st.line.push(r.who)
  if (st.line[0] !== head || r.who === head) st.since = n
  return ok
}

const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(s) }
const bin = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0))

// say = 앱에 말하기, put = 남이 넣은 그림 받기(이름, 내용), pack = 지금 문서를 바탕으로 담기, us = 처음부터 있는 사람들
export function together({ w, say, put, pack, us }) {
  const { AscCommon: C, AscCommonWord: W, AscDFH: D } = w
  const api = w.Asc.editor
  const doc = api.WordControl.m_oLogicDocument
  const ce = C.CollaborativeEditing
  const H = C.History
  // 편집기가 서버라고 아는 것. 주고받는 말을 여기서 가로챈다. 원래 길은 한 박자씩 늦어 차례가 어긋난다
  const co = api.CoAuthoringApi._CoAuthoringApi
  const HEAR = { saveLock: '_onSaveLock', unSaveLock: '_onUnSaveLock', savePartChanges: '_onSavePartChanges', saveChanges: '_onSaveChanges', getLock: '_onGetLock', cursor: '_onCursor' }
  const toEd = (m) => co[HEAR[m.type]](m)
  const pass = co._send
  co._send = (m, ...a) => (MINE.test(m.type) ? hear(m) : pass.call(co, m, ...a))

  let me = ''
  let n = 0 // 받은 데까지
  let at = 0 // 편집기에 넣은 데까지. 안 보낸 내 글은 이 위에서 쓴 것이다
  let last = 0
  const st = { line: [], since: 0 }
  let asked = false // 달라고 했고 아직 줄에 서지 못했다
  let left = false // 놓는다고 했고 아직 줄에 있다
  let wait = [] // 아직 편집기에 넣지 않은 남의 것 { n, who, ops, cur }
  const sent = [] // 보낼 기록들 { id, text, ops, media }. 맨 앞의 것만 보내고, 차례를 들으면 다음 것을 보낸다. 끊겼다 이어져도 순서가 바뀌지 않는다
  let parts = [] // 편집기가 나눠서 꺼내는 중인 것
  let busy = false // 편집기가 꺼낸 것을 보내려는 참
  let on = false
  let linked = false
  let here = new Set() // 지금 문서를 열어 둔 남들
  let users = []
  let sentAt = 0
  let heardAt = 0
  let noted = ''
  let dropped = -1
  let count = 0
  let timer = 0
  let stamp = Date.now()
  let quiet = 0 // 가만히 있기 시작한 때
  let born = -1 // 바탕과 기록만으로 열었으면 그때의 n. 이런 문서가 기준이다
  let told = -1
  const sums = new Map() // 남이 알려 준 문서의 요약: 사람 → { n, sum, sure }

  // 단추들의 모습과 고른 자리를 그리는 일은 남의 것을 막 넣어 아직 자리를 안 잡은 표 앞에서 멈춘다. 문서와는 상관없고 곧 다시 그리니 넘어간다
  for (const k of ['UpdateInterface', 'DrawSelectionOnPage']) {
    const draw = doc[k]
    doc[k] = function (...a) { try { return draw.apply(this, a) } catch { return undefined } }
  }

  // 넣지 못하는 것 하나 때문에 모두가 멈추지 않게, 그것만 건너뛴다. 누구나 같은 것을 건너뛴다
  const step = C.CCollaborativeChanges.prototype.Apply_Data
  C.CCollaborativeChanges.prototype.Apply_Data = function () { try { return step.call(this) } catch (e) { console.warn('함께 쓰기: 건너뜀', e); return false } }

  // 둘이 표의 줄을 나눠 다 지우면 줄이 없는 표가 남고, 그런 표가 든 문서는 아무도 못 연다.
  // 편집기가 되돌리기 뒤에 하는 정리(CorrectReveredChanges)를 남의 것을 넣은 뒤에도 한다. 저마다 고쳐도 같은 것을 없애는 일이라 한 번만 된다
  let torn = null // 정리할 것이 있는 고친 것들
  let holding = false
  const mend = () => {
    const tables = new Set()
    const boxes = new Set()
    for (const c of torn) {
      const x = c.GetClass()
      if (x instanceof W.CTable) tables.add(x)
      else if (x instanceof W.CTableRow) tables.add(x.Table)
      else if (isBox(x)) boxes.add(x)
    }
    torn = null
    H.Create_NewPoint(0, []) // 고른 자리는 비워 둔다. 망가진 표 안이면 읽다가 멈춘다
    for (const t of tables) {
      for (let i = t.Content.length - 1; i >= 0; i--) if (!t.Content[i].Content.length) t.private_RemoveRow(i)
      const i = t.Content.length ? -1 : t.Parent?.Content?.indexOf(t) ?? -1
      if (i < 0) continue
      t.Parent.Remove_FromContent(i, 1)
      boxes.add(t.Parent)
    }
    for (const b of boxes) if (bare(b)) b.Add_ToContent(b.Content.length, new w.AscWord.Paragraph(b, 0, 0, 0, 0, 0, false))
  }
  const isBox = (x) => x instanceof W.CDocument || x instanceof W.CDocumentContent
  // 아래에 문단이 없는 표 밑에는 글을 쓸 수 없다. 급하지 않으니 차례인 사람만 고친다
  const bare = (b) => !b.Content.length || (mine() && b.Content.at(-1) instanceof W.CTable && !(b.Parent instanceof W.CBlockLevelSdt))
  const fill = ce.Apply_OtherChanges
  ce.Apply_OtherChanges = function () {
    const from = this.CoHistory.Changes.length
    fill.call(this)
    const list = this.CoHistory.Changes.slice(from)
    if (!list.some((c) => {
      const x = c.GetClass()
      return x instanceof W.CTable || x instanceof W.CTableRow ? !x.Content.length : isBox(x) && bare(x)
    })) return
    torn = list
    if (!holding) { mend(); lay = true }
  }
  let lay = false // 정리했으면 처음부터 다시 그린다
  const redraw = doc.RecalculateByChanges
  doc.RecalculateByChanges = function (...a) {
    if (!lay && !torn) return redraw.apply(this, a)
    lay = false
    return torn ? undefined : doc.RecalculateFromStart()
  }
  // 정리한 것은 내 차례에 보낸다
  const hand = ce.Send_Changes
  ce.Send_Changes = function (...a) { if (mine() || !H.Have_Changes(true)) return hand.apply(this, a); return undefined }

  // 편집기가 일을 마친 뒤에. 여기서 탈이 나면 편집기가 저장 중인 채로 남는다
  const later = (fn) => queueMicrotask(() => { try { fn() } catch (e) { die(e.stack || e) } })
  // 탈이 난 뒤로 편집기가 내내 「하던 중」이면 멈춘 것이다. 꺼내기와 되돌리기는 여기서 바로 끝나므로, 오래 걸리면 탈이 난 소리가 없었어도 멈춘 것이다
  let hurt = 0
  const ouch = () => { hurt ||= Date.now() }
  w.addEventListener('error', ouch)
  const stuck = () => {
    if (co._state === C.ConnectionState.ClosedCoAuth) return true // 탈이 나 편집기가 스스로 함께 쓰기를 닫았다. 더는 써지지 않는다
    if (!api.canSave || (api.forceSaveUndoRequest && mine() && !api.isLongAction())) ouch()
    else if (!api.isLongAction() && !ce.Get_GlobalLock()) hurt = 0
    return hurt && Date.now() - hurt > HURT
  }

  const mine = () => st.line[0] === me && !left
  // 편집기에만 있는 내 글이 있나
  const have = () => H.Have_Changes(true) || !!api.forceSaveUndoRequest
  // 넣고 뺀 것은 글자마다의 자리를 적는다. 그 자리는 남의 것을 넣을 때마다 바뀌므로 지금 것을 쓴다
  const own = () => {
    const at = new Map()
    for (const c of Object.values(ce.m_aDC)) for (const e of c.m_oContentChanges.m_aChanges) at.set(e.m_pData, e.m_aPositions)
    const out = []
    for (const p of H.Points.slice(0, H.Index + 1)) for (const i of p.Items) {
      const d = i.Data
      if (d?.Type === D.historyitem_TableId_Description) continue
      if (!at.has(i)) { out.push(i.Binary.Len + ';' + H.BinaryWriter.GetBase64Memory2(i.Binary.Pos, i.Binary.Len)); continue }
      const was = [d.UseArray, d.PosArray]
      const m = new C.CMemory()
      d.UseArray = true
      d.PosArray = at.get(i)
      m.WriteString2(i.Class.Get_Id())
      m.WriteLong(d.Type)
      d.WriteToBinary(m)
      ;[d.UseArray, d.PosArray] = was
      const n = m.GetCurPosition()
      out.push(n + ';' + m.GetBase64Memory2(0, n))
    }
    return out
  }
  // 되살릴 내 글. 없으면 빈 글. ver = 몇 번째 기록 위에서 쓴 것인지
  const kept = () => {
    const s = sent.filter((x) => x.ops.length || x.media)
    const ops = own()
    return s.length || ops.length ? JSON.stringify({ ver: at, last, sent: s.map((x) => [x.id, x.text]), ops }) : ''
  }
  const send = (r) => {
    const id = ++last
    const text = JSON.stringify({ who: me, seen: n, id, ops: [], ...r })
    sent.push({ id, text, ops: r.ops || [], media: r.media })
    sentAt = Date.now()
    if (r.want) asked = true
    if (r.free) left = true
    if (sent.length === 1) post()
  }
  const post = () => { if (sent.length) say({ k: 'send', id: sent[0].id, text: sent[0].text, kept: kept() }) }
  const die = (why) => {
    if (!on) return
    on = false
    clearInterval(timer)
    say({ k: 'dead', why: String(why), kept: kept(), spot: spot() })
  }

  // ─── 편집기에 넣기 ───

  const feed = (list) => {
    for (const x of list) {
      count += x.ops.length
      toEd({
        type: 'saveChanges', changes: x.ops.map((c) => ({ change: JSON.stringify(c), user: x.who, useridoriginal: x.who, time: Date.now() })), changesIndex: count, locks: {}, endSaveChanges: true,
        excelAdditionalInfo: x.cur && x.who !== me ? JSON.stringify({ UserId: x.who, UserShortId: x.who, CursorInfo: x.cur }) : undefined,
      })
    }
  }
  const level = () => { if (!wait.length && !ce.Have_OtherChanges()) at = n }
  // 편집기가 글꼴과 그림을 받는 동안은 기다린다
  const calm = async () => { for (let i = 0; i < 1000 && ce.Get_GlobalLock(); i++) await new Promise((ok) => { setTimeout(ok, 20) }) }

  // 할 일이 있으면 한다: 남의 것 넣기, 내 것 보내기, 차례 달라고 하기
  function pump(now) {
    if (!on || busy || !api.canSave || api.isLongAction()) return
    try {
      const h = have()
      if (h && !mine()) {
        if (!asked && !st.line.includes(me)) send({ want: 1 })
        return
      }
      if (h && sent.some((x) => x.ops.length)) return // 앞의 것이 닿은 뒤에 모아서
      const hurry = now || api.forceSaveUndoRequest // 되돌리기를 기다리는 동안은 글이 안 쳐진다
      if (h ? !hurry && Date.now() - sentAt < GAP : !wait.length && !ce.Have_OtherChanges()) return
      feed(wait.splice(0))
      doc.Continue_FastCollaborativeEditing()
      level()
    } catch (e) { die(e.stack || e) }
  }
  // 달라는 사람이 있으면 내 것을 마저 보내며 놓는다
  let late = 0
  function yieldTo() {
    if (!mine() || busy || st.line.length < 2 || sent.some((x) => x.ops.length)) return
    if (!have()) return send({ free: 1 })
    pump(true)
    if (mine() && !late) late = setTimeout(() => { late = 0; if (mine() && st.line.length > 1) { pump(true); if (!busy && mine()) send({ free: 1 }) } }, STUCK)
  }
  function tick() {
    if (!on) return
    pump()
    if (stuck()) return die('STUCK')
    // 맨 앞사람이 답이 없다
    const head = st.line[0]
    const k = st.line.indexOf(me)
    if (linked && k > 0 && dropped !== st.since && Date.now() - heardAt > (here.has(head) ? DEAF : GONE) * k) {
      dropped = st.since
      send({ drop: head, since: st.since })
    }
    // 보내지 못하고 있는 글을 이 컴퓨터에 적어 둔다
    const p = H.Points[H.Index]
    const mark = `${H.Index}:${p?.Items.length || 0}:${at}:${sent.length}`
    if (mark !== noted) { noted = mark; if (have()) say({ k: 'kept', kept: kept() }) }
    if (!linked || !here.size || have() || sent.length || at !== n) quiet = Date.now()
    else if (told !== n && Date.now() - quiet > STILL) {
      told = n
      sums.set(me, { n, sum: sumUp(), sure: born === n })
      say({ k: 'at', text: '#' + JSON.stringify(sums.get(me)) })
      match()
    }
  }

  // 글과 표·그림의 수만 본다. 눈에 안 띄는 모양은 받는 쪽에서 조금 달라지기도 한다
  const sumUp = () => {
    let h = 5381
    const add = (t) => { for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) | 0 }
    const all = doc.GetAllParagraphs({ All: true })
    for (const p of all) add(p.GetText() + '\n')
    return [h, all.length, doc.GetAllTables().length, doc.GetAllDrawingObjects().length].join()
  }
  // 남과 다르면 새로 연다. 새로 연 것과 다르면 그쪽이 맞고, 아니면 수가 적은 쪽이 새로 연다
  function match() {
    const own = sums.get(me)
    if (!own || own.n !== n || own.sure) return
    const all = [...here].map((id) => sums.get(id)).filter((x) => x?.n === n)
    const num = (sum) => all.filter((x) => x.sum === sum).length
    const sure = all.find((x) => x.sure)
    if (sure ? sure.sum !== own.sum : all.some((x) => x.sum !== own.sum && num(x.sum) > num(own.sum))) die('DIFF')
  }

  // ─── 편집기가 한 말 ───

  function hear(m) {
    if (m.type === 'isSaveLock') toEd({ type: 'saveLock', saveLock: false })
    else if (m.type === 'unSaveLock' || m.type === 'unLockDocument') { if (m.type === 'unSaveLock' || m.isSave) later(() => toEd({ type: 'unSaveLock', index: -1, time: -1 })) } else if (m.type === 'getLock') {
      // 글자만 친 것이 아니면 편집기가 고칠 곳(표, 문단 따위)을 잠가도 되는지 묻는다. 늘 된다고 한다. 둘이 같은 곳을 고쳤으면 섞이는 대로 둔다
      // 나중 사람의 것을 되돌리면 그 뒤에 친 글까지 사라진다
      const id = api.CoAuthoringApi.getUserConnectionId()
      later(() => toEd({ type: 'getLock', locks: Object.fromEntries(m.block.map((b) => [b, { user: id, time: Date.now(), block: b }])) }))
    } else if (m.type === 'cursor') { if (on) say({ k: 'at', text: m.cursor }) } else if (m.type === 'saveChanges') {
      parts.push(...JSON.parse(m.changes))
      if (!m.endSaveChanges) return later(() => toEd({ type: 'savePartChanges', changesIndex: -1 }))
      const ops = parts
      parts = []
      const cur = m.excelAdditionalInfo ? JSON.parse(m.excelAdditionalInfo).CursorInfo : undefined
      count += ops.length
      busy = true
      later(() => { // 편집기가 보낸 것으로 정리를 마친 뒤에
        busy = false
        toEd({ type: 'unSaveLock', index: -1, time: Date.now() })
        if (ops.length && on) send({ ops, cur, ...(st.line.length > 1 && { free: 1 }) })
      })
    }
    return undefined
  }

  // ─── 보던 자리 ───

  // 문서를 새로 열 때 커서와 보던 높이를 잇는다. 커서는 몇 번째 문단의 몇 번째 글자처럼 수로 적는다
  const spot = () => { try { return { y: api.WordControl.m_dScrollY, at: doc.GetDocPosType() ? null : doc.GetContentPosition(false).map((x) => x.Position) } } catch { return null } }
  function go({ y, at }) {
    try {
      if (at) {
        const pos = []
        let c = doc
        for (const i of at) {
          if (!c?.Content || i > c.Content.length) return
          pos.push({ Class: c, Position: i })
          c = c.Content[i]
          if (c instanceof W.CTableCell) c = c.Content
        }
        doc.RemoveSelection()
        doc.SetContentPosition(pos, 0, 0)
        doc.UpdateSelection()
      }
      setTimeout(() => { if (on) api.WordControl.m_oScrollVerApi?.scrollToY(y) }, 50)
    } catch { /* 맨 위부터 */ }
  }

  // ─── 앱이 시킨 것 ───

  // 기록 한 줄. 편집기에는 모아 두었다가 넣는다
  function take(r) {
    n++
    const was = st.line[0]
    const ok = rule(st, r, n)
    if (was !== st.line[0] || r.who === was || (r.who === me && r.want)) heardAt = Date.now() // 내가 줄에 선 때부터 센다
    if (r.who === me) {
      if (ok && !sent.some((x) => x.id === r.id)) return die('LOST') // 편집기에 없는 내 것이다
      if (r.ops.length && !ok) return die('TURN') // 그 사이 남에게 차례가 넘어갔다. 새로 열어 그 위에 다시 얹는다
      if (sent[0]?.id <= r.id) {
        while (sent[0]?.id <= r.id) sent.shift()
        post()
      }
      if (r.want) asked = false
      if (r.free) left = false
    } else {
      for (const [k, v] of Object.entries(r.media || {})) put(k, bin(v))
      if (ok && sent.some((x) => x.ops.length)) { n--; return die('TURN') }
      if (ok) wait.push({ n, who: r.who, ops: r.ops, cur: r.cur })
    }
    if (ok && r.who !== me) return undefined
    level()
    return undefined
  }

  const DO = {
    // 바탕 위에 그동안의 기록과 안 보낸 내 글을 얹는다
    async open({ me: who, at: from, last: l, ops, kept: k, spot: s }) {
      me = who
      n = at = from
      const mark = k ? JSON.parse(k) : null
      last = Math.max(l, mark?.last || 0)
      const rows = []
      const got = new Set() // 받아들여진 내 것
      const known = new Set() // 서버에 닿은 내 것
      for (const t of ops) {
        const r = JSON.parse(t)
        n++
        if (r.who === me) known.add(r.id)
        for (const [name, v] of Object.entries(r.media || {})) put(name, bin(v))
        if (!rule(st, r, n)) { if (r.who === me && r.media) got.add(r.id); continue }
        if (r.who === me) got.add(r.id)
        rows.push({ n, who: r.who, id: r.id, ops: r.ops, cur: r.cur })
      }
      for (const x of mark?.sent || []) x[2] = JSON.parse(x[1])
      const mineToo = new Set(mark?.sent.map((x) => x[0]))
      // 안 닿은 내 글 앞에 남의 것이 끼어들었거나 차례가 지나 버려졌으면 새로 보낸다
      const mid = mark ? rows.findIndex((x) => x.n > mark.ver && !(x.who === me && mineToo.has(x.id))) : -1
      const miss = (mark?.sent || []).filter(([id]) => !got.has(id))
      const over = mid >= 0 || miss.some(([id]) => known.has(id))
      const redo = over ? miss : []
      for (const [, , x] of miss) for (const [name, v] of Object.entries(x.media || {})) put(name, bin(v))
      const back = [...redo.flatMap((x) => x[2].ops), ...(mark?.ops || [])]
      const cut = back.length && mid >= 0 ? mid : rows.length
      api.asc_SetFastCollaborative(true)
      api.SetCollaborativeMarksShowType(-1) // 남이 쓴 글에 색을 칠하지 않는다
      await apply(rows.slice(0, cut))
      if (!over) { // 닿았는지 모르는 것은 그대로 다시 보낸다. 서버가 두 번 온 것을 알아본다
        await apply(miss.map((x) => x[2]))
        sent.push(...miss.map(([id, text, x]) => ({ id, text, ops: x.ops, media: x.media })))
      }
      at = cut < rows.length ? rows[cut].n - 1 : n
      if (back.length) await restore(back)
      wait = rows.slice(cut)
      if (!back.length && !wait.length && !sent.length && !have()) born = n
      on = true
      heardAt = Date.now()
      if (s) go(s)
      for (const [, , x] of redo) if (x.media) send({ media: x.media })
      timer = setInterval(tick, 100)
      pump(true)
    },
    async put({ ops }) {
      for (const t of ops) { if (!on) return; take(JSON.parse(t)) }
      yieldTo()
      pump(mine() && st.line.length > 1)
    },
    async again() { post() },
    // leave = 문서를 떠난다. 차례까지 놓는다
    async flush({ leave } = {}) {
      pump(true)
      while (busy) await null
      if (leave && !have() && !left && (asked || st.line.includes(me))) send({ free: 1 })
      return { idle: !on || (!have() && !sent.some((x) => x.ops.length || x.media) && !(leave && sent.length)) }
    },
    async stop() {
      clearInterval(timer)
      on = false
      const k = kept()
      return { idle: !k, kept: k, spot: spot() }
    },
    async at({ who, text }) {
      if (!on) return
      if (text[0] === '#') { sums.set(who, JSON.parse(text.slice(1))); if (told === n && !have()) match() } else toEd({ type: 'cursor', messages: [{ cursor: text, time: Date.now(), user: who, useridoriginal: who }] })
    },
    async peers({ list, on: l }) {
      linked = l
      const was = users
      users = list
      here = new Set(list.map((x) => x.id))
      told = -1 // 새로 온 사람과도 견준다
      for (const x of was) if (!here.has(x.id)) doc.Remove_ForeignCursor(x.id)
      co._onConnectionStateChanged({ participantsTimestamp: ++stamp, participants: [...us, ...list.map((x, i) => ({ id: x.id, idOriginal: x.id, username: x.name, indexUser: i + 2, connectionId: x.id, isCloseCoAuthoring: false, view: false }))] })
      for (const x of list) color(x)
      if (l) heardAt = Date.now()
    },
    // 모두 보낸 뒤의 문서만 바탕이 된다
    async base() {
      level()
      if (have() || sent.some((x) => x.ops.length || x.media) || at !== n || ce.Get_GlobalLock()) return null
      const to = n
      const bytes = pack()
      return { n: to, bytes: new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) }
    },
    look: async () => ({ n, at, ...st, wait: wait.length, sent: sent.length, on, have: have(), lock: ce.Get_GlobalLock(), can: api.canSave, busy, asked, left, long: api.isLongAction(), undo: !!api.forceSaveUndoRequest, told, sums: [...sums], sum: sumUp() }),
  }
  // 편집기가 그 사람에게 정해 준 색을 앱의 색으로 바꾼다
  const color = (x) => {
    const c = parseInt(x.color.slice(1), 16)
    for (const dark of [true, false]) Object.assign(C.getUserColorById(x.id, null, dark), { r: c >> 16, g: c >> 8 & 255, b: c & 255 })
  }
  async function apply(rows) {
    if (!rows.length) return
    feed(rows)
    ce.Apply_Changes()
    await calm()
  }
  // 안 보낸 내 글을 되살린다: 남의 것처럼 넣은 뒤, 엔진의 목록에서 「내가 아직 안 보낸 것」으로 옮긴다
  async function restore(list) {
    const seen = ce.CoHistory.Changes.length
    const raw = list.map((t) => ({ t, head: read(t) })).filter((x) => x.head)
    holding = true
    try { await apply([{ who: me, ops: raw.map((x) => x.t) }]) } finally { holding = false }
    const got = ce.CoHistory.Changes.splice(seen)
    H.Create_NewPoint(D.historydescription_Document_AddLetter ?? 0)
    const items = H.Points[H.Index].Items
    let i = 0
    for (const c of got) {
      const cls = c.GetClass()
      while (i < raw.length && (raw[i].head.id !== cls.Get_Id() || raw[i].head.type !== c.Type)) i++
      if (i === raw.length) break
      const b = bin(raw[i++].t.split(';')[1])
      const pos = H.BinaryWriter.GetCurPosition()
      for (const v of b) H.BinaryWriter.WriteByte(v)
      const item = { Class: cls, Data: c, Binary: { Pos: pos, Len: b.length }, NeedRecalc: true }
      items.push(item)
      if (c.IsContentChange()) {
        const e = new C.CContentChangesElement(c.IsAdd() ? C.contentchanges_Add : C.contentchanges_Remove, 0, c.GetItemsCount(), item)
        e.m_aPositions = c.PosArray.slice()
        cls.Add_ContentChanges(e)
        ce.Add_NewDC(cls)
      }
      if (c.IsPosExtChange?.()) ce.AddPosExtChanges(item, c)
    }
    if (torn) { mend(); doc.RecalculateFromStart() }
  }
  const read = (t) => {
    const b = bin(t.split(';')[1])
    const r = new C.FT_Stream2(b, b.length)
    const id = r.GetString2()
    const type = r.GetLong()
    return type === D.historyitem_TableId_Description ? null : { id, type }
  }

  return { DO, media: (name, bytes) => { if (on) send({ media: { [name]: b64(bytes) } }) }, end: () => { on = false; clearInterval(timer); clearTimeout(late) } }
}
