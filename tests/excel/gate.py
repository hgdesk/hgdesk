# 엑셀 고치기 관문. 같은 고치기를 엑셀과 GridCraft 에 시키고, 둘을 엑셀로 열어 견준다
# python gate.py <가짜 양식 폴더> <결과 폴더> <gridcraft-cli.exe> [번호...]   GridCraft 대신 앱이 저장한 것을 볼 때는 결과 폴더에 「gc_<할 일>_<이름>」으로 두고 CLI 자리에 - 를 쓴다
import json, os, re, subprocess, sys, zipfile
import xml.etree.ElementTree as T
import win32com.client as w
SRC, OUT, CLI = [os.path.abspath(p) if p != '-' else p for p in sys.argv[1:4]]; ONLY = sys.argv[4:]
os.makedirs(OUT, exist_ok=True)
# 고칠 칸, 넣을 줄, 서식을 바꿀 자리
JOB = {'01': ('B7', 8, 'B7:C7'), '02': ('B2', 3, 'A2:B2'), '03': ('C8', 10, 'C8:D8'), '04': ('C5', 6, 'B5:C5'), '05': ('B4', 5, 'B4:C4'),
       '06': ('E6', 7, 'E6:F6'), '07': ('C4', 5, 'C4:D4'), '08': ('E3', 5, 'E3:F3'), '09': ('B10', 12, 'B10:C10'), '10': ('C5', 0, '')}
def steps(kind, no):
    cell, row, rng = JOB[no]
    if no == '02': pre = [('sheet.activate', {'sheet': '1월'})]
    else: pre = []
    v = '1234' if no in ('02', '04', '07') else '고친 글 <&> "따옴표"'
    if kind == 'same': return []
    if kind == 'value': return pre + [('cell.set', {'cell': cell, 'input': v})]
    if not row: return None
    if kind == 'row': return pre + [('home.insertRows', {'rows': f'{row}:{row}'}), ('cell.set', {'cell': cell, 'input': v})]
    return pre + [('home.bold', {'range': rng, 'on': True}), ('home.fillColor', {'range': rng, 'color': '#FFFF00'}), ('home.columnWidth', {'cols': re.sub(r'\d', '', rng), 'width': 120})]
def by_excel(b, st):
    s = b.Worksheets(1); after = False
    for c, p in st:
        if c == 'sheet.activate': s = b.Worksheets(p['sheet']); s.Activate()
        if c == 'cell.set': s.Range(p['cell']).Value = int(p['input']) if p['input'].isdigit() else p['input']
        if c == 'home.insertRows': s.Rows(p['rows']).Insert(); after = True
        if c == 'home.bold': s.Range(p['range']).Font.Bold = True
        if c == 'home.fillColor': s.Range(p['range']).Interior.Color = 0x00FFFF
        if c == 'home.columnWidth': s.Columns(p['cols']).ColumnWidth = 14.38
    if after: b.RefreshAll()  # GridCraft 는 피벗의 원본이 바뀌면 바로 새로 고친다
N = '{urn:schemas-microsoft-com:office:spreadsheet}'
def g(f):
    try: v = f(); return v if isinstance(v, (int, str, bool, type(None))) else round(v, 1) if isinstance(v, float) else str(v)
    except Exception: return '없음'
def cells(s):
    r = {}; t = T.fromstring(s.UsedRange._oleobj_.Invoke(s.UsedRange._oleobj_.GetIDsOfNames('Value'), 0, 2, True, 11))
    st = {}
    for e in t.iter(N + 'Style'):
        base = dict(st.get(e.get(N + 'Parent') or 'Default', {})) if e.get(N + 'ID') != 'Default' else {}
        for k in e:
            tag = k.tag.split('}')[1]
            if tag == 'Borders': base[tag] = {q.get(N + 'Position'): ' '.join(sorted(f"{a.split('}')[-1]}={v}" for a, v in q.attrib.items() if not a.endswith('Position'))) for q in k}
            elif k.attrib or tag not in base: base[tag] = ' '.join(sorted(f"{a.split('}')[-1]}={v}" for a, v in k.attrib.items()))
        st[e.get(N + 'ID')] = base
    R = 0; oy, ox = s.UsedRange.Row, s.UsedRange.Column
    tb = next(t.iter(N + 'Table'))
    for row in tb.iter(N + 'Row'):
        R = int(row.get(N + 'Index') or R + 1); C = 0
        for c in row.iter(N + 'Cell'):
            C = int(c.get(N + 'Index') or C + 1); d = c.find(N + 'Data')
            v = {'글': None if d is None else ''.join(d.itertext()), '식': c.get(N + 'Formula'), '합침': (c.get(N + 'MergeAcross'), c.get(N + 'MergeDown')), '링크': c.get(N + 'HRef')}
            z = st.get(c.get(N + 'StyleID') or row.get(N + 'StyleID') or 'Default', {})
            for k in ('Font', 'Interior', 'Borders', 'NumberFormat', 'Alignment', 'Protection'): v[k] = z.get(k, '')
            if d is not None and len(d): v['섞인 글꼴'] = re.sub(r'ns\d+:| xmlns:\w+="[^"]*"', '', T.tostring(d, encoding='unicode'))
            for i in range(int(c.get(N + 'MergeAcross') or 0) + 1 if False else 1):
                # 글도 서식도 없는 칸(통합 문서의 기본 모양 그대로)은 적혀 있든 없든 같은 빈칸이다
                if any(x for k, x in v.items() if x and x != (None, None) and x != st.get('Default', {}).get(k)): r[(oy + R - 1, ox + C - 1)] = v
            C += int(c.get(N + 'MergeAcross') or 0)
    # 맞닿은 테두리는 어느 칸이 갖고 있어도 같은 선이다
    ends = (('Top', 'Bottom', -1, 0), ('Bottom', 'Top', 1, 0), ('Left', 'Right', 0, -1), ('Right', 'Left', 0, 1)); seen = {k: v['Borders'] or {} for k, v in r.items()}
    for (y, z), v in r.items(): v['Borders'] = {**seen[y, z], **{p: b for p, o, dy, dz in ends if p not in seen[y, z] and (b := seen.get((y + dy, z + dz), {}).get(o))}}
    return {f'칸 {chr(64 + z)}{y}': v for (y, z), v in r.items()}
