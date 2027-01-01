import os, sys, struct, zlib
import win32com.client as w
D=os.getcwd()
def png(p):
    raw=b''.join(b'\0'+b'\x20\x80\xc0'*60 for _ in range(30))
    c=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(p,'wb').write(b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',60,30,8,2,0,0,0))+c(b'IDAT',zlib.compress(raw))+c(b'IEND',b''))
png(D+'/a.png')
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
try:
    b=x.Workbooks.Add(); s=b.Worksheets(1); s.Name='지출'
    s.Range('A1:F1').Merge(); s.Range('A1').Value='2026년 사업비 지출 현황(가짜)'; s.Range('A1').Font.Size=18; s.Range('A1').Font.Bold=True; s.Range('A1').HorizontalAlignment=-4108
    s.Range('A3:F3').Value=(('항목','담당','예산','지출','남은 돈','비율'),)
    rows=[('난방유','가팀',500000,420000),('사무용품','나팀',300000,120000),('식재료','가팀',900000,880000),('교통비','다팀',200000,60000),('강사비','나팀',600000,300000)]
    for i,r in enumerate(rows):
        n=4+i; s.Range(f'A{n}:D{n}').Value=(r,); s.Range(f'E{n}').Formula=f'=C{n}-D{n}'; s.Range(f'F{n}').Formula=f'=D{n}/C{n}'
    s.Range('A9').Value='합계'; s.Range('C9').Formula='=SUM(C4:C8)'; s.Range('D9').Formula='=SUM(D4:D8)'; s.Range('E9').Formula='=C9-D9'; s.Range('F9').Formula='=D9/C9'
    s.Range('A3:F9').Borders.LineStyle=1; s.Range('A3:F3').Interior.Color=0xE6D8AD; s.Range('C4:E9').NumberFormat='#,##0'; s.Range('F4:F9').NumberFormat='0.0%'
    s.Range('A1:F9').Font.Name='맑은 고딕'; s.Columns('A').ColumnWidth=18; s.Columns('C:E').ColumnWidth=13; s.Rows(3).RowHeight=28
    f=s.Range('F4:F8').FormatConditions.Add(1,5,'=0.8'); f.Interior.Color=0x9999FF
    s.Range('D4:D8').FormatConditions.AddDatabar()
    s.Range('B4:B8').Validation.Add(3,1,1,'가팀,나팀,다팀')
    s.Range('A4').AddComment('가짜 메모입니다')
    s.Hyperlinks.Add(s.Range('H1'),'https://example.com','','','예시 주소')
    b.Names.Add('총예산','=지출!$C$9'); s.Range('H3').Formula='=총예산*2'
    c=s.ChartObjects().Add(20,230,330,190).Chart; c.ChartType=51; c.SetSourceData(s.Range('A3:A8,C3:D8')); c.HasTitle=True; c.ChartTitle.Text='예산과 지출'
    c.SeriesCollection(1).Format.Fill.ForeColor.RGB=0x50B000; c.SeriesCollection(1).HasDataLabels=True; c.Axes(2).HasTitle=True; c.Axes(2).AxisTitle.Text='원'
    c2=s.ChartObjects().Add(360,230,240,190).Chart; c2.ChartType=5; c2.SetSourceData(s.Range('A4:A8,D4:D8')); c2.SeriesCollection(1).HasDataLabels=True; c2.SeriesCollection(1).DataLabels().ShowPercentage=True
    s.Shapes.AddPicture(D+'\\a.png',0,1,420,5,60,30)
    t=s.Shapes.AddShape(1,420,60,100,40); t.TextFrame2.TextRange.Text='도형 글'
    x.ActiveWindow.FreezePanes=False; s.Activate(); s.Range('B4').Select(); x.ActiveWindow.FreezePanes=True
    p=s.PageSetup; p.PaperSize=9; p.Orientation=2; p.PrintArea='$A$1:$F$30'; p.PrintTitleRows='$3:$3'; p.CenterHeader='가짜 머리글'; p.RightFooter='&P / &N'; p.Zoom=False; p.FitToPagesWide=1; p.FitToPagesTall=False; p.LeftMargin=36; p.CenterHorizontally=True
    q=b.Worksheets.Add(None,s); q.Name='명단'
    q.Range('A1:C1').Value=(('번호','팀','금액'),)
    for i in range(12): q.Range(f'A{i+2}:C{i+2}').Value=((i+1,['가팀','나팀','다팀'][i%3],(i+1)*1000),)
    q.ListObjects.Add(1,q.Range('A1:C13'),None,1).Name='표1'
    q.Range('E1').Value='지출 합계'; q.Range('F1').Formula="=지출!D9"; q.Range('F2').Formula='=SUMIF(표1[팀],"가팀",표1[금액])'
    q.Range('E4').Value='2026-12-24'; q.Range('E5').Formula='=VLOOKUP(3,A2:C13,3,FALSE)'
    q.Range('E7').SparklineGroups.Add(1,'명단!C2:C13')
    r=b.Worksheets.Add(None,q); r.Name='피벗'
    pc=b.PivotCaches().Create(1,'표1'); pt=pc.CreatePivotTable(r.Range('A3'),'피벗1'); pt.PivotFields('팀').Orientation=1; pt.AddDataField(pt.PivotFields('금액'),'금액 합',-4157)
    h=b.Worksheets.Add(None,r); h.Name='숨김'; h.Range('A1').Value='숨긴 시트'; h.Visible=0
    s.Activate(); b.SaveAs(D+'\\rich.xlsx',51); b.Close(False); print('ok')
finally: x.Quit()
