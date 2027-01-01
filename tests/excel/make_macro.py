# 매크로가 든 가짜 엑셀. python make_macro.py <놓을 폴더> (엑셀이 깔린 PC)
# vbaProject.bin 은 XlsxWriter(BSD-2-Clause, Copyright John McNamara)의 시험용 매크로(say_hello)다
import os, sys, zipfile
import win32com.client as w
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)
raw, out = os.path.join(D, '_.xlsm'), os.path.join(D, '매크로 대장.xlsm')
x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False; x.AutomationSecurity = 3 # 매크로를 돌리지 않는다
try:
    b = x.Workbooks.Add(); b.SaveAs(raw, 52); b.Close(False)
    with zipfile.ZipFile(raw) as z: f = {n: z.read(n) for n in z.namelist()}
    f['xl/vbaProject.bin'] = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vbaProject.bin'), 'rb').read()
    f['[Content_Types].xml'] = f['[Content_Types].xml'].replace(b'</Types>', b'<Override PartName="/xl/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>')
    f['xl/_rels/workbook.xml.rels'] = f['xl/_rels/workbook.xml.rels'].replace(b'</Relationships>', b'<Relationship Id="rId99" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>')
    with zipfile.ZipFile(raw, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, v in f.items(): z.writestr(n, v)
    b = x.Workbooks.Open(raw); assert b.HasVBProject
    s = b.Worksheets(1); s.Name = '대장'
    s.Range('A1:D1').Value = (('날짜', '품목', '수량', '금액'),); s.Range('A1:D1').Font.Bold = True
    for i in range(2, 12): s.Range('A%d:C%d' % (i, i)).Value = (('2026-01-%02d' % i, '볼펜 %d' % i, i),); s.Range('D%d' % i).Formula = '=C%d*500' % i
    s.Range('D12').Formula = '=SUM(D2:D11)'
    p = s.Shapes.AddShape(5, 320, 20, 90, 28); p.Name = '도형 버튼'; p.TextFrame2.TextRange.Text = '집계'; p.OnAction = 'say_hello'
    k = b.Worksheets.Add(None, s); k.Name = '설정'; k.Range('A1').Value = '설정 시트'
    b.SaveAs(out, 52)
    p = s.Shapes.AddFormControl(0, 320, 60, 90, 28); p.Name = '양식 버튼'; p.OnAction = 'say_hello'
    b.SaveAs(os.path.join(D, '매크로 버튼.xlsm'), 52); b.Close(False)
finally:
    x.Quit()
os.remove(raw)
# 매크로를 끄고 만들면 엑셀이 이름표(codeName)를 적지 않는다. 진짜 매크로 파일처럼 적어 넣는다
import re
for n in ('매크로 대장.xlsm', '매크로 버튼.xlsm'):
    p = os.path.join(D, n)
    with zipfile.ZipFile(p) as z: f = {k: z.read(k) for k in z.namelist()}
    def tag(k, name, code):
        t = f[k].decode('utf-8')
        if '<' + name in t: t = re.sub('<' + name + r'\b', '<%s codeName="%s"' % (name, code), t, count=1)
        else: t = re.sub(r'(<worksheet\b[^>]*>)', r'\1<%s codeName="%s"/>' % (name, code), t, count=1)
        f[k] = t.encode('utf-8')
    tag('xl/workbook.xml', 'workbookPr', 'ThisWorkbook')
    tag('xl/worksheets/sheet1.xml', 'sheetPr', 'Sheet1')
    tag('xl/worksheets/sheet2.xml', 'sheetPr', 'Sheet2')
    with zipfile.ZipFile(p, 'w', zipfile.ZIP_DEFLATED) as z:
        for k, v in f.items(): z.writestr(k, v)
