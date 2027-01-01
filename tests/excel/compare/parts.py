# 칸 안 일부 글자만 다른 서식: `make` 는 시험 파일 f/parts.xlsx 와, 같은 일을 엑셀이 한 f/parts_excel.xlsx 를 만든다.
# `check` 는 우리가 저장한 out/parts_none.xlsx·out/parts.xlsx 를 엑셀로 열어 글자마다 서식을 견준다.
import json, os, sys, win32com.client as w
P = lambda n: os.path.abspath(n)
def chars(c, a, n): i = c._oleobj_; return w.Dispatch(i.Invoke(i.GetIDsOfNames('Characters'), 0, 2, True, a, n))
RED, BLUE = 255, 0xFF0000
def cell(s, a, text, *looks):
    c = s.Range(a); c.Value = text
    for at, n, k, v in looks: setattr(chars(c, at, n).Font, k, v)
def make(x):
    b = x.Workbooks.Add(); s = b.Worksheets(1); s.Name = '서식'; s.Columns(1).ColumnWidth = 34; s.Columns(2).ColumnWidth = 24
    for i, (text, *looks) in enumerate([
        ('굵은 글과 보통 글', (1, 2, 'Bold', True)), ('빨간 글자와 파란 글자', (1, 3, 'Color', RED), (8, 2, 'Color', BLUE)), ('밑줄 취소선 기울임', (1, 2, 'Underline', 2), (4, 3, 'Strikethrough', True), (8, 3, 'Italic', True)),
        ('m2 와 H2O', (2, 1, 'Superscript', True), (7, 1, 'Subscript', True)), ('큰 글자 작은 글자', (1, 1, 'Size', 20), (6, 2, 'Size', 8)), ('첫 줄 굵게\n둘째 줄 빨강\n셋째 줄', (1, 6, 'Bold', True), (8, 7, 'Color', RED)),
        ('길어서 접히는 글입니다. 가운데 이 말만 굵고 빨갛습니다. 나머지는 보통입니다.', (15, 9, 'Bold', True), (15, 9, 'Color', RED)), ('궁서와 돋움', (1, 2, 'Name', '궁서'), (5, 2, 'Name', '돋움')), ('오른쪽 맞춤 굵게', (8, 2, 'Bold', True)), ('가운데 빨강', (5, 2, 'Color', RED))], 1):
        cell(s, f'A{i}', text, *looks)
    s.Range('A7').WrapText = True; s.Range('A9').HorizontalAlignment = -4152; s.Range('A10').HorizontalAlignment = -4108
    s.Range('B1').Value = '굵은 글과 보통 글'; s.Range('B2').Value = '=A2'; s.Range('A5').EntireRow.AutoFit()
    cell(s, 'D1', '굵은 첫 글자', (1, 2, 'Bold', True)); cell(s, 'D2', '나중 것 굵게', (6, 2, 'Bold', True)); cell(s, 'D3', '가장 앞 빨강', (6, 2, 'Color', RED))
    b.SaveAs(P('f/parts.xlsx'), 51)
    # 여기부터 parts.mjs 가 하는 일과 같은 일
    s.Range('A1').Font.Color = BLUE; s.Range('A2').Font.Bold = True; s.Range('A8').Font.Size = 14
    s.Range('A3').Copy(s.Range('F1')); s.Range('A3').Copy(); s.Range('F2').PasteSpecial(-4163); s.Range('A2').Copy(); s.Range('F3').PasteSpecial(-4123); x.CutCopyMode = False
    s.Range('B2').Copy(); s.Range('F4').PasteSpecial(-4163); x.CutCopyMode = False
    s.Range('F5').Value = s.Range('F5').Value; s.Range('A10').Value = '새로 친 글'; s.Range('D1').Copy(s.Range('F6')); s.Range('F6').Value = '새 첫 글자'
    s.Range('D1').Copy(s.Range('F7')); s.Range('F7').ClearContents(); s.Range('F7').Value = '지우고 친 글'
    s.Range('D1').Copy(s.Range('F8')); s.Range('F8').Replace('첫 글자', '둘째', 2)
    s.Range('D1').Copy(s.Range('F9')); s.Range('F9').ClearFormats(); s.Range('D1:D3').Sort(s.Range('D1'), 1, Header=2)
    s.Range('A5').Copy(s.Range('F10')); chars(s.Range('F10'), 3, 2).Text = '글씨'; s.Range('A4').Copy(s.Range('F11')); s.Range('F11').Font.Name = '바탕'
    s.Rows('1:1').Insert(); b.SaveAs(P('f/parts_excel.xlsx'), 51); b.Close(False)
def look(c):
    t = c.Value; r = []
    if not isinstance(t, str): return t, r
    for i in range(1, len(t) + 1):
        f = chars(c, i, 1).Font; v = (bool(f.Bold), bool(f.Italic), f.Underline, bool(f.Strikethrough), int(f.Color), f.Size, f.Name, bool(f.Superscript), bool(f.Subscript))
        if r and r[-1][1] == v: r[-1][0] += t[i - 1]
        else: r.append([t[i - 1], v])
    return t, r
def check(x):
    bad = n = 0
    for ours, excel in (('out/parts_none.xlsx', 'f/parts.xlsx'), ('out/parts.xlsx', 'f/parts_excel.xlsx')):
        a, b = x.Workbooks.Open(P(ours), 0, True), x.Workbooks.Open(P(excel), 0, True); sa, sb = a.Worksheets(1), b.Worksheets(1)
        for row in range(1, 13):
            for col in 'ABDF':
                q = f'{col}{row}'; u, e = look(sa.Range(q)), look(sb.Range(q))
                if e[0] is None and u[0] is None: continue
                n += 1
                if u != e: bad += 1; print(ours, q, '\n   엑셀', e[1] or e[0], '\n   우리', u[1] or u[0])
        a.Close(False); b.Close(False)
    print('글자 서식 같은 칸', n - bad, '/', n)
x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False
try: {'make': make, 'check': check}[sys.argv[1]](x)
finally: x.Quit()
