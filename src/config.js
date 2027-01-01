export const APP_NAME = '한결데스크'

// 공동작업(파일에 사람을 초대해 함께 쓰고 이야기하기). 1/1 부터 www 에도 있다. 서버는 server/
export const SHARE = true

// 함께 쓰기가 든 한글 편집기와 엔진이 올라 있는 곳. 올리기는 tools/put-editor.mjs share, 원본은 ../rhwp-live
// 앞 이름이 없는 주소는 전자결재 한결이 쓴다. 여기 것을 올려도 결재 화면이 바뀌지 않게 나눠 두었다. share 는 올리기 전에 써 보는 곳(npm run build:share)
export const EDITOR_BASE = `https://${import.meta.env.MODE === 'share' ? 'share' : 'room'}.hangyeol-desk-editor.pages.dev`

// 워드 편집기가 올라 있는 곳. 담기는 tools/put-word.mjs, 원본은 word/ 와 CryptPad 의 브라우저판
export const WORD_BASE = 'https://word.hangyeol-desk-editor.pages.dev'

// 한결데스크 소스(AGPL-3.0: 서비스를 쓰는 사람이 소스를 찾을 수 있게 한다)
export const SOURCE_URL = 'https://github.com/hgdesk/hgdesk'

// 함께 쓰는 판. 한글·워드 편집기나 엑셀 엔진, 공유/live.js 를 바꿔 올릴 때 1 올린다. 같은 방에 판이 다른 사람이 섞이면 옛 판에게 새로고침하라고 한다
// 전 것으로 되돌려 올릴 때도 줄이지 말고 1 올린다
export const LIVE_VERSION = 3

// 읽는 방법(읽기/ 폴더)을 고치면 1 올린다. 그러면 기억해 둔 결과를 버리고 다시 읽는다
export const READ_VERSION = 1
