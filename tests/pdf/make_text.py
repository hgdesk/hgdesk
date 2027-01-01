# 글자 수정 시험용 가짜 견적서: python tests/pdf/make_text.py <폴더>  (모두 지어낸 내용. PyMuPDF 가 필요하고 앱에는 넣지 않는다)
import os, sys
import pymupdf as f
D = sys.argv[1]; os.makedirs(D, exist_ok=True)
F = 'C:/Windows/Fonts/malgun.ttf'
fo = f.Font(fontfile=F); d = f.open(); p = d.new_page()
def say(x, y, t, s=11, al=0, c=(0, 0, 0), **k): # al = 0 왼쪽, .5 가운데, 1 오른쪽
    p.insert_text((x - fo.text_length(t, s) * al, y), t, fontsize=s, fontname='mg', fontfile=F, color=c, **k)
say(297.6, 90, '견 적 서', 26, .5)
p.draw_rect(f.Rect(60, 120, 535, 146), fill=(.1, .25, .5))
for x, t, al in ((70, '품목', 0), (300, '수량', .5), (520, '금액', 1)): say(x, 138, t, 11, al, (1, 1, 1))
for i, (a, b, c) in enumerate((('복사용지', '12', '1,200,000원'), ('토너', '3', '95,000원'), ('현수막 제작', '1', '330,000원'))):
    y = 170 + i * 26; say(70, y, a); say(300, y, b, 11, .5); say(520, y, c, 11, 1); p.draw_line((60, y + 8), (535, y + 8))
for x in (70, 70.3): say(x, 300, '굵게 겹쳐 쓴 글 2026. 3. 5.')
say(400, 420, '세로로 돌린 글', 12, rotate=90)
p.insert_text((70, 380), 'Times 1234 (abc) test', fontsize=14, fontname='tiro')
q = d.new_page(); q.insert_text((70, 200), '돌린 쪽의 글 100원', fontsize=14, fontname='mg', fontfile=F); q.set_rotation(90)
q = d.new_page(); x = f.Pixmap(f.csRGB, f.IRect(0, 0, 100, 100)); x.set_rect(x.irect, (230, 220, 200)); q.insert_image(q.rect, pixmap=x, keep_proportion=False) # 스캔한 쪽
d.subset_fonts(); d.save(os.path.join(D, '글자 견적.pdf'), garbage=3, deflate=True)
