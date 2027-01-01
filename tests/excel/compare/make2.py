import zipfile,re,struct,os,random,time
import openpyxl
from openpyxl.chart import BarChart,Reference
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import PatternFill,Font,Alignment
P=lambda n:'f/'+n
def rezip(src,dst,fn):
    zi=zipfile.ZipFile(src); zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
    for i in zi.infolist(): zo.writestr(i.filename,fn(i.filename,zi.read(i)))
    zo.close()
num=lambda b:re.sub(r'[^\x00-\x7f]',lambda m:'&#%d;'%ord(m[0]),b.decode('utf8')).encode()
# openpyxl 파일: 한글 시트 이름 수식, 목록, 조건부 서식, 차트, 빈 칸
wb=openpyxl.Workbook(); s=wb.active; s.title='입력'; t=wb.create_sheet('예산 표')
for i in range(1,6): t.cell(i,1,'항목%d'%i); t.cell(i,2,i*100)
s['A1']='구분'; s['B1']='값'; s['C1']='판정'
for i in range(2,7): s.cell(i,1,'항목%d'%(i-1)); s.cell(i,2,i*10); s.cell(i,3,"=IF('예산 표'!B%d>200,\"많음\",\"적음\")"%(i-1))
s['A8']='합계'; s['B8']="=SUM(B2:B6)"
dv=DataValidation(type='list',formula1='"예,아니요,보류"'); s.add_data_validation(dv); dv.add('D2:D6')
s.conditional_formatting.add('A2:C6',FormulaRule(formula=['$C2="많음"'],fill=PatternFill('solid',bgColor='FFFF00')))
c=BarChart(); c.title='월별'; c.add_data(Reference(s,min_col=2,min_row=1,max_row=6),titles_from_data=True); c.set_categories(Reference(s,min_col=1,min_row=2,max_row=6)); s.add_chart(c,'F2')
for r in range(12,15): s.cell(r,1).font=Font(bold=True)
s['A16']='=COUNTA(A12:A14)'; s['A17']='=ISBLANK(A12)'; s['A18']='=A12=""'
wb.save(P('opx.xlsx')); rezip(P('opx.xlsx'),P('charref.xlsx'),lambda n,b:num(b) if n.endswith('.xml') else b)
def empt(n,b):
    if n=='xl/worksheets/sheet1.xml': b=re.sub(rb'<c r="(A1[234])" s="(\d+)"\s*/>',rb'<c r="\1" s="\2" t="n"><v></v></c>',b)
    return b
rezip(P('opx.xlsx'),P('empty.xlsx'),empt)
# sheetPr 는 있고 dimension 은 없는 것
def nodim(n,b):
    if n.startswith('xl/worksheets/sheet'):
        b=re.sub(rb'<dimension[^>]*/>',b'',b)
        if b'<sheetPr' not in b: b=re.sub(rb'(<worksheet[^>]*>)',rb'\1<sheetPr><tabColor rgb="FFFF0000"/></sheetPr>',b,1)
    return b
rezip(P('names.xlsx'),P('nodim.xlsx'),nodim)
# 한셀 모양: 서식 항목 일부를 AlternateContent 로 감싸고 hs 이름을 그 안에서만 선언
MC='xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'; HS='xmlns:hs="http://schemas.haansoft.com/office/spreadsheet/8.0"'
wrap=lambda x,y:f'<mc:AlternateContent {MC}><mc:Choice Requires="hs" {HS}>{y}</mc:Choice><mc:Fallback>{x}</mc:Fallback></mc:AlternateContent>'
def han(n,b):
    if n!='xl/styles.xml': return b
    x=b.decode('utf8'); fs=re.search(r'<fonts[^>]*>(.*?)</fonts>',x,re.S)[1]; one=re.findall(r'<font>.*?</font>|<font/>',fs,re.S)
    x=x.replace(one[0],wrap(one[0],one[0].replace('</font>','<hs:size val="1"/></font>')),1)
    m=re.search(r'<cellXfs[^>]*>(.*?)</cellXfs>',x,re.S); xf=re.findall(r'<xf\b[^>]*/>|<xf\b.*?</xf>',m[1],re.S); k=xf[min(1,len(xf)-1)]
    alt=(k[:-2]+' hs:extension="1"/>') if k.endswith('/>') else k.replace('<xf ','<xf hs:extension="1" ',1)
    return (x[:m.start(1)]+m[1].replace(k,wrap(k,alt),1)+x[m.end(1):]).encode()