# 인쇄 설정은 엑셀에 물으면 프린터를 거쳐 아주 느려서 파일에서 읽는다. 적지 않은 것은 기본값으로 본다
def printing(path, name):
    z = zipfile.ZipFile(path); M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'; I = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    rid = next(e.get(I) for e in T.fromstring(z.read('xl/workbook.xml')).iter(M + 'sheet') if e.get('name') == name)
    to = next(e.get('Target') for e in T.fromstring(z.read('xl/_rels/workbook.xml.rels')) if e.get('Id') == rid)
    t = T.fromstring(z.read(to[1:] if to.startswith('/') else 'xl/' + to)); r = {}
    std = {'pageSetup': {'orientation': 'portrait', 'horizontalDpi': None, 'verticalDpi': None, I: None, 'fitToWidth': '1', 'fitToHeight': '1', 'pageOrder': 'downThenOver'}, 'printOptions': {}, 'pageMargins': {}, 'headerFooter': {}}
    for tag, d in std.items():
        e = t.find(M + tag)
        if e is None: r[tag] = '없음' if tag == 'pageSetup' else {}; continue
        r[tag] = {k: (v if not re.fullmatch(r'0?\.\d+|\d\.\d+', v) else round(float(v), 3)) for k, v in e.attrib.items() if v != '0' and not (k in d and d[k] in (None, v))}; r[tag].update({k.tag.split('}')[1]: k.text for k in e if k.text})
    r['쪽 나눔'] = [e.get('id') for e in t.iter(M + 'brk')]; r['맞춤'] = [e.attrib for e in t.iter(M + 'pageSetUpPr')]
    return r
