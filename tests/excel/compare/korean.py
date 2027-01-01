# 한글 금액·요일·오전오후: 진짜 엑셀의 답을 korean.json 에 모은다(엑셀이 깔린 PC 에서만). cell = 칸 서식으로 보이는 글, text = TEXT 함수의 답
import json, os, win32com.client as w
D = [f'[DBNum{k}]' for k in (1, 2, 3, 4)]
NUM = [0, 1, 5, 10, 11, 15, 20, 100, 101, 110, 111, 1000, 1001, 1010, 1100, 1111, 10000, 10001, 11000, 12345, 20000, 100000, 101010, 110000, 1000000, 1234567, 10000000, 10010000, 11111111, 100000000, 100000001, 100010000, 123456789, 1000000000, 1000000000000, 1234567890123, 10000000000000000, 0.5, 1.5, 12.34, 46324.6, 1234567.891, -1, -12345, -1.5, 1e-7]
NF = [d + t for d in D for t in ('General', '[$-412]General', '0', '#,##0', '0.00', '000', '[$-412]0', '"금 "General"원정"', '[$-ko-KR]General"원"')] + ['[$-412]General', '[$-412][DBNum4]General', '[DBNum1][$-411]General', '[DBNum1][$-804]General', '[DBNum2][$-411]General', '[DBNum2][$-804]General', '[DBNum4][$-411]General', '[DBNum4][$-804]General', '[DBNum1][$-404]General', '[DBNum4]@', '[DBNum4]General;"음 "General', '[DBNum1]0%', '[DBNum1]# ?/?', '[DBNum1]0.0E+0', '[DBNum4]#,##0.00', '[DBNum4]"제"0"호"', '[DBNum4]\\제0\\호']
DAY = [46324.6, 46325.25, 46326, 46327.0, 46328.999, 46329.5, 46330.4, 1, 0.5, 0.0, 0.999, 60, 59, 46385]
DF = ['aaa', 'aaaa', 'a', 'aa', 'aaaaa', 'AAA', '(aaa)', 'yyyy-mm-dd (aaa)', 'yyyy"년" m"월" d"일" aaaa', 'm"월" d"일"(aaa)', '[$-412]aaa', '[$-409]aaa', '[$-411]aaa', '[$-411]aaaa', '[$-804]aaaa', '[$-ko-KR]aaaa', 'ddd', 'dddd', '[$-412]ddd', '[$-412]dddd', '[$-ko-KR]dddd', '[$-411]ddd', '[$-409]ddd', '[$-412]mmm', '[$-412]mmmm', '[$-412]mmmmm', '[$-409]mmmm',
  'AM/PM h:mm', 'h:mm AM/PM', 'am/pm h:mm', '[$-412]AM/PM h:mm', '[$-412]AM/PM h:mm;@', '[$-ko-KR]AM/PM h:mm', '[$-409]h:mm AM/PM', '[$-409]h:mm AM/PM;@', '[$-411]AM/PM h:mm', '[$-412]h:mm A/P', '[$-412]yyyy"년" m"월" d"일" AM/PM h:mm', '[$-412]AM/PM h"시" mm"분"', 'AM/PM h"시" mm"분"', 'yyyy-mm-dd AM/PM h:mm', '[$-F800]dddd, mmmm dd, yyyy', '[$-F400]h:mm:ss AM/PM', '[$-x-sysdate]dddd, mmmm dd, yyyy', '[$-x-systime]h:mm:ss AM/PM',
  '[DBNum1][$-412]yyyy"년" m"월" d"일"', '[DBNum4]yyyy"년" m"월" d"일"', '[DBNum4][$-412]yyyy"년" m"월" d"일" aaaa', '[DBNum1]h"시" mm"분"', '[DBNum4][$-412]AM/PM h"시" mm"분"', '[DBNum1]yyyy-mm-dd', '[DBNum2]yy"년" mm"월"', 'gg', 'ggg e', 'e', '[$-412]e', '[$-F800]', '[$-F400]', 'yyyy.mm.dd.aaa', 'mm/dd aaa', 'd aaa', 'h aaa', '[$-412]d-mmm-yy', '[$-412]aaaa;@', '[$-1000412]aaa',
  '[DBNum3]yyyy"년" m"월" d"일"', '[DBNum3]yyyy-mm-dd', '[DBNum3]h:mm:ss', '[DBNum2]yyyy"년" m"월" d"일"', '[DBNum2]h:mm:ss', '[DBNum4]yyyy-mm-dd', '[DBNum4]yy.m.d', '[DBNum1]yy.m.d', '[DBNum4]h:mm:ss', '[DBNum4][h]:mm', '[DBNum1][h]:mm', '[DBNum4]h:mm:ss.00', '[DBNum4]mmm d', '[DBNum4][$-412]mmmm d', '[DBNum4][$-412]mmm d', '[DBNum4]e"년"', '[Red][DBNum4]d"일"', '[$-F800]dddd\\,\\ mmmm\\ dd\\,\\ yyyy', '[$-F800]dddd, mmmm dd, yyyy;@', '[$-412]h:mm A/P', 'h:mm a/p', '[$₩-412]#,##0']
