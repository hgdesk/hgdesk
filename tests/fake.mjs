// 시험에 쓰는 가짜 한글 문서 만들기(모두 지어낸 내용). node tests/fake.mjs <폴더>
// 몇 번을 만들어도 같은 이름과 같은 내용이 나온다. truth.json 은 파일마다 든 서류의 정답
import fs from 'node:fs'
import path from 'node:path'
import { engine } from './engine.mjs'

const OUT = process.argv[2]
if (!OUT) { console.log('만들 폴더를 정해 주세요: node tests/fake.mjs <폴더>'); process.exit(1) }
const m = await engine()
fs.mkdirSync(OUT, { recursive: true })

let seed = 1224
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1))
const pick = (a) => a[ri(0, a.length - 1)]
const THINGS = ['복사용지', '프린터 토너', '작업 장갑', '정수기', '소화기', '현수막', '난방유', '차량']
const PEOPLE = ['김가람', '이나래', '박다솔', '최한별']
const won = () => (ri(1, 900) * 1000).toLocaleString('en') + '원'
const day = () => `2026.${ri(1, 12)}.${ri(1, 28)}.`
const rep = (k, n) => Array(n).fill(k)

// 위에서 아래로 써 내려가는 문서 하나
class Writer {
  constructor() {
    this.d = m.HwpDocument.createEmpty()
    this.d.createBlankDocument()
    this.p = 0
    this.fresh = true // 아직 안 쓴 빈 문단에 있다
  }

  para(t) {
    if (!this.fresh) {
      this.d.splitParagraph(0, this.p, this.d.getParagraphLength(0, this.p))
      this.p = this.d.getParagraphCount(0) - 1
    }
    this.fresh = false
    if (t) this.d.insertText(0, this.p, 0, t)
  }

  big(t, size = 2000) {
    this.para(t)
    this.d.applyCharFormat(0, this.p, 0, [...t].length, JSON.stringify({ fontSize: size, bold: true }))
  }

  page() {
    this.d.insertPageBreak(0, this.p, this.d.getParagraphLength(0, this.p))
    this.p = this.d.getParagraphCount(0) - 1
    this.fresh = true
  }

  // size = 첫 칸 글자 크기
  table(rows, size) {
    this.para('')
    const r = JSON.parse(this.d.createTable(0, this.p, 0, rows.length, rows[0].length))
    const para = r.paraIdx ?? r.para_idx ?? this.p
    const control = r.controlIdx ?? r.control_idx ?? 0
    rows.flat().forEach((t, i) => { if (t) this.d.insertTextInCell(0, para, control, i, 0, 0, t) })
    this.p = this.d.getParagraphCount(0) - 1
    this.fresh = false
    if (!size) return
    const c = JSON.parse(this.d.getControls()).filter((x) => x.ctrlId === 'tbl').at(-1)
    this.d.applyCharFormatInCell(0, c.para, c.controlIndex, 0, 0, 0, [...rows[0][0]].length, JSON.stringify({ fontSize: size, bold: true }))
  }

  save(name) {
    fs.writeFileSync(path.join(OUT, name), name.endsWith('x') ? this.d.exportHwpx() : this.d.exportHwp())
    this.d.free()
  }
}