rezip(P('print.xlsx'),P('hancell.xlsx'),han)
# 외따옴표로 적은 것
rezip(P('names.xlsx'),P('quote1.xlsx'),lambda n,b:re.sub(rb'(<(?:sheet|c|row|definedName|Relationship|Override|Default)\b)([^>]*)>',lambda m:m[1]+re.sub(rb'"([^"\']*)"',rb"'\1'",m[2])+b'>',b) if n.endswith(('.xml','.rels')) else b)
# 보호된 합친 칸: 첫 칸만 잠금 해제
def prot(n,b):
    if n=='xl/worksheets/sheet1.xml': b=re.sub(rb'<c r="(B1[234])" s="\d+"',rb'<c r="\1" s="0"',b)
    return b
rezip(P('protect0.xlsx'),P('protect.xlsx'),prot)
# 옛 xls: 글자 표 번호를 1252 로
b=bytearray(open(P('old8.xls'),'rb').read()); i=b.find(b'\x42\x00\x02\x00\xb0\x04'); print('CODEPAGE 자리',i); b[i+4:i+6]=struct.pack('<H',1252); open(P('cp1252.xls'),'wb').write(b)
# 옛 xls: 안쪽 목록의 형제 순서를 뒤집음
b=bytearray(open(P('old8.xls'),'rb').read()); ds=struct.unpack_from('<I',b,48)[0]; o=512+ds*512
for k in range(4):
    e=o+k*128; nm=b[e:e+64].decode('utf-16le').split('\0')[0]; l,r,c=struct.unpack_from('<III',b,e+68); print('  목록',k,repr(nm),hex(l),hex(r),hex(c))
    if l!=0xffffffff or r!=0xffffffff: struct.pack_into('<II',b,e+68,r,l)
open(P('cfb.xls'),'wb').write(b)
print('old5 머리',open(P('old5.xls'),'rb').read(8).hex(), b'\x09\x08' in open(P('old5.xls'),'rb').read())
# 웹에서 내려받은 표 .xls
H='''<html><head><meta http-equiv="Content-Type" content="text/html; charset=%s"></head><body><table border="1"><tr><th colspan="3" style="background:#ddd">이용 현황&trade;</th></tr><tr><td rowspan="2">구분</td><td>번호</td><td>금액</td></tr><tr><td style="mso-number-format:'\\@'">0012</td><td>1,234</td></tr><tr><td>합계&nbsp;</td><td></td><td>1,234</td></tr></table></body></html>'''
open(P('web_utf8.xls'),'wb').write((H%'utf-8').encode()); open(P('web_euckr.xls'),'wb').write((H%'euc-kr').encode('cp949'))
open(P('tab_euckr.xls'),'wb').write('이름\t번호\r\n가짜\t0012\r\n'.encode('cp949')); open(P('renamed.xls'),'wb').write(open(P('names.xlsx'),'rb').read())
open(P('euckr.csv'),'wb').write('이름,번호\r\n가짜,0012\r\n'.encode('cp949'))
# 큰 파일
for name,rows in (('big1.xlsx',20000),('big2.xlsx',150000)):
    wb=openpyxl.Workbook(write_only=True); s=wb.create_sheet('대장'); s.append(['번호','이름','구분','금액','수량','합계'])
    for i in range(2,rows+2): s.append([i-1,'가짜%d'%(i*7919%rows),('주간','야간','주말')[i%3],(i*37)%9000,i%10,'=D%d*E%d'%(i,i)])
    t=wb.create_sheet('요약'); t.append(['=SUM(대장!F2:F%d)'%(rows+1)]); t.append(['=SUMIF(대장!C:C,"주간",대장!D:D)']); wb.save(P(name)); print(name,os.path.getsize(P(name))//1024,'KB')
