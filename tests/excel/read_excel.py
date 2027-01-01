# 엑셀로 열어 남은 것을 적는다: read.py 파일...
import os, sys, json, time
import win32com.client as w
D=os.getcwd(); out={}
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
def g(f):
    try: v=f(); return v if isinstance(v,(int,float,str,bool,type(None))) else str(v)
    except Exception as e: return '없음'
try:
  for n in sys.argv[1:]:
    r={}
    try: b=x.Workbooks.Open(D+'\\'+n,0,True)
    except Exception as e: out[n]={'열기':'실패 '+str(e)[:150]}; continue
    r['창 이름']=g(lambda:b.Windows(1).Caption).replace(n,'')+' 자리='+str(bool(b.Path)); r['시트']=' '.join(f'{s.Name}({s.Visible})' for s in b.Worksheets); s=b.Worksheets(1)
    f=s.Range('A1:A40').Find('합계'); k=f.Row; r['합계 줄']=k
    r['합계 식']=g(lambda:s.Cells(k,3).Formula)+' '+g(lambda:s.Cells(k,3).Text)+' '+g(lambda:s.Cells(k,6).Text)
    r['제목']=f"{s.Range('A1').MergeArea.Address} {s.Range('A1').Font.Name} {s.Range('A1').Font.Size} {s.Range('A1').Font.Bold}"
    r['열 너비']=' '.join(str(s.Columns(i).ColumnWidth) for i in range(1,7)); r['줄 높이']=' '.join(str(s.Rows(i).RowHeight) for i in range(1,11))
    r['조건부 서식']=' / '.join(f'{c.Type}:{c.AppliesTo.Address}' for c in s.Cells.FormatConditions)
    r['유효성']=g(lambda:s.Range('B4').Validation.Formula1+' '+s.Range('B4').SpecialCells(-4174).Address)
    r['메모']=g(lambda:s.Comments(1).Parent.Address+s.Comments(1).Text()); r['링크']=g(lambda:s.Hyperlinks(1).Range.Address+s.Hyperlinks(1).Address)
    r['이름']=' '.join(f'{m.Name}{m.RefersTo}' for m in b.Names); r['H3']=g(lambda:s.Range('H3').Text)
    r['개체']=' / '.join(f'{o.Type}:{o.TopLeftCell.Address} {o.Width:.0f}x{o.Height:.0f}' for o in s.Shapes if o.Type not in (4,8))
    r['도형 글']=' '.join(o.TextFrame2.TextRange.Text for o in s.Shapes if o.Type==1)
    for i in (1,2):
        c=g(lambda:s.ChartObjects(i).Chart.ChartType); r[f'차트{i}']=f"{c} "+g(lambda:' | '.join(z.Formula+(' 숫자표' if z.HasDataLabels else '') for z in s.ChartObjects(i).Chart.SeriesCollection()))+' 제목='+str(g(lambda:s.ChartObjects(i).Chart.ChartTitle.Text))
    r['차트1 색·축']=str(g(lambda:hex(s.ChartObjects(1).Chart.SeriesCollection(1).Format.Fill.ForeColor.RGB)))+' '+str(g(lambda:s.ChartObjects(1).Chart.Axes(2).AxisTitle.Text)); r['차트2 백분율']=g(lambda:s.ChartObjects(2).Chart.SeriesCollection(1).DataLabels().ShowPercentage)
    p=s.PageSetup; r['인쇄']=f'{p.PaperSize} 방향{p.Orientation} {p.PrintArea} {p.PrintTitleRows} [{p.CenterHeader}] [{p.RightFooter}] {p.Zoom} {p.FitToPagesWide} {p.FitToPagesTall} 왼{p.LeftMargin} {p.CenterHorizontally}'
    s.Activate(); a=x.ActiveWindow; r['틀 고정']=f'{a.FreezePanes} {a.SplitRow} {a.SplitColumn}'
    q=b.Worksheets(2); r['표']=g(lambda:q.ListObjects(1).Name+q.ListObjects(1).Range.Address+str(q.ListObjects(1).TableStyle)); r['다른 시트 식']=' '.join(f"{q.Range(c).Formula}={q.Range(c).Text}" for c in ('F1','F2','E4','E5')); r['스파크라인']=g(lambda:q.Range('E7').SparklineGroups.Count)
    r['피벗']=g(lambda:b.Worksheets(3).PivotTables(1).Name+b.Worksheets(3).PivotTables(1).TableRange1.Address)
    x.CalculateFull(); 
    s.ExportAsFixedFormat(0,D+'\\'+n+'.pdf'); b.Close(False); out[n]=r
finally: x.Quit()
ns=list(out); keys=[k for k in max(out.values(),key=len)]
for k in keys:
    vs=[str(out[n].get(k)) for n in ns]
    print(('같음 ' if len(set(vs))==1 else '다름 ')+k+': '+(vs[0] if len(set(vs))==1 else ''))
    if len(set(vs))>1:
        for n,v in zip(ns,vs): print('     ',n,'→',v)
