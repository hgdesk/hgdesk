// md 글을 화면에 보일 모양으로. 파일 속의 코드가 앱에서 돌거나 바깥에서 무엇을 불러오지 못하게, 정한 것만 남긴다
import DOMPurify from 'dompurify'
import { Marked } from 'marked'

const TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'ins', 'mark', 'sub', 'sup', 'kbd', 'div', 'span', 'details', 'summary', 'input']
const PLAIN = ['align', 'colspan', 'rowspan', 'start', 'type', 'checked', 'open'] // 주소가 아닌 것

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const md = new Marked({ gfm: true, renderer: { image: ({ text, href }) => `<span>[그림: ${esc(text || href)}]</span>` } })
const wash = DOMPurify(window)
wash.addHook('afterSanitizeAttributes', (n) => {
  if (n.tagName === 'A' && n.hasAttribute('href')) {
    n.setAttribute('target', '_blank')
    n.setAttribute('rel', 'noopener noreferrer')
  }
  if (n.tagName === 'INPUT') { // 할 일 목록의 네모 칸. 보기만 한다
    n.setAttribute('type', 'checkbox')
    n.setAttribute('disabled', '')
  }
})

export const toHtml = (text) => wash.sanitize(
  md.parse(text.replace(/^---\n([\s\S]*?)\n---(\n|$)/, '~~~~\n$1\n~~~~\n')), // 맨 앞 설정 칸은 글 그대로 보인다
  { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ['href', ...PLAIN], ADD_URI_SAFE_ATTR: PLAIN, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i },
)
