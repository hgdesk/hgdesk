// 메인 화면: 연 문서가 없을 때 보이는 앱 소개와 공동작업, 기능
import { APP_NAME, SOURCE_URL, WORD_BASE } from '../config.js'
import { Icon } from '../공통/ui.jsx'
import { DESKS, H, UP } from '../입장/desks.js'

const STEPS = [
  ['시작', '문서를 열고 [공동작업 시작]을 누릅니다'],
  ['초대', '초대 번호를 알려 주고 허락합니다'],
  ['끝내기', '내 폴더에 저장하고 인터넷에서 지웁니다'],
]
// 같은 한글 문서를 띄운 책상 셋(입장 화면의 것)
const TEAM = [0, 3, 6].map((i) => DESKS[i]).map((d) => `<svg viewBox="0 ${-UP} ${d.w} ${H}">${d.svg}</svg>`).join('')

const DOES = [
  ['pages', '문서 찾기', '파일 이름을 몰라도 본문에 있는 낱말로 찾습니다'],
  ['page', '한글(hwp, hwpx)', '문서를 바로 고치고 PDF로도 저장합니다'],
  ['sheet', '엑셀(xls, xlsx)', '수식, 서식, 차트를 고칩니다'],
  ['word', '워드(doc, docx)', '글과 표를 고칠 수 있습니다'],
  ['pdf', 'PDF', '쪽을 정리하고 글자를 고칩니다. 형광펜, 메모, 도장도 넣습니다'],
  ['text', 'md', '왼쪽에 글을 쓰면 오른쪽에 완성된 모양이 보입니다'],
  ['newPage', '새 문서', '빈 문서나 정부 서식 38개 중에서 골라 시작합니다'],
  ['mail', '메일', '지금 보는 문서를 네이버, 다음, 지메일에 바로 첨부합니다'],
  ['bin', '이력과 휴지통', '문서를 고치기 전으로 되돌리고 지운 파일을 되살립니다'],
]

export default function Home() {
  return (
    <main className="home">
      <div>
        <h1>{APP_NAME}<small className="beta">시험판</small></h1>
        <p>내 폴더에 있는 한글(hwp, hwpx), 엑셀(xls, xlsx), 워드(doc, docx), PDF, md 문서를 한곳에서 찾고 고칩니다.<br />문서에 초대해 함께 작성하세요. 시험판이니 중요한 문서는 사본을 따로 두고 쓰세요.</p>
        <section className="team">
          <div><h2>공동작업</h2><p>한글(hwp, hwpx), 엑셀(xlsx), 워드(docx) 문서를 다섯 명까지 실시간으로 함께 고치고 대화합니다.</p></div>
          <div className="desks" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TEAM }} />
          <ol>{STEPS.map(([name, text]) => <li key={name}><h3>{name}</h3><p>{text}</p></li>)}</ol>
        </section>
        <ul>{DOES.map(([icon, name, text]) => <li key={name}><Icon name={icon} size={32} /><div><h2>{name}</h2><p>{text}</p></div></li>)}</ul>
        <div className="links"><a href="/privacy" target="_blank">개인정보 처리방침</a><a href={SOURCE_URL} target="_blank" rel="noreferrer">소스</a><a href={WORD_BASE + '/NOTICE.txt'} target="_blank" rel="noreferrer">워드 편집기 소스</a></div>
      </div>
    </main>
  )
}
