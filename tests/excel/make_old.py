# 옛 엑셀(.xls) 바꾸기 시험에 쓰는 가짜 파일. python make_old.py <놓을 폴더> (엑셀이 깔린 PC)
# 「옛 양식.xls」·「옛 꾸밈.xls」 = 이 앱이 다 옮겨야 하는 것만, 「옛 차트.xls」 = 빠지는 것(차트·글상자)까지. 같은 이름의 .xlsx 는 엑셀이 직접 바꾼 정답
import os, struct, sys, zlib
import win32com.client as w
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)
x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
def png(p):
    raw = b''.join(b'\0' + bytes((200, 30, 30)) * 40 for _ in range(20)); part = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    open(p, 'wb').write(b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>IIBBBBB', 40, 20, 8, 2, 0, 0, 0)) + part(b'IDAT', zlib.compress(raw)) + part(b'IEND', b'')); return p
# 테마 색, 인쇄 설정, 메모, 그림, 필터, 조건부 서식, 링크, 시트 보호
def dress(b):
    s = b.Worksheets(1); s.Name = '꾸밈'
    for c in range(1, 11):
        s.Cells(1, c).Value = '색%d' % c; s.Cells(1, c).Interior.ThemeColor = c; s.Cells(2, c).Value = c; s.Cells(2, c).Interior.ThemeColor = c; s.Cells(2, c).Interior.TintAndShade = 0.6
        s.Cells(3, c).Value = c; s.Cells(3, c).Font.ThemeColor = c; s.Cells(3, c).Font.TintAndShade = -0.25; s.Cells(4, c).Value = c * 10
        s.Cells(4, c).Borders(9).LineStyle = 1; s.Cells(4, c).Borders(9).Color = 0x3C14DC + c
    s.Range('A5').Value = '무늬'; s.Range('A5').Interior.Pattern = 17; s.Range('A5').Interior.PatternColor = 0x2A7BD1
    s.Range('A6').Value = '메일'; s.Hyperlinks.Add(s.Range('A6'), 'mailto:test@example.com'); s.Range('A7').Value = '누리집'; s.Hyperlinks.Add(s.Range('A7'), 'https://example.com/가', '', '눌러 보기')
    s.Range('A8').Value = '시트로'; s.Hyperlinks.Add(s.Range('A8'), '', "'보호'!B2")
    s.Range('B6').AddComment('가짜 메모입니다'); s.Range('C6').AddComment('늘 보이는 메모'); s.Range('C6').Comment.Visible = True
    s.Shapes.AddPicture(png(os.path.join(D, '그림.png')), False, True, s.Range('D8').Left + 5, s.Range('D8').Top + 4, 90, 45)
    f = s.Range('A4:J4').FormatConditions.Add(1, 5, '=50'); f.Interior.Color = 0xCEC7FF; f.Font.Color = 0x06009C; f = s.Range('A4:J4').FormatConditions.Add(2, 0, '=A4<30'); f.Font.Bold = True; f.StopIfTrue = False
    P = s.PageSetup; P.LeftHeader = '&"맑은 고딕,굵게"왼쪽'; P.CenterFooter = '&P / &N'; P.Zoom = False; P.FitToPagesWide = 1; P.FitToPagesTall = 3; P.PaperSize = 8; P.LeftMargin = 30; P.HeaderMargin = 20; P.PrintGridlines = True
    P.DifferentFirstPageHeaderFooter = True; P.FirstPage.CenterHeader.Text = '첫 쪽'; P.CenterVertically = True; P.PrintTitleRows = '$1:$1'
    s.HPageBreaks.Add(s.Range('A20')); s.VPageBreaks.Add(s.Range('F1')); s.Range('A40').Value = '끝'; s.Tab.Color = 0x50B000; s.Activate(); x.ActiveWindow.Zoom = 85
    t = b.Worksheets.Add(None, s); t.Name = '보호'; t.Range('A1:C1').Value = (('이름', '값', '비고'),)
    for i in range(2, 8): t.Range('A%d:B%d' % (i, i)).Value = (('가%d' % i, i),)
    t.Range('A1:C7').AutoFilter(); t.Range('B2').Locked = False; t.PageSetup.Zoom = 70; t.PageSetup.Orientation = 2; t.PageSetup.FirstPageNumber = 3; t.PageSetup.Order = 2
    t.Activate(); x.ActiveWindow.SplitColumn = 1; x.ActiveWindow.SplitRow = 0; x.ActiveWindow.FreezePanes = True; t.Protect('가짜암호', AllowFormattingCells=True); s.Activate()
def form(b):
    s = b.Worksheets(1); s.Name = '지출'
    s.Range('A1:E1').Merge(); s.Range('A1').Value = '지 출 결 의 서'; s.Range('A1').Font.Size = 20; s.Range('A1').Font.Bold = True
    s.Range('A1').HorizontalAlignment = -4108; s.Rows(1).RowHeight = 36
    s.Range('A3:E3').Value = (('번호', '내용', '수량', '단가', '금액'),)
    s.Range('A3:E3').Interior.Color = 0xDDEBF7; s.Range('A3:E3').Font.Name = '맑은 고딕'; s.Range('A3:E3').HorizontalAlignment = -4108
    for i, (n, q, p) in enumerate((('가나 문구', 3, 12000), ('다라 간식', 10, 2500), ('마바 교통', 2, 15000)), 4):
        s.Range('A%d:D%d' % (i, i)).Value = ((i - 3, n, q, p),); s.Range('E%d' % i).Formula = '=C%d*D%d' % (i, i)
    s.Range('A7').Value = '합계'; s.Range('E7').Formula = '=SUM(E4:E6)'; s.Range('A7:D7').Merge()
    s.Range('D4:E7').NumberFormat = '#,##0"원"'; s.Range('A3:E7').Borders.LineStyle = 1; s.Range('A7:E7').Borders(8).LineStyle = -4119
    s.Range('B9').Value = '2026-03-05'; s.Range('B9').NumberFormat = 'yyyy"년" m"월" d"일"'
    s.Range('B10').Value = '긴 글은 셀 안에서 줄을 바꿔 보인다. 가나다라마바사'; s.Range('B10').WrapText = True; s.Range('B10').Font.Color = 0x0000FF
    s.Columns('A').ColumnWidth = 6; s.Columns('B').ColumnWidth = 28; s.Columns('E').ColumnWidth = 14
    s.PageSetup.Orientation = 2; s.PageSetup.PrintArea = '$A$1:$E$10'; s.PageSetup.CenterHorizontally = True
    s.Activate(); x.ActiveWindow.SplitRow = 3; x.ActiveWindow.FreezePanes = True
    t = b.Worksheets.Add(None, s); t.Name = '자료'; t.Range('A1').Formula = "=지출!E7*2"; t.Range('A2').Value = 0.375; t.Range('A2').NumberFormat = '0.0%'
    h = b.Worksheets.Add(None, t); h.Name = '숨김'; h.Range('A1').Value = '숨긴글'; h.Visible = 0
    s.Activate(); return s
try:
    for name in ('옛 양식', '옛 차트', '옛 꾸밈'):
        b = x.Workbooks.Add(); s = dress(b) if name == '옛 꾸밈' else form(b)
        if name == '옛 차트':
            s.Shapes.AddTextbox(1, 300, 200, 100, 30).TextFrame.Characters().Text = '글상자'
            c = s.ChartObjects().Add(300, 10, 240, 160).Chart; c.SetSourceData(s.Range('B3:C6')); s.Hyperlinks.Add(s.Range('A12'), 'https://example.com', '', '', '가짜 주소')
        b.SaveAs(os.path.join(D, name + '.xls'), 56); b.Close(False)
        b = x.Workbooks.Open(os.path.join(D, name + '.xls')); b.SaveAs(os.path.join(D, name + '_엑셀이바꿈.xlsx'), 51); b.Close(False)
finally:
    x.Quit()
