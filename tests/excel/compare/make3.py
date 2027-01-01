import win32com.client as w,os
P=lambda n:os.path.join(os.path.abspath('f'),n)
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
try:
    b=x.Workbooks.Add(); s=b.Worksheets(1); s.Name='공유식'
    s.Range('A1:A20').Value=tuple((i,) for i in range(1,21)); s.Range('B1').Formula='=A1*2'; s.Range('B1:B20').FillDown(); s.Range('C1').Formula='=IF(A1>10,"큼","작음")'; s.Range('C1:C20').FillDown(); s.Range('D1').Value='빈칸'; s.Range('D5').Value='값'
    b.SaveAs(P('shared.xlsx'),51); b.Close(False)
    b=x.Workbooks.Add(); s=b.Worksheets(1); s.Range('A1:A6').Value=((46324,),)*6
    for i,f in enumerate(['yyyy"년 "m"월 "d"일("aaa")"','aaaa','[$-412]aaa','[$-412]AM/PM h:mm','[DBNum4][$-412]G/표준','ddd','mmm'],1): s.Cells(i,1).Value=46324.6; s.Cells(i,1).NumberFormatLocal=f; print(f,'→',s.Cells(i,1).Text,s.Cells(i,1).NumberFormat)
    s.Columns(1).ColumnWidth=60; print([s.Cells(i,1).Text for i in range(1,8)]); b.SaveAs(P('fmt.xlsx'),51); b.Close(False)
finally: x.Quit()
