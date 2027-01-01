// 파일 이름으로 종류를 가른다
const DOC = /\.(hwpx?|xls[xm]?|docx?|md|pdf)$/i
export const isDoc = (name) => DOC.test(name) && !name.startsWith('~$') // ~$ = 오피스가 여는 동안 만드는 임시 파일
export const isExcel = (name) => /\.xls[xm]?$/i.test(name)
export const isOldExcel = (name) => /\.xls$/i.test(name)
export const isWord = (name) => /\.docx?$/i.test(name)
export const isOldWord = (name) => /\.doc$/i.test(name)
export const isMd = (name) => /\.md$/i.test(name)
export const isPdf = (name) => /\.pdf$/i.test(name)
export const isHwp = (name) => /\.hwpx?$/i.test(name)
export const canEdit = (name) => /\.(hwpx?|xls[xm]|docx|md)$/i.test(name) // 바로 고칠 수 있게 여는 것. 옛 엑셀(.xls)과 옛 워드(.doc)는 보기로 열고, .xlsx·.docx 로 바꿔 고친다
export const sheetExt = (name) => (/\.xlsm$/i.test(name) ? 'xlsm' : 'xlsx') // 매크로가 든 엑셀(.xlsm)은 그 형식으로 저장해야 매크로가 남는다
export const bare = (name) => name.replace(DOC, '')
