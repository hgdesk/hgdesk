# 가짜 PDF 만들기: python tests/pdf/make.py <폴더>  (모두 지어낸 내용. PyMuPDF 가 필요하고 앱에는 넣지 않는다)
import os, sys
import pymupdf as fitz
D = sys.argv[1]; os.makedirs(D, exist_ok=True)
F = 'C:/Windows/Fonts/malgun.ttf'
def say(p, y, t, size=11): p.insert_text((60, y), t, fontsize=size, fontname='mg', fontfile=F)
def doc(n, word, title=''):
    d = fitz.open()
    for i in range(n):
        p = d.new_page()
        if i == 0 and title: say(p, 90, title, 24); say(p, 130, '작성일: 2026. 3. 5.'); say(p, 150, '업체명: 가나상사')
        say(p, 300, f'{word} {i+1}번쪽 본문입니다')
        p.draw_rect(fitz.Rect(60, 400, 200 + i * 20, 460), fill=(.2, .5, (i % 5) / 5))
    return d
path = lambda n: os.path.join(D, n)
def save(d, n, **k): d.subset_fonts(); d.save(path(n), garbage=3, deflate=True, **k)
# 책갈피·양식 칸·쪽을 가리키는 링크가 든 것
d = doc(4, '견적', '견 적 서')
d.set_toc([[1, '첫째', 1], [1, '셋째', 3]])
for i, v in ((1, '숨은값둘'), (2, '남는값셋')):
    w = fitz.Widget(); w.field_name = f'칸{i+1}'; w.field_type = fitz.PDF_WIDGET_TYPE_TEXT; w.rect = fitz.Rect(60, 500, 300, 525); w.field_value = v
    d[i].add_widget(w)
d[0].insert_link({'kind': fitz.LINK_GOTO, 'from': fitz.Rect(60, 290, 200, 305), 'page': 1, 'to': fitz.Point(0, 0)})
save(d, '견적 가나상사.pdf')
d = doc(3, '계약', '계약서'); d[1].set_rotation(90); save(d, '계약서 붙임.pdf')
# 스캔: 그림만
d = fitz.open()
for size in ((595, 842), (842, 595)):
    p = d.new_page(width=size[0], height=size[1])
    x = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 200, 200)); x.set_rect(x.irect, (230, 220, 200)); x.set_rect(fitz.IRect(20, 20, 90, 60), (40, 40, 90)); p.insert_image(p.rect, pixmap=x, keep_proportion=False)
save(d, '스캔한 것.pdf')
# 글꼴이 들어 있지 않은 한글
d = fitz.open(); p = d.new_page(); p.insert_text((60, 90), '옛글꼴 공문', fontsize=22, fontname='korea'); p.insert_text((60, 200), '글꼴이 들어 있지 않은 본문', fontsize=11, fontname='korea'); save(d, '옛 공문.pdf')
save(doc(2, '비밀'), '암호.pdf', encryption=fitz.PDF_ENCRYPT_AES_256, user_pw='1', owner_pw='2')
save(doc(2, '제한', '제한 문서'), '제한.pdf', encryption=fitz.PDF_ENCRYPT_AES_256, user_pw='', owner_pw='2', permissions=fitz.PDF_PERM_PRINT)
d = doc(2, '서명', '서명 문서'); x = d.get_new_xref(); d.update_object(x, '<</Type/Sig/Filter/Adobe.PPKLite/ByteRange[0 1 2 3]/Contents<00>>>')
d.xref_set_key(d.pdf_catalog(), 'Perms', f'<</DocMDP {x} 0 R>>'); save(d, '서명한 것.pdf')
open(path('깨진 것.pdf'), 'wb').write(b'%PDF-1.4\n' + b'x' * 500)
save(doc(300, '긴글', '긴 보고서'), '긴 보고서.pdf')
# 쪽 크기와 방향을 묶음에서 물려받는 옛 방식
o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 3/MediaBox[0 0 300 400]/Resources<</Font<</F 7 0 R>>>>>>',
     '<</Type/Pages/Parent 2 0 R/Kids[5 0 R 6 0 R]/Count 2/Rotate 90>>', '<</Type/Page/Parent 2 0 R/Contents 10 0 R>>',
     '<</Type/Page/Parent 3 0 R/Contents 8 0 R>>', '<</Type/Page/Parent 3 0 R/Contents 9 0 R>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
for t in ('alpha', 'bravo', 'charlie'):
    s = f'BT /F 20 Tf 40 200 Td ({t}) Tj ET'; o.append(f'<</Length {len(s)}>>stream\n{s}\nendstream')
b = b'%PDF-1.4\n'; at = []
for i, x in enumerate(o): at.append(len(b)); b += f'{i+1} 0 obj{x}endobj\n'.encode()
e = len(b); b += f'xref\n0 {len(o)+1}\n0000000000 65535 f \n'.encode() + b''.join(f'{a:010d} 00000 n \n'.encode() for a in at) + f'trailer<</Size {len(o)+1}/Root 1 0 R>>\nstartxref\n{e}\n%%EOF'.encode()
open(path('물려받는 것.pdf'), 'wb').write(b)
print(len(os.listdir(D)), '개')
