# 앱이 바꾼 .xlsx 와 엑셀이 바꾼 .xlsx 를 진짜 엑셀로 열어 견준다. python old_check.py <make_old.py 폴더> <앱이 바꾼 것이 있는 폴더>
import os, sys
import win32com.client as w
A, B = map(os.path.abspath, sys.argv[1:3])
x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
def look(p):
    b = x.Workbooks.Open(p, 0, True); out = {}
    for s in b.Worksheets:
        u = s.UsedRange; n = s.Name; P = s.PageSetup
        out[n, '보임'] = s.Visible; out[n, '범위'] = u.Address
        out[n, '인쇄'] = (P.Orientation, P.PrintArea, P.CenterHorizontally, P.CenterVertically, P.PaperSize, *(round(m) for m in (P.LeftMargin, P.RightMargin, P.TopMargin, P.BottomMargin, P.HeaderMargin, P.FooterMargin)))
        out[n, '인쇄 2'] = (P.Zoom, P.FitToPagesWide if not P.Zoom else 0, P.FitToPagesTall if not P.Zoom else 0, P.PrintTitleRows, P.PrintGridlines, P.PrintHeadings, P.FirstPageNumber, P.Order)
        out[n, '머리글'] = (P.LeftHeader, P.CenterHeader, P.RightHeader, P.LeftFooter, P.CenterFooter, P.RightFooter, P.DifferentFirstPageHeaderFooter, P.FirstPage.CenterHeader.Text)
        out[n, '쪽 나누기'] = ([i + 1 for i in range(u.Rows.Count) if s.Rows(i + 1).PageBreak == -4135], [i + 1 for i in range(u.Columns.Count) if s.Columns(i + 1).PageBreak == -4135])
        p = s.Protection; out[n, '보호'] = (s.ProtectContents, p.AllowFormattingCells, p.AllowSorting, s.EnableSelection)
        out[n, '필터'] = s.AutoFilter.Range.Address if s.AutoFilterMode else ''
        out[n, '링크'] = [(h.Range.Address, h.Address, h.SubAddress, h.ScreenTip) for h in s.Hyperlinks]
        out[n, '메모'] = [(c.Parent.Address, c.Text(), c.Visible) for c in s.Comments]
        out[n, '그림'] = [(q.Type, q.TopLeftCell.Address, *(round(v) for v in (q.Left, q.Top, q.Width, q.Height))) for q in s.Shapes if q.Type == 13]
        F = u.FormatConditions; out[n, '조건부 서식'] = [(f.AppliesTo.Address, f.Type, f.Formula1, f.Interior.Color, f.Font.Color, f.Font.Bold, f.StopIfTrue) for f in (F.Item(i + 1) for i in range(F.Count))]
        out[n, '탭 색'] = s.Tab.Color
        for c in u.Cells:
            a = c.Address.replace('$', '')
            out[n, a] = (c.Formula, c.Text, c.NumberFormat, c.Font.Name, c.Font.Size, c.Font.Bold, c.Font.Color, c.Interior.Color, c.Interior.Pattern, c.Interior.PatternColor, c.Locked, c.HorizontalAlignment, c.VerticalAlignment, c.WrapText, c.MergeCells,
                         tuple((c.Borders(i).LineStyle, c.Borders(i).Weight, c.Borders(i).Color) if c.Borders(i).LineStyle != -4142 else 0 for i in (7, 8, 9, 10)), round(c.ColumnWidth, 1), round(c.RowHeight, 1))
        if s.Visible == -1:
            s.Activate(); v = x.ActiveWindow; out[n, '틀 고정'] = (v.FreezePanes, v.SplitRow, v.SplitColumn, v.DisplayGridlines, v.Zoom)
        out[n, '개체'] = (s.ChartObjects().Count, s.Shapes.Count, s.Hyperlinks.Count)
    b.Close(False); return out
try:
    for n in sys.argv[3:] or ('옛 양식', '옛 차트', '옛 꾸밈'):
        a, b = look(os.path.join(A, n + '_엑셀이바꿈.xlsx')), look(os.path.join(B, n + '_앱이바꿈.xlsx'))
        bad = [(k, a.get(k), b.get(k)) for k in sorted(set(a) | set(b)) if a.get(k) != b.get(k)]
        print(n, '견준 것', len(a), '다른 것', len(bad))
        for k, p, q in bad[:25]:
            print('  ', k, [(i, m, r) for i, (m, r) in enumerate(zip(p, q)) if m != r] if isinstance(p, tuple) and isinstance(q, tuple) else (p, q))
finally:
    x.Quit()
