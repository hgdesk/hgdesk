# 차트 꾸미기를 진짜 엑셀로 확인: 엑셀이 읽은 차트 설정을 적고, 차트를 그림으로 꺼낸다
# python tests/excel/chart_check.py <xlsx ...>   (그림은 그 파일 옆에 <이름>_차트1.png)
import os, sys
import win32com.client as w


def get(f):
    try: return f()
    except Exception: return None


x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
try:
    for p in sys.argv[1:]:
        p = os.path.abspath(p); b = x.Workbooks.Open(p, ReadOnly=True); n = 0
        print(os.path.basename(p))
        for s in b.Worksheets:
            s.Activate()
            for i in range(1, s.ChartObjects().Count + 1):
                o = s.ChartObjects(i); c = o.Chart; a = get(lambda: c.Axes(2)); a2 = get(lambda: c.Axes(2, 2)); n += 1
                t = get(lambda: c.ChartTitle.Font)
                print(' 차트', n, c.ChartType, '제목', t and (t.Size, t.Bold, hex(int(t.Color))))
                for k, v in (('값 축', a), ('보조 축', a2)):
                    g = v and get(lambda: (v.MinimumScale, v.MaximumScale, v.MajorUnit, v.TickLabels.NumberFormat, '글자', v.TickLabels.Font.Size))
                    if g: print('  ', k, *g)
                print('   간격', get(lambda: (c.ChartGroups(1).GapWidth, c.ChartGroups(1).Overlap)), '배경', get(lambda: hex(c.ChartArea.Format.Fill.ForeColor.RGB)), '테두리', get(lambda: c.ChartArea.Format.Line.Visible))
                for k in range(1, c.SeriesCollection().Count + 1):
                    r = c.SeriesCollection(k); m = range(1, len(r.Values) + 1)
                    print('   계열', k, r.ChartType, '축', r.AxisGroup, '색', [get(lambda: hex(r.Points(j).Format.Fill.ForeColor.RGB)) for j in m],
                          '레이블', [get(lambda: r.Points(j).DataLabel.Text) for j in m] if r.HasDataLabels else '없음')
                o.Activate(); c.Export(f'{os.path.splitext(p)[0]}_차트{n}.png')
        b.Close(False)
finally:
    x.Quit()
