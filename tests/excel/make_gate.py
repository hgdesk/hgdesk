# 엑셀 고치기 관문에 쓰는 가짜 양식 10개. python make_gate.py <놓을 폴더> (엑셀이 깔린 PC)
import os, sys, struct, zlib
import win32com.client as w
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)

def png(p):
    raw = b''.join(b'\0' + b''.join(bytes((200, 30 + x * 3, 30 + y * 6)) for x in range(60)) for y in range(30))
    c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(p, 'wb').write(b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', 60, 30, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b''))
P = os.path.join(D, 'a.png'); png(P)
chars = lambda o, a, n: w.Dispatch(o._oleobj_.Invoke(o._oleobj_.GetIDsOfNames('Characters'), 0, 2, True, a, n))  # 글 일부

x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
def book(name):
    b = x.Workbooks.Add()
    while b.Worksheets.Count > 1: b.Worksheets(2).Delete()
    b.Worksheets(1).Name = name; return b, b.Worksheets(1)
def save(b, name, kind=51): b.Worksheets(1).Activate(); b.SaveAs(os.path.join(D, name), kind); b.Close(False)
def table(s, top, head, rows, sums=()):
    n = len(head); e = top + len(rows)
    s.Range(s.Cells(top, 1), s.Cells(top, n)).Value = (tuple(head),)
    s.Range(s.Cells(top + 1, 1), s.Cells(e, n)).Value = tuple(tuple(r) for r in rows)
    if sums:
        e += 1; s.Cells(e, 1).Value = '합계'
        for c in sums: L = chr(64 + c); s.Cells(e, c).Formula = f'=SUM({L}{top + 1}:{L}{e - 1})'
    r = s.Range(s.Cells(top, 1), s.Cells(e, n)); r.Borders.LineStyle = 1; r.Borders(9).Weight = -4138
    h = s.Range(s.Cells(top, 1), s.Cells(top, n)); h.Interior.Color = 0xE6D8AD; h.Font.Bold = True; h.HorizontalAlignment = -4108
    return e
try:
    # 1 지출결의서: 합친 칸, 결재란, 인쇄 영역
    b, s = book('결의서')
    s.Range('A1:F2').Merge(); s.Range('A1').Value = '지 출 결 의 서'; s.Range('A1').Font.Size = 22; s.Range('A1').Font.Bold = True; s.Range('A1').HorizontalAlignment = -4108
    s.Range('A3:B3').Merge(); s.Range('A3').Value = '작성일'; s.Range('C3').Value = '2026-02-03'; s.Range('C3').NumberFormat = 'yyyy"년" m"월" d"일"'
    e = table(s, 5, ['번호', '적요', '수량', '단가', '금액', '비고'], [(i, f'가짜 물품 {i}', i, 1000 * i, None, '') for i in range(1, 6)], (5,))
    for i in range(6, 11): s.Range(f'E{i}').Formula = f'=C{i}*D{i}'
    s.Range('D6:E11').NumberFormat = '#,##0"원"'; s.Range('A13:F13').Merge(); s.Range('A13').Value = '위와 같이 지출합니다.\n확인 바랍니다.'; s.Range('A13').WrapText = True; s.Rows(13).RowHeight = 45
    p = s.PageSetup; p.PaperSize = 9; p.PrintArea = '$A$1:$F$13'; p.CenterHorizontally = True; p.CenterFooter = '- &P -'; p.LeftMargin = 40
    save(b, '01 지출결의서.xlsx')
    # 2 정산: 시트 여럿, 서로 끌어 쓰는 식, 숨긴 시트
    b, s = book('요약')
    for i, m in enumerate(('1월', '2월', '3월')):
        t = b.Worksheets.Add(None, b.Worksheets(b.Worksheets.Count)); t.Name = m
        table(t, 1, ['항목', '예산', '지출'], [(f'항목{k}', 10000 * k, 7000 * k + i) for k in range(1, 5)], (2, 3))
    s.Activate(); table(s, 1, ['달', '예산', '지출', '비율'], [(m, None, None, None) for m in ('1월', '2월', '3월')], (2, 3))
    for i, m in enumerate(('1월', '2월', '3월')):
        s.Cells(i + 2, 2).Formula = f"='{m}'!B6"; s.Cells(i + 2, 3).Formula = f"='{m}'!C6"; s.Cells(i + 2, 4).Formula = f'=IFERROR(C{i+2}/B{i+2},0)'
    s.Range('D2:D4').NumberFormat = '0.0%'; s.Range('F1').Formula = '=VLOOKUP("항목2",\'2월\'!A2:C5,3,FALSE)'; b.Names.Add('일월합계', "='1월'!$C$6"); s.Range('F2').Formula = '=일월합계+1'
    b.Worksheets('3월').Visible = 0; b.Worksheets('1월').Tab.Color = 0x50B000
    save(b, '02 분기 정산.xlsx')
    # 3 대장: 자동 필터, 틀 고정, 조건부 서식, 고르기 칸
    b, s = book('대장')
    table(s, 3, ['날짜', '구분', '품명', '수량', '상태'], [(f'2026-01-{i:02d}', ('구매', '기증')[i % 2], f'가짜 비품 {i}', i * 3 % 11, ('정상', '수리', '폐기')[i % 3]) for i in range(1, 21)])
    s.Range('A1').Value = '비품 관리 대장'; s.Range('A1').Font.Size = 16
    s.Range('A3:E23').AutoFilter(); s.Range('E4:E23').Validation.Add(3, 1, 1, '정상,수리,폐기')
    f = s.Range('E4:E23').FormatConditions.Add(1, 3, '="폐기"'); f.Font.Color = 0x0000FF; s.Range('D4:D23').FormatConditions.AddDatabar(); s.Range('D4:D23').FormatConditions.AddIconSetCondition()
    s.Activate(); x.ActiveWindow.SplitRow = 3; x.ActiveWindow.SplitColumn = 1; x.ActiveWindow.FreezePanes = True
    s.PageSetup.PrintTitleRows = '$3:$3'
    save(b, '03 비품 대장.xlsx')
    # 4 차트: 색·백분율·그러데이션·겹친 차트
    b, s = book('실적')
    e = table(s, 2, ['달', '목표', '실적', '비율'], [(f'{i}월', 100 + i * 10, 90 + i * 12, None) for i in range(1, 7)], (2, 3))
    for i in range(3, 9): s.Range(f'D{i}').Formula = f'=C{i}/B{i}'
    s.Range('D3:D8').NumberFormat = '0%'
    c = s.ChartObjects().Add(20, 190, 330, 190).Chart; c.ChartType = 51; c.SetSourceData(s.Range('A2:C8')); c.HasTitle = True; c.ChartTitle.Text = '목표와 실적'; c.ChartTitle.Font.Size = 18; c.ChartTitle.Font.Color = 0x803000
    c.SeriesCollection(1).Format.Fill.ForeColor.RGB = 0x50B000; c.SeriesCollection(2).Points(3).Format.Fill.ForeColor.RGB = 0x0000FF; c.SeriesCollection(1).HasDataLabels = True; c.Axes(2).MaximumScale = 250; c.Axes(2).HasTitle = True; c.Axes(2).AxisTitle.Text = '건'
    c2 = s.ChartObjects().Add(360, 190, 240, 190).Chart; c2.ChartType = 5; c2.SetSourceData(s.Range('A3:B8')); c2.SeriesCollection(1).HasDataLabels = True; c2.SeriesCollection(1).DataLabels().ShowPercentage = True; c2.SeriesCollection(1).DataLabels().ShowValue = False
    c3 = s.ChartObjects().Add(20, 390, 330, 180).Chart; c3.ChartType = 51; c3.SetSourceData(s.Range('A2:A8,C2:D8')); c3.SeriesCollection(2).ChartType = 65; c3.SeriesCollection(2).AxisGroup = 2; c3.ChartArea.Format.Fill.TwoColorGradient(1, 1)
    save(b, '04 실적 차트.xlsx')
    # 5 그림과 도형: 잘라 낸 직인, 테두리, 테마 색 도형, 섞인 글꼴, 연결선
    b, s = book('확인서')
    s.Range('A1').Value = '확 인 서'; s.Range('A1').Font.Size = 20; table(s, 3, ['이름', '내용', '날짜'], [('가짜이름', '확인함', '2026-01-02'), ('가나다', '확인함', '2026-01-03')])
    a = s.Shapes.AddPicture(P, 0, 1, 60, 120, 120, 60); a.PictureFormat.CropLeft = 30; a.PictureFormat.CropTop = 10; a.Line.Visible = True; a.Line.ForeColor.RGB = 0x0000FF; a.Line.Weight = 2.25; a.AlternativeText = '직인'
    t1 = s.Shapes.AddShape(5, 220, 120, 110, 45); t1.TextFrame2.TextRange.Text = '승인됨'; g = chars(t1.TextFrame2.TextRange, 1, 1); g.Font.Bold = True; g.Font.Size = 18
    t2 = s.Shapes.AddShape(33, 360, 120, 90, 45); t2.Fill.TwoColorGradient(1, 1); t2.Shadow.Visible = True
    t3 = s.Shapes.AddTextbox(1, 220, 190, 150, 40); t3.TextFrame2.TextRange.Text = '글상자 글'; t3.Line.Visible = False; t3.Fill.Visible = False
    k = s.Shapes.AddConnector(1, 0, 0, 10, 10); k.ConnectorFormat.BeginConnect(t1, 1); k.ConnectorFormat.EndConnect(t2, 1); k.Line.EndArrowheadStyle = 2; k.Line.DashStyle = 4
    st = s.Shapes.AddShape(92, 480, 120, 40, 40); st.Rotation = 20
    save(b, '05 확인서 그림.xlsx')
    # 6 일정표: 세로 글, 대각선 테두리, 섞인 글꼴, 줄·열 크기
    b, s = book('일정')
    e = table(s, 2, ['시간', '월', '화', '수', '목', '금'], [(f'{h}시', '', '회의', '', '가짜 일정', '') for h in range(9, 15)])
    s.Range('A3:A8').Orientation = 90; s.Range('B3').Borders(5).LineStyle = 1; s.Range('C3').Value = '굵은 글과 보통 글'; g = chars(s.Range('C3'), 1, 2); g.Font.Bold = True; g.Font.Color = 0x0000FF
    s.Range('B4:C5').Merge(); s.Range('B4').Value = '합친 칸'; s.Range('D3').Value = '줄여 맞춤 긴 글입니다 길어요'; s.Range('D3').ShrinkToFit = True; s.Range('E3').AddIndent = False; s.Range('E3').IndentLevel = 2
    for i in range(3, 9): s.Rows(i).RowHeight = 30 + i
    s.Columns('B:F').ColumnWidth = 15; s.Range('A1').Value = '주간 일정'; s.Range('F3').Interior.Pattern = 14
    s.PageSetup.Orientation = 2; s.PageSetup.PaperSize = 9; s.PageSetup.Zoom = False; s.PageSetup.FitToPagesWide = 1; s.PageSetup.FitToPagesTall = 1
    save(b, '06 주간 일정.xlsx')
    # 7 계산: 한국 숫자 모양, 숨긴 줄·열, 묶기, 잠근 시트, 이름
    b, s = book('급여')
    e = table(s, 2, ['번호', '이름', '기본급', '수당', '합'], [(i, f'가짜{i}', 2000000 + i * 1000, 100000 * i, None) for i in range(1, 7)], (3, 4, 5))
    for i in range(3, 9): s.Range(f'E{i}').Formula = f'=C{i}+D{i}'
    s.Range('C3:E9').NumberFormatLocal = '#,##0_ ;[빨강]-#,##0 '; s.Range('G1').Value = 1234567; s.Range('G1').NumberFormatLocal = '[DBNum1][$-412]G/표준'; s.Range('G2').Value = 46000; s.Range('G2').NumberFormat = '[$-412]aaaa'; s.Range('G3').Value = 0.25; s.Range('G3').NumberFormat = 'h:mm'; s.Range('G4').Value = '9012341234567'; s.Range('G4').NumberFormat = '000000-0000000'; s.Range('G5').FormulaArray = '=SUM(C3:C8*2)'
    s.Rows('5:6').Group(); s.Rows(7).Hidden = True; s.Columns('H').Hidden = True; s.Range('H1').Value = '숨긴 열'; b.Names.Add('기본급들', '=급여!$C$3:$C$8'); s.Range('G6').Formula = '=AVERAGE(기본급들)'
    save(b, '07 급여 계산.xlsx')
    # 8 표와 피벗
    b, s = book('자료')
    s.Range('A1:C1').Value = (('구분', '달', '금액'),); s.Range('A2:C13').Value = tuple((('가', '나', '다')[i % 3], f'{i % 4 + 1}월', 1000 * (i + 1)) for i in range(12))
    o = s.ListObjects.Add(1, s.Range('A1:C13'), None, 1); o.Name = '자료표'; o.ShowTotals = True; s.Range('E1').Formula = '=SUM(자료표[금액])'
    q = b.Worksheets.Add(None, s); q.Name = '집계'; pc = b.PivotCaches().Create(1, '자료표'); pt = pc.CreatePivotTable(q.Range('A3'), '집계표'); pt.PivotFields('구분').Orientation = 1; pt.PivotFields('달').Orientation = 2; pt.AddDataField(pt.PivotFields('금액'), '금액 합', -4157)
    save(b, '08 표와 피벗.xlsx')
    # 9 여러 쪽 인쇄: 쪽 나누기, 머리글·바닥글, 첫 쪽 다르게
    b, s = book('명부')
    table(s, 3, ['번호', '이름', '연락처', '주소'], [(i, f'가짜사람{i}', '000-0000-0000', '가짜시 가짜로 ' + str(i)) for i in range(1, 91)])
    s.Range('A1').Value = '가짜 명부'; p = s.PageSetup; p.PaperSize = 9; p.PrintTitleRows = '$3:$3'; p.LeftHeader = '&"맑은 고딕,굵게"가짜 기관'; p.RightHeader = '&D'; p.CenterFooter = '&P / &N'; p.DifferentFirstPageHeaderFooter = True; p.FirstPage.CenterHeader.Text = '첫 쪽'; p.PrintGridlines = True; p.BlackAndWhite = True
    s.HPageBreaks.Add(s.Range('A34')); s.HPageBreaks.Add(s.Range('A64')); s.Columns('D').ColumnWidth = 40
    save(b, '09 명부 인쇄.xlsx')
    # 10 메모·링크·양식 단추, 잠근 시트
    b, s = book('점검표')
    table(s, 2, ['항목', '확인', '의견'], [(f'점검 {i}', '', '') for i in range(1, 7)])
    s.Range('A3').AddComment('가짜 메모입니다'); s.Hyperlinks.Add(s.Range('C3'), 'https://example.com', '', '', '예시 주소'); s.Hyperlinks.Add(s.Range('C4'), '', '점검표!A1', '', '맨 위로')
    c = s.Shapes.AddFormControl(1, 300, 40, 90, 18); c.TextFrame.Characters().Text = '확인함'; c.ControlFormat.LinkedCell = '점검표!$E$1'
    s.Range('B3:C8').Locked = False; s.Protect('', True, True, True)
    save(b, '10 점검표.xlsx')
finally:
    x.Quit()
