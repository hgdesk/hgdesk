# 엑셀 보기 시험에 쓰는 가짜 파일. python make_view.py <놓을 폴더> (엑셀이 깔린 PC)
import os, sys
import win32com.client as w
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)
x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
def save(b, name, kind, **k): b.SaveAs(os.path.join(D, name), kind, **k); b.Close(False)
try:
    for who, n in (('가나상사', 1), ('다라전산', 2), ('마바유통', 3)):
        b = x.Workbooks.Add(); s = b.Worksheets(1); s.Name = '견적'
        s.Range('A1:E1').Merge(); s.Range('A1').Value = '견 적 서'; s.Range('A1').Font.Size = 22; s.Range('A1').Font.Bold = True
        s.Range('A2').Value = '작성일'; s.Range('B2').Value = '2025-12-0%d' % n
        s.Range('A3').Value = '업체명'; s.Range('B3').Value = who
        s.Range('A5:E5').Value = (('품목', '규격', '수량', '단가', '금액'),)
        s.Range('A6:D6').Value = (('복사용지 <특가> & 토너', 'A4', 5 * n, 24000),); s.Range('E6').Formula = '=C6*D6'
        s.Range('A7').Value = '합계'; s.Range('E7').Formula = '=SUM(E6:E6)'; s.Range('D6:E7').NumberFormat = '#,##0"원"'
        save(b, '견적 %s.xlsx' % who, 51)
    b = x.Workbooks.Add(); s = b.Worksheets(1); s.Name = '1월'
    s.Range('A1').Value = '2026년 물품 대장'; s.Range('A1').Font.Bold = True
    s.Range('A3:D3').Value = (('거래처', '적요', '금액', '비고'),)
    s.Range('A4:D6').Value = (('사아문구', '볼펜', 12000, ''), ('사아문구', '노트', 30000, ''), ('자차마트', '생수', 8000, ''))
    s.Range('F4').Value = '2024-03-05'
    t = b.Worksheets.Add(None, s); t.Name = '2월'; t.Range('B5').Value = '둘째시트글'
    h = b.Worksheets.Add(None, t); h.Name = '숨김'; h.Range('A1').Value = '숨긴글자'; h.Visible = 0
    s.Activate(); save(b, '물품 대장.xlsx', 51)
    b = x.Workbooks.Add(); s = b.Worksheets(1); s.Name = '옛 시트'
    s.Range('A1').Value = '옛 형식 대장'; s.Range('A1').Font.Size = 20
    s.Range('A2:C2').Value = (('번호', '내용', '날짜'),)
    s.Range('A3:B902').Value = tuple((i, ('%d번째 줄 ' % i) + ('가나다 ABC ' * (i % 9 + 1)) + ('끝%d' % i)) for i in range(1, 901))
    s.Range('C3:C902').Value = '2026-02-03'; s.Range('D3:D902').Formula = '=A3*1.5'; s.Range('E3').Formula = '="글로 "&"나온 수식"'
    save(b, '옛 대장.xls', 56)
    b = x.Workbooks.Add(); b.Worksheets(1).Range('A1').Value = '매크로 파일'; save(b, '매크로.xlsm', 52)
    b = x.Workbooks.Add(); b.Worksheets(1).Range('A1').Value = '비밀'; save(b, '암호.xlsx', 51, Password='1234')
finally:
    x.Quit()
open(os.path.join(D, '깨진 엑셀.xlsx'), 'wb').write(b'PK\x03\x04' + b'nope' * 50)
open(os.path.join(D, '~$물품 대장.xlsx'), 'wb').write(b'x' * 165)
