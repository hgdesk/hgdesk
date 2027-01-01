// 목록의 문서 한 줄
import { memo } from 'react'
import { isExcel, isHwp, isMd, isPdf, isWord } from '../공통/kind.js'
import { Icon } from '../공통/ui.jsx'
import { finder, hitLine, stamp, won } from './docs.js'

export function Mark({ text, ws }) {
  if (!ws.length || !text) return text
  return text.split(finder(ws)).map((t, i) => (i % 2 ? <mark key={i}>{t}</mark> : t))
}

export const Kind = ({ x, many }) => (x.excel || isExcel('.' + x.ext) ? <Icon name="sheet" label="엑셀" /> : isWord('.' + (x.ext || x.name)) ? <Icon name="word" label="워드" /> : isMd('.' + (x.ext || x.name)) ? <Icon name="text" label="md" /> : isPdf('.' + (x.ext || x.name)) ? <Icon name="pdf" label="PDF" /> : <Icon name={many ? 'pages' : 'page'} />)

// 파일 한 줄: 이름과 수정한 날짜(정부 서식은 별지 번호). 탐색기처럼. 고른 줄 끝에는 삭제 그림
// pick = 여러 개를 고를 때 고른 것, cut = 잘라내 붙여넣기를 기다리는 것
export const File = memo(function File({ x, name, on, onOpen, onDelete, onMenu, tag, pick, cut }) {
  const [day, time] = x.file ? stamp(x.file.mtime) : []
  return (
    <li className={'row' + (on ? ' on' : '') + (pick ? ' pick' : '') + (cut ? ' cut' : '')} onContextMenu={onMenu && ((e) => onMenu(e, x))}>
      <button className="open" onClick={(e) => onOpen(x, e)} aria-current={on || undefined} aria-pressed={pick || undefined} title={x.file ? `${name}\n수정한 날짜: ${day} ${time}` : x.no ? `${name}\n${x.law} 별지 ${x.no}서식` : name}>
        <Kind x={x} many={!!x.file && x.of > 1} />
        <span className="w t num"><b>{name}</b>{x.file && <time>{day}<i> {time}</i></time>}{x.no && <time>{x.no}</time>}</span>
      </button>
      {tag && <span className="tag ing">{tag}</span>}
      {on && onDelete && <button className="del" onClick={() => onDelete(x)} aria-label={name + ' 삭제'} title="삭제"><Icon name="binRed" size={22} /></button>}
    </li>
  )
})

// 문서 한 줄: 제목과 건명, 날짜. 찾을 때와 묶어 볼 때
export const Row = memo(function Row({ x, on, ws, onOpen, tag }) {
  const hit = hitLine(x, ws)
  return (
    <li className={'row' + (on ? ' on' : '')}>
      <button className="open" onClick={() => onOpen(x)} aria-current={on || undefined}>
        <Kind x={x} />
        <span className="w">
          <span className="t num"><b><Mark text={x.title} ws={ws} /></b>{!hit && x.won > 0 && <span>{won(x.won)}원</span>}</span>
          <span className="s num">
            <span className="g"><Mark text={(!isHwp(x.name) ? [hit, x.sub] : [x.sub, hit]).filter(Boolean).join(', ') || (x.day ? '' : '날짜 없음')} ws={ws} /></span>
            {x.day && <span>{x.day.join('.')}.</span>}
          </span>
        </span>
      </button>
      {tag && <span className={'tag' + (tag.endsWith(' 중') ? ' ing' : '')}>{tag}</span>}
    </li>
  )
})