TF = [('G/표준', None)] + [(f.replace('General', 'G/표준'), None) for f in NF if 'General' in f] + [(f, None) for f in NF if 'General' in f][:12] + [(f, None) for f in NF if 'General' not in f]
x = w.DispatchEx('Excel.Application'); x.DisplayAlerts = False
try:
    b = x.Workbooks.Add(); s = b.Worksheets(1); s.Columns.ColumnWidth = 60
    out = {'cell': {}, 'text': {}, 'numberstring': {}}
    def cells(fmts, vals):
        for f in fmts:
            r = s.Range(s.Cells(1, 1), s.Cells(len(vals), 1)); r.Clear(); r.Value = [[v] for v in vals]
            try: r.NumberFormatLocal = f.replace('General', 'G/표준') # 한국어 엑셀은 General 을 이렇게 적는다. 파일에는 General 로 들어간다
            except Exception: out['cell'][f] = None; continue
            r.ColumnWidth = 100
            out['cell'][f] = [[v, s.Cells(i + 1, 1).Text] for i, v in enumerate(vals)]
    def texts(fmts, vals):
        for f in fmts:
            r = s.Range(s.Cells(1, 1), s.Cells(len(vals), 1)); r.Clear(); r.Value = [[v] for v in vals]; r.NumberFormatLocal = 'G/표준'
            q = s.Range(s.Cells(1, 2), s.Cells(len(vals), 2)); q.NumberFormatLocal = 'G/표준'; q.Formula = '=TEXT(A1,"%s")' % f.replace('"', '""')
            out['text'][f] = [[v, s.Cells(i + 1, 2).Text] for i, v in enumerate(vals)]
    cells(NF, NUM); cells(DF, DAY); texts([t for t, _ in TF], NUM); texts(DF, DAY)
    for k in (0, 1, 2, 3, 4, 1.9, '"1"'):
        vals = NUM + [99999999999999999999]
        r = s.Range(s.Cells(1, 1), s.Cells(len(vals), 1)); r.Clear(); r.Value = [[v] for v in vals]
        q = s.Range(s.Cells(1, 2), s.Cells(len(vals), 2)); q.NumberFormatLocal = 'G/표준'; q.Formula = f'=NUMBERSTRING(A1,{k})'
        out['numberstring'][str(k)] = [[v, s.Cells(i + 1, 2).Text] for i, v in enumerate(vals)]
    out['odd'] = {}
    for f in ('=NUMBERSTRING("12",1)', '=NUMBERSTRING("가",1)', '=NUMBERSTRING(TRUE,1)', '=NUMBERSTRING(A99,1)', '=NUMBERSTRING(1)', '=NUMBERSTRING({1,2},1)', '=TEXT("가","[DBNum4]G/표준")', '=TEXT(TRUE,"[DBNum4]G/표준")', '=TEXT(1000,"g/표준")', '=TEXT(1000,"G/표준원")', '=TEXT(1000,"General")', '=TEXT(1000,"Standard")', '=TEXT("2026-10-29","aaa")', '=TEXT(1000000,"[DBNum4]")', '=TEXT(1234,"[DBNum1][$-412]#,##0")'):
        s.Cells(1, 3).Clear()
        try: s.Cells(1, 3).Formula = f; out['odd'][f] = s.Cells(1, 3).Text
        except Exception: out['odd'][f] = '(안 들어감)'
    json.dump(out, open('korean.json', 'w', encoding='utf8'), ensure_ascii=False, indent=0)
finally:
    b.Close(False); x.Quit()
