// 휴대폰 화면으로 열 기기인가. 폴더를 고를 수 없는 휴대폰과 태블릿이다
// 접는 휴대폰은 펼쳐도 휴대폰 화면 그대로 둔다. 윈도우 태블릿과 터치 노트북은 폴더를 쓸 수 있으니 PC 화면으로 연다
const short = Math.min(screen.width, screen.height)
export const PHONE = short < 600 || (matchMedia('(pointer: coarse)').matches && (short < 800 || !window.showDirectoryPicker))
