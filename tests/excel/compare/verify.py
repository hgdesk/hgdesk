import os,sys,openpyxl,win32com.client as w,re,zipfile
P=lambda n:os.path.join(os.path.abspath('out'),n)
def cached(n,cells):
    b=openpyxl.load_workbook(P(n),data_only=True); return {c:(b[c.split('!')[0]] if '!' in c else b.worksheets[0])[c.split('!')[-1]].value for c in cells}
print('저장된 답(파일 속)', 'recalc_other',cached('recalc_other.xlsx',['B5','B6','B7']),'\n   recalc',cached('recalc.xlsx',['A5','B1','C1','B5','B6','B7','집계!A1','집계!A2','집계!A3']))
z=zipfile.ZipFile(P('recalc.xlsx')).read('xl/workbook.xml').decode(); print('   calcPr',re.findall(r'<calcPr[^>]*>',z))
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
try:
    for n in sorted(os.listdir('out')):
        if n.startswith(('one_','big')) and 'big2' in n: continue
        try: b=x.Workbooks.Open(P(n),0,True)
        except Exception as e: print('!! 엑셀이 못 엶',n,str(e)[:140]); continue
        s=b.Worksheets(1); r=''
        fixed='' if '복구' not in (b.Name+x.Caption) and 'Repaired' not in b.Name else ' 복구됨'
        if n.startswith('recalc'): r=[s.Range(c).Text for c in ('B5','B6','B7')]+[b.Worksheets('집계').Range('A2').Text]
        elif n.startswith('charref'): r=[[s.UsedRange.Address,[q.Formula for q in [s.ChartObjects(1).Chart.SeriesCollection(1)]],s.Range('C4').Formula,s.Range('D5').Formula],['목록',[ (c.Address,c.Validation.Formula1) for c in s.Cells.SpecialCells(-4174).Areas] if True else ''],[ (f.AppliesTo.Address,f.Formula1) for f in s.Cells.FormatConditions]]
        elif n.startswith('links'): r=[(h.Range.Address,h.Address or h.SubAddress) for h in s.Hyperlinks]+[c.Parent.Address+c.Text() for c in s.Comments]
        elif n.startswith('pics'): r=[(q.Name,q.TopLeftCell.Address) for q in s.Shapes]
        elif n.startswith('outer'): r=[(s.Range(c).Formula,s.Range(c).Text) for c in ('A1','A2','A3')]
        elif n.startswith('rich'): 
            o=s.Range('A2' if n=='rich3.xlsx' else 'A1'); f=lambda a:(lambda c:(c.Font.Bold,c.Font.Size,c.Font.Color))(w.Dispatch(o._oleobj_.Invoke(o._oleobj_.GetIDsOfNames('Characters'),0,2,True,a,1))); d=s.Range('C3' if n!='rich3.xlsx' else 'C4'); r=[f(1),f(8),('대각선',d.Borders(5).LineStyle,d.Borders(6).LineStyle),s.Range('B5').Text]
        elif n.startswith('hancell'): r=[s.Range(c).Font.Name+'/%s/%s/%s'%(s.Range(c).Font.Size,s.Range(c).Font.Bold,s.Range(c).NumberFormat) for c in ('A1','B4','B5','D4')]
        elif n.startswith('shared'): r=[s.Range(c).Formula for c in ('A6','B6','B21','C7')]
        elif n=='renamed.xlsx': r=[s.Name,s.PageSetup.PrintArea]
        elif n=='d1904.xlsx': r=[s.Range('B1').Text,s.Range('B2').Text,b.Date1904]
        elif 'big1' in n: r=[s.Range(c).Text for c in ('A2','B2','F2')]+[b.Worksheets(2).Range('A1').Text]
        print('ok'+fixed,n,r); b.Close(False)
finally: x.Quit()
