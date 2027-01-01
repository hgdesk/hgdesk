import os,re,zipfile,win32com.client as w
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
try:
    for n in ('z_note','z_row','z_sheet','z_copy'):
        p=os.path.abspath('out/%s.xlsx'%n); print(n,re.findall(r'<calcPr[^>]*>',zipfile.ZipFile(p).read('xl/workbook.xml').decode())); b=x.Workbooks.Open(p,0,True); s=b.Worksheets('입력'); k=1 if n=='z_row' else 0
        q=lambda:[s.Cells(i+k,2).Text for i in (5,6,7)]+[s.Range('E5').Text]
        print('   엑셀에서 연 직후',q()); x.CalculateFull(); print('   모두 다시 계산(Ctrl+Alt+F9)',q()); b.Close(False)
finally: x.Quit()