def look(x, path):
    b = x.Workbooks.Open(path, 0, True); r = {}
    try:
        r['시트'] = ' '.join(f'{s.Name}({s.Visible},{g(lambda: s.Tab.Color)})' for s in b.Sheets); r['이름'] = ' '.join(sorted(f'{m.Name}{m.RefersTo}' for m in b.Names if m.Visible)); r['첫 시트'] = g(lambda: b.ActiveSheet.Name)
        for s in b.Worksheets:
            q = {k: v for k, v in cells(s).items()}
            u = s.UsedRange; W, H = u.Column + u.Columns.Count, u.Row + u.Rows.Count
            q['열'] = ' '.join(f'{g(lambda: s.Columns(i).ColumnWidth)}{"숨김" if s.Columns(i).Hidden else ""}' for i in range(1, W + 1)); q['줄'] = ' '.join(f'{g(lambda: s.Rows(i).RowHeight)}/{s.Rows(i).OutlineLevel}' for i in range(1, H + 1))
            q['조건부'] = ' / '.join(sorted(f'{c.Type} {c.AppliesTo.Address} {g(lambda: c.Formula1)} {g(lambda: c.Font.Color)}' for c in s.Cells.FormatConditions))
            q['고르기'] = g(lambda: s.Cells.SpecialCells(-4174).Address)
            q['메모'] = ' '.join(f'{c.Parent.Address}{c.Text()}' for c in s.Comments); q['링크'] = ' '.join(f'{c.Range.Address}{c.Address}#{c.SubAddress}' for c in s.Hyperlinks)
            q['필터'] = g(lambda: s.AutoFilter.Range.Address); q['잠금'] = f'{s.ProtectContents} {s.ProtectDrawingObjects} {s.ProtectScenarios}'
            q['인쇄'] = printing(path, s.Name)
            if s.Visible == -1:
                s.Activate(); a = x.ActiveWindow; q['보기'] = f'{a.FreezePanes} {a.SplitRow} {a.SplitColumn} {a.Zoom} {a.DisplayGridlines}'
            for i, o in enumerate(s.Shapes, 1):
                if o.Type == 4: continue
                f = lambda k: g(lambda: eval('o.' + k, {'o': o}))
                q[f'개체 {i}'] = {k: f(k) for k in ('Type', 'AutoShapeType', 'Name', 'AlternativeText', 'TopLeftCell.Address', 'BottomRightCell.Address', 'Left', 'Top', 'Width', 'Height', 'Rotation', 'Placement', 'Fill.Visible', 'Fill.Type', 'Fill.ForeColor.RGB', 'Fill.BackColor.RGB', 'Line.Visible', 'Line.ForeColor.RGB', 'Line.Weight', 'Line.DashStyle', 'Line.EndArrowheadStyle', 'Shadow.Visible', 'PictureFormat.CropLeft', 'PictureFormat.CropTop', 'ConnectorFormat.BeginConnectedShape.Name', 'ControlFormat.LinkedCell', 'ControlFormat.PrintObject')}
                q[f'개체 {i}']['글'] = g(lambda: ' '.join(f'{z.Text}({z.Font.Size},{z.Font.Bold},{z.Font.Fill.ForeColor.RGB})' for z in o.TextFrame2.TextRange.Runs())) if o.Type in (1, 17) else ''
            for i, o in enumerate(s.ChartObjects(), 1):
                c = o.Chart; f = lambda k: g(lambda: eval('c.' + k, {'c': c}))
                q[f'차트 {i}'] = {k: f(k) for k in ('ChartType', 'HasTitle', 'ChartTitle.Text', 'ChartTitle.Font.Size', 'ChartTitle.Font.Color', 'HasLegend', 'Axes(2).MaximumScale', 'Axes(2).AxisTitle.Text', 'ChartArea.Format.Fill.Type', 'ChartArea.Format.Fill.ForeColor.RGB')}
                for j, z in enumerate(c.SeriesCollection(), 1): q[f'차트 {i} 계열 {j}'] = ' '.join(str(g(k)) for k in (lambda: z.Formula, lambda: z.ChartType, lambda: z.AxisGroup, lambda: hex(z.Format.Fill.ForeColor.RGB), lambda: z.HasDataLabels, lambda: z.DataLabels().ShowPercentage, lambda: z.DataLabels().ShowValue, lambda: [round(float(t), 2) for t in z.Values], lambda: hex(z.Points(3).Format.Fill.ForeColor.RGB)))
            for i, o in enumerate(s.ListObjects, 1): q[f'표 {i}'] = f'{o.Name} {o.Range.Address} {o.ShowTotals} {o.TableStyle}'
            for i, o in enumerate(s.PivotTables(), 1): q[f'피벗 {i}'] = f'{o.Name} {o.TableRange1.Address} {g(lambda: o.SourceData)} {[f.Name for f in o.DataFields]}'
            r.update({f'{s.Name} > {k}': v for k, v in q.items()})
    finally: b.Close(False)
    return r
def diff(a, b):
    out = []
    for k in list(dict.fromkeys([*a, *b])):
        p, q = a.get(k), b.get(k)
        if p == q: continue
        if isinstance(p, dict) and isinstance(q, dict): out += [f'{k} {z}: {p.get(z)} → {q.get(z)}' for z in dict.fromkeys([*p, *q]) if p.get(z) != q.get(z)]
        else: out.append(f'{k}: {p} → {q}')
    return out
if __name__ == '__main__':
    names = sorted(n for n in os.listdir(SRC) if n[:2] in JOB and (not ONLY or n[:2] in ONLY)); bad = 0
    for n in names:
        for kind in ('same', 'value', 'row', 'format'):
            st = steps(kind, n[:2])
            if st is None or CLI == '-': continue
            r = subprocess.run([CLI, 'run', '--in', os.path.join(SRC, n), *sum((['--cmd', f'{c}={json.dumps(p, ensure_ascii=False)}'] for c, p in st), []), '--out', os.path.join(OUT, f'gc_{kind}_{n}'), '--quiet'], capture_output=True, text=True, encoding='utf-8')
            if r.returncode or 'rror' in r.stderr: print(n, kind, 'CLI', r.stderr[:300])
    x = w.DispatchEx('Excel.Application'); x.Visible = False; x.DisplayAlerts = False; x.AskToUpdateLinks = False
    try:
        for n in names:
            for kind in ('same', 'value', 'row', 'format'):
                st = steps(kind, n[:2]); mine = os.path.join(OUT, f'gc_{kind}_{n}')
                if st is None or not os.path.exists(mine): continue
                ref = os.path.join(OUT, f'xl_{kind}_{n}')
                if not os.path.exists(ref):
                    b = x.Workbooks.Open(os.path.join(SRC, n)); by_excel(b, st); b.SaveAs(ref, 51); b.Close(False)
                try: d = diff(look(x, ref), look(x, mine))
                except Exception as e: d = ['열지 못함 ' + str(e)[:200]]
                bad += len(d); print(f'{n} [{kind}] ' + ('같음' if not d else f'다름 {len(d)}'))
                for z in d[:12]: print('    ', z[:420])
    finally: x.Quit()
    print('다른 곳 모두', bad)
