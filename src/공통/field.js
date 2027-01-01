// 문서 밖의 글 쓰는 칸(찾기, 이름 바꾸기, 창의 칸)인가
export const field = (e) => !!e?.matches?.('input,textarea,select') && !e.closest('.work')
// 지금 그런 칸에 글을 치고 있거나 앱 창이 떠 있는가. 그동안 문서는 자판을 가져가지 않는다
export const writing = () => field(document.activeElement) || !!document.querySelector('dialog[open]')
