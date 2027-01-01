// 옛 엑셀(.xls)을 .xlsx 로 바꿀 때 빠지는 것. 프로그램이 파일을 열며 알려 준 글(영어)로 안다
const KINDS = [
  [/^Chart/, '차트'],
  [/^VBA|macro/i, '매크로'],
  [/^Dialog sheets/, '일부 시트'],
  [/pictures/, '일부 그림'],
  [/comments or drawing/, '일부 메모와 도형'],
  [/conditional formatting/, '일부 조건부 서식'],
  [/data validation/, '일부 유효성 검사'],
  [/hyperlinks/, '일부 하이퍼링크'],
  [/^Shapes/, '도형과 글상자'],
  [/^Form controls/, '단추와 선택 상자'],
  [/^Filter criteria/, '필터 조건'],
  [/^PivotTables/, '피벗 테이블(값만 남음)'],
  [/data tables/, '데이터 표(값만 남음)'],
  [/formulas/, '일부 수식(값만 남음)'],
  [/defined names/, '일부 이름 정의'],
  [/formatting records|number formats/, '일부 셀 서식'],
  [/cells outside|shared strings/, '일부 셀'],
]
// → [{ what }], 겹치는 것은 하나로. 맨 앞의 「Imported from …」은 옛 엑셀이라는 알림일 뿐이라 뺀다
export const dropped = (notes) => [...new Set((notes || []).filter((t) => !t.startsWith('Imported from')).map((t) => KINDS.find(([re]) => re.test(t))?.[1] || '일부 내용'))].map((what) => ({ sheet: '', what, n: 1 }))
