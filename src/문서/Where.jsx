// 문서 위쪽 줄: 폴더와 파일 이름. 문서 내용에서 뽑은 제목은 쓰지 않는다
import { Icon } from '../공통/ui.jsx'
import { Kind } from '../목록/Row.jsx'

// dirs = 폴더들, name = 파일 이름(아직 파일이 없으면 null, 그때는 as 를 보인다), ext = 형식, page = 모아 둔 파일이면 보이는 쪽, at = 이력에서 고른 때
export default function Where({ dirs, name, as, ext, page, at }) {
  return (
    <h1 className="ttl" title={[...dirs, name || '새 파일'].join(' / ') + (page ? `, ${page}페이지` : '')}>
      <span className="in"><Icon name="folder" /><span>{dirs.join(' / ')}</span></span>
      <span className="nm"><Kind x={{ ext: ext || name.split('.').pop(), name }} /><b>{name || as}</b></span>
      {at && <span className="when num">{at}</span>}
    </h1>
  )
}
