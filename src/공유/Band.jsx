// 공동작업 문서 위의 띠. 함께 쓰는 데 탈이 났을 때만 보인다: 쓰던 글이 어떻게 되는지
const APART = '올리지 못한 글은 따로 저장해 주세요'
const TEXT = {
  off: '인터넷 연결이 끊겼습니다. 지금 쓰는 글은 다시 연결되면 합쳐집니다',
  barred: '이 인터넷에서는 함께 쓸 수 없습니다. 다른 인터넷에 연결해 주세요',
  full: '지금은 올릴 수 없습니다. 쓰는 글은 이 컴퓨터에 보관했다가 다시 올립니다',
  old: '한결데스크가 업데이트됐습니다. 새로고침하면 쓰던 글이 합쳐집니다',
  over: `공동작업이 끝났습니다. ${APART}`,
  out: `공동작업에서 빠졌습니다. ${APART}`,
  lost: `오래 끊겨 있어 합칠 수 없습니다. ${APART}`,
  missed: `마감이 지나 합칠 수 없습니다. ${APART}`,
  late: '마감이 지나 볼 수만 있습니다',
  mine: '마감이 지났습니다. [끝내기]를 누르면 내 폴더에 저장됩니다',
  out1: '마감이 지났습니다. [내보내기]를 눌러 파일로 저장해 주세요', // 휴대폰. 넣을 폴더가 없다
}
export const banded = (x) => x.state in TEXT

// x = useShare 가 준 것
export default function Band({ x }) {
  const { state, s, busy } = x
  return (
    <div className="band" role="status">
      <span>{TEXT[state === 'over' && s.over === 'no' ? 'out' : state === 'lost' && s.late ? 'missed' : state === 'late' && s.owner ? s.place ? 'mine' : 'out1' : state]}</span>
      {state === 'old' && <button className="primary" onClick={x.refresh} disabled={busy}>새로고침</button>}
      {(state === 'over' || state === 'lost') && <button className="primary" onClick={x.apart} disabled={busy}>따로 저장</button>}
    </div>
  )
}
