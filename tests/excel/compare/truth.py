import json,os,win32com.client as w
F=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'formulas.json'),encoding='utf8'))
x=w.DispatchEx('Excel.Application'); x.Visible=False; x.DisplayAlerts=False
try:
    b=x.Workbooks.Add(); s=b.Worksheets(1); s.Name='자료'; t=b.Worksheets.Add(); t.Name='시트 2'; t.Range('A1').Value=42; k=b.Worksheets.Add(); k.Name='치기'
    for a,v in F['cells'].items(): s.Range(a).Formula=v
    s.Activate(); out={}
    for i,q in enumerate(F['formulas'],1):
        c=s.Range(f'Z{i}')
        try: c.Formula2='='+q; v=c.Value2; tx=c.Text; out[q]=['오류',tx] if isinstance(v,int) and v<-2146000000 else [v,tx]
        except Exception as e: out[q]=['입력 못 함',str(e)[:80]]
    typ={}; k.Activate(); k.Columns(3).ColumnWidth=40
    for i,q in enumerate(F['typed'],1):
        c=k.Range(f'C{i}')
        try: c.FormulaLocal=q; typ[q]=[c.Value2,c.Text,c.NumberFormatLocal]
        except Exception as e: typ[q]=['못 넣음',str(e)[:80],'']
    json.dump({'formulas':out,'typed':typ},open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'truth.json'),'w',encoding='utf8'),ensure_ascii=False,indent=1,default=str); b.Close(False)
finally: x.Quit()
print({k:v for k,v in list(typ.items())[:4]}, out['INDIRECT("\'시트 2\'!A1")'], [q for q,v in out.items() if v[0]=='입력 못 함'])
