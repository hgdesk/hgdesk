import os,sys,re,json,zipfile,struct,zlib,io
import win32com.client as w
D=os.path.abspath('f'); P=lambda n:os.path.join(D,n)
def png(p,rgb):
    raw=b''.join(b'\0'+bytes(rgb)*60 for _ in range(30)); c=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(p,'wb').write(b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',60,30,8,2,0,0,0))+c(b'IDAT',zlib.compress(raw))+c(b'IEND',b''))
png(P('a.png'),(200,40,40)); png(P('b.png'),(40,40,200))
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
print('엑셀',x.Version)
def book(*names):
    b=x.Workbooks.Add()
    while b.Worksheets.Count>1: b.Worksheets(2).Delete()
    b.Worksheets(1).Name=names[0]
    for n in names[1:]: b.Worksheets.Add(None,b.Worksheets(b.Worksheets.Count)).Name=n
    b.Worksheets(1).Activate(); return b
def save(b,n,kind=51,**k):
    if os.path.exists(P(n)): os.remove(P(n))
    b.Worksheets(1).Activate(); b.SaveAs(P(n),kind,**k); b.Close(False)
step=''
def do(n,f):
    try: f(); print('만듦',n)
    except Exception as e: print('못 만듦',n,str(e)[:200])
def links():
    b=book('표','도착'); s=b.Worksheets(1); s.Range('A1:C1').Value=(('번호','이름','값'),)
    for i,(n,u) in enumerate([('첫째','https://a.example.com/'),('둘째','https://b.example.com/'),('셋째','https://c.example.com/')],2):
        s.Cells(i,1).Value=i-1; s.Hyperlinks.Add(s.Cells(i,2),u,'','',n); s.Cells(i,3).Value=(i-1)*10; s.Cells(i,3).AddComment('메모 '+n)
    s.Hyperlinks.Add(s.Range('E1'),'','도착!B2','','도착으로'); s.Hyperlinks.Add(s.Range('E2'),'mailto:a@example.com','','','메일'); s.Hyperlinks.Add(s.Range('E4:F5'),'','도착!C3'); s.Range('E4').Value='범위 링크'
    b.Worksheets(2).Range('B2').Value='여기'; save(b,'links.xlsx')
def protect():
    b=book('보호'); s=b.Worksheets(1); s.Range('A11').Value='날짜'; s.Range('B11:B14').Merge(); s.Range('B11').MergeArea.Locked=False; s.Range('C11').Formula='=B11*2'; s.Range('A1').Value='잠긴 칸'; s.Protect(); save(b,'protect0.xlsx')
def recalc():
    b=book('입력','집계'); s=b.Worksheets(1); t=b.Worksheets(2)
    s.Range('A1').Value=10; s.Range('B1').Formula='=A1*2'; s.Range('C1').Formula='=A1>15'; t.Range('A1').Formula='=입력!A1+5'; t.Range('A2').Formula='=IF(입력!C1,"많음","적음")'; t.Range('A3').Formula='=SUM(입력!A1:B1)'
    s.Range('A5').Value=1000000; s.Range('B5').Formula='=NUMBERSTRING(A5,1)'; s.Range('B6').Formula='="금 "&NUMBERSTRING(A5,1)&"원정"'; s.Range('B7').Formula='=TEXT(A5,"[DBNum4][$-412]G/표준")'; save(b,'recalc.xlsx')
def pics():
    b=book('그림'); s=b.Worksheets(1); s.Range('A1').Value='그림 둘'
    s.Shapes.AddPicture(P('a.png'),False,True,60,30,60,30); s.Shapes.AddPicture(P('b.png'),False,True,60,90,60,30); save(b,'pics.xlsx')
def names():
    b=book('견적'); s=b.Worksheets(1); s.Range('A1').Value=1000; b.Names.Add('부가세율','=0.1'); b.Names.Add('공급가','=견적!$A$1'); b.Names.Add('부가세','=공급가*부가세율')
    s.Range('B1').Formula='=공급가*부가세율'; s.Range('B2').Formula='=부가세+공급가'; save(b,'names.xlsx')
def valid():
    b=book('규칙','목록'); s=b.Worksheets(1); t=b.Worksheets(2)
    for i,v in enumerate(['예','아니요','보류'],1): t.Cells(i,1).Value=v
    s.Range('A1').Validation.Add(1,1,1,'1','10'); s.Range('B1').Validation.Add(3,1,1,'=목록!$A$1:$A$3'); s.Range('C1').Validation.Add(3,1,1,'예,아니요'); s.Range('D1').Validation.Add(4,1,1,'2026-01-01','2026-12-31'); save(b,'valid.xlsx')
def rich():
    b=book('글'); s=b.Worksheets(1); s.Range('A1').Value='제목 부분만 굵게 나머지는 보통'; o=s.Range('A1'); ch=w.Dispatch(o._oleobj_.Invoke(o._oleobj_.GetIDsOfNames('Characters'),0,2,True,1,5)); ch.Font.Bold=True; ch.Font.Size=10.5; ch.Font.Color=255
    s.Range('A2').Value='둘째'; s.Range('A3').Value='셋째'; r=s.Range('C2:D3'); r.Borders(5).LineStyle=1; r.Borders(6).LineStyle=1; r.Borders(5).Color=255; save(b,'rich.xlsx')
def outer():
    o=book('Data'); o.Worksheets(1).Range('A5').Value=777; save(o,'바깥.xlsx'); o=x.Workbooks.Open(P('바깥.xlsx'))
    b=book('요약','Data'); s=b.Worksheets(1); b.Worksheets(2).Range('A5').Value=55; s.Range('A1').Formula="='[바깥.xlsx]Data'!A5"; s.Range('A2').Formula='=Data!A5'; s.Range('A3').Formula='=A1+A2'; o.Close(False); save(b,'outer.xlsx')
def prt():
    b=book('인쇄'); s=b.Worksheets(1); s.Range('A1:E1').Merge(); s.Range('A1').Value='월별 이용 현황'; s.Range('A1').HorizontalAlignment=-4108; s.Range('A1').Font.Size=18
    s.Range('A2:E2').Value=(('번호','이름','구분','금액','비고'),); s.Range('A2:E2').Interior.Color=0xE6D8AD
    for i in range(3,93): s.Range(f'A{i}:E{i}').Value=((i-2,f'가짜{i-2}','주간',i*1000,''),)
    s.Range('E3:E5').Merge(); s.Range('E3').Value='합친 칸'; s.Range('B7:C8').Merge(); s.Range('B7').Value='가로세로'
    r=s.Range('A2:E92'); r.Borders.LineStyle=1; s.Range('D3:D92').NumberFormat='#,##0"원"'; s.Rows('20:25').Hidden=True
    p=s.PageSetup; p.PaperSize=9; p.PrintArea='$A$1:$E$92'; p.PrintTitleRows='$1:$2'; p.CenterHeader='A&&B 센터'; p.CenterFooter='&P / &N'; p.LeftHeader='&D'; p.LeftHeader=''; s.HPageBreaks.Add(s.Range('A40')); save(b,'print.xlsx')
    b=x.Workbooks.Open(P('print.xlsx')); b.ExportAsFixedFormat(0,P('print_excel.pdf')); b.Close(False)
def olds():
    b=book('명단'); s=b.Worksheets(1); s.Range('A1:C1').Value=(('이름','구분','금액'),)
    for i in range(2,6): s.Range(f'A{i}:C{i}').Value=((f'가짜이름{i}','주간보호',i*1000),)
    s.Range('A7:C7').Merge(); s.Range('A7').Value='합친 줄'; s.Range('A1:C1').Font.Bold=True
    for i in range(2,6): s.Range(f'D{i}').Formula=f'=C{i}*2'
    save(b,'old8.xls',56)
    b=x.Workbooks.Open(P('old8.xls'))
    try: save(b,'old5.xls',39)
    except Exception as e: print('  5.0 형식은 이 엑셀이 저장 못 함'); b.Close(False)
    b=x.Workbooks.Open(P('old8.xls')); save(b,'xml2003.xls',46)
def lock():
    b=book('비밀'); b.Worksheets(1).Range('A1').Value='암호 걸린 파일'; save(b,'locked.xlsx',51,Password='1234')
def d1904():
    b=book('날짜'); b.Date1904=True; b.Worksheets(1).Range('A1').Value='1904'; b.Worksheets(1).Range('B1').FormulaLocal='2026-10-29'; save(b,'d1904.xlsx')
def fill():
    b=book('채우기'); save(b,'blank.xlsx')
try:
    for n,f in list(globals().items()):
        if n in ('links','protect','recalc','pics','names','valid','rich','outer','prt','olds','lock','d1904','fill') and (len(sys.argv)<2 or n in sys.argv[1:]): do(n,f)
finally: x.Quit()