const KINDS = {
  구입품의서(w, t) {
    w.big('구 입 품 의 서')
    w.table([['담당', '팀장', '원장'], ['', '', '']])
    w.table([['문서번호', '총무-' + ri(1, 300), '기안일', day()], ['제 목', t + ' 구입', '업체명', pick(['가나상사', '다라전산'])]])
    w.para('아래와 같이 구입하고자 합니다.')
    w.table([['품목', '수량', '단가', '금액'], ...Array.from({ length: ri(1, 4) }, () => [pick(THINGS), ri(1, 9) + '', won(), won()]), ['합계', '', '', won()]])
  },
  내부결재(w, t) {
    w.big('가온복지시설', 2200)
    w.table([['수신', '내부기안'], ['(경유)', ''], ['제목', t + ' 관련']])
    w.para(`1. 관련: 총무-${ri(1, 99)}(${day()})`)
    w.para(`2. ${t} 건을 아래와 같이 시행하고자 합니다.`)
    w.para(`  가. 예산: ${won()}`)
    if (rnd() < 0.4) w.table([['품명', '산출내역', '금액'], [pick(THINGS), '2개', won()]])
    w.table([['기안자', pick(PEOPLE), '팀장', '', '원장', ''], ['협조자', '', '시행', '운영-' + ri(1, 300), '접수', '']])
  },
  휴가원(w) {
    w.table([['휴 가 원', '', '', ''], ['결재', '담당', '팀장', '원장'], ['소속', pick(['운영팀', '생산팀']), '성명', pick(PEOPLE)], ['기간', day(), '종류', '연차'], ['사유', '개인 사정', '연락처', '']])
    w.para('위와 같이 휴가를 신청합니다.')
    w.para(day())
  },
  회의록(w) {
    w.para('회 의 록')
    w.para('일시: ' + day() + ' 14:00')
    w.para('장소: 2층 회의실')
    w.para('참석자: ' + PEOPLE.slice(0, ri(2, 4)).join(', '))
    w.para('회의 내용')
    for (let i = 0; i < ri(2, 6); i++) w.para(`${i + 1}. ${pick(THINGS)} 이야기를 나눔`)
  },
  시간외근무(w) {
    w.table([['시간외근무 업무보고서', '팀장', '원장'], ['', '', '']], 2000)
    w.para('■ 연번 :')
    w.para('■ 일자 : 2025년   월   일')
    for (let i = 0; i < 10; i++) {
      w.table([['근 무 자', '부 서 명', ''], ['', '성   명', '(인)'], ['업무내역', '', '']])
      w.para('')
    }
  },
}

const truth = {}
// 서류를 차례로 담은 파일 하나. tight = 두 건마다 한 쪽
function add(name, kinds, tight) {
  const w = new Writer()
  kinds.forEach((k, i) => {
    if (i && !(tight && i % 2)) w.page()
    KINDS[k](w, k === '시간외근무' ? '' : pick(THINGS))
  })
  w.save(name)
  truth[name] = kinds
}
const ext = () => (rnd() < 0.5 ? '.hwp' : '.hwpx')

add('구입품의서 2025.hwp', rep('구입품의서', 12))
add('구입품의서 2026.hwpx', rep('구입품의서', 9))
add('내부결재 모음.hwp', rep('내부결재', 14))
add('휴가원 한 쪽에 둘.hwp', rep('휴가원', 8), true)
add('회의록 모음.hwpx', rep('회의록', 6))
add('2월 서류 섞음.hwp', ['내부결재', '구입품의서', '내부결재', '휴가원', '구입품의서', '내부결재'])
add('섞음 하나씩.hwpx', ['구입품의서', '휴가원', '내부결재'])
for (let i = 0; i < 8; i++) add(`${pick(THINGS)} 구입 ${i + 1}${ext()}`, ['구입품의서'])
for (let i = 0; i < 8; i++) add(`${pick(THINGS)} 내부결재 ${i + 1}${ext()}`, ['내부결재'])
for (let i = 0; i < 5; i++) add(`회의 ${i + 1}${ext()}`, ['회의록'])
for (let i = 0; i < 4; i++) add(`휴가 ${pick(PEOPLE)} ${i + 1}${ext()}`, ['휴가원'])
for (let i = 0; i < 4; i++) {
  const w = new Writer()
  const name = `안내문 ${i + 1}.hwp`
  for (let j = 0; j < ri(4, 40); j++) w.para(`${pick(THINGS)} ${pick(['점검이', '교체가', '정리가', '확인이'])} ${pick(['끝났습니다', '남았습니다', '필요합니다'])} ${ri(1, 99)}번 자리 ${pick(PEOPLE)} 담당`)
  w.save(name)
  truth[name] = ['모름']
}
add('시간외 한 건.hwp', ['시간외근무'])
add('시간외 세 건.hwpx', rep('시간외근무', 3))
{
  const w = new Writer()
  w.big('2021년 운영계획', 2800)
  w.page()
  for (let i = 0; i < 30; i++) {
    w.para(`${i + 1}. ${pick(THINGS)} 사업`)
    w.table([['담당부서/직위', '운영팀 팀장', '담당자', pick(PEOPLE)], ['선정기준', '내용', '예산', won()], ['기간', day(), '비고', '']])
    if (i % 2) w.page()
  }
  w.save('운영계획.hwp')
  truth['운영계획.hwp'] = ['모름']
}

fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify(truth))
console.log(`${Object.keys(truth).length}개 파일, ${Object.values(truth).flat().length}건`)
