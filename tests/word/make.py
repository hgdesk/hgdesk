# 워드 보기 시험에 쓰는 가짜 파일. python make.py <놓을 폴더> (워드가 깔린 PC)
import os, sys
import win32com.client
from PIL import Image, ImageDraw
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)
at = lambda n: os.path.join(D, n)
KR, BT = '맑은 고딕', '바탕'
LONG = ('이 문서는 시험용으로 만든 가짜 자료입니다. 여러 줄에 걸친 긴 문장이 쪽의 오른쪽 끝에서 어떻게 넘어가는지 보려고 일부러 길게 적었습니다. '
        '한글과 English words, 숫자 12,345.67 그리고 (괄호)와 「낫표」를 섞어 줄이 바뀌는 자리를 견줍니다.')
EN = ('This is a made-up letter used only to compare how two editors lay out the same file. The sentence is long on purpose so that we can see where each line breaks at the right margin, '
      'and whether the spacing between words, lines and paragraphs stays the same. ')

def para(doc, t, font=KR, size=11, bold=0, al=0, after=6, left=0, first=0, color=None, style=None):
    p = doc.Paragraphs.Add(); r = p.Range; r.Text = t
    if style is not None: r.Style = style
    r.Font.Name = font
    if font in (KR, BT): r.Font.NameFarEast = font
    r.Font.Size = size; r.Font.Bold = bold
    if color is not None: r.Font.Color = color
    f = r.ParagraphFormat; f.Alignment = al; f.SpaceAfter = after; f.LeftIndent = left; f.FirstLineIndent = first
    r.InsertParagraphAfter()
    return p

def end(doc):
    r = doc.Content; r.Collapse(0)
    return r

def table(doc, rows, cols):
    t = doc.Tables.Add(end(doc), rows, cols); t.Borders.Enable = True
    t.Range.Font.Name = KR; t.Range.Font.NameFarEast = KR; t.Range.Font.Size = 10
    f = t.Range.ParagraphFormat; f.SpaceAfter = 0; f.LeftIndent = 0; f.FirstLineIndent = 0
    return t

def save(doc, n):
    doc.SaveAs2(at(n + '.docx'), 16); print(n, doc.ComputeStatistics(2), '쪽'); doc.Close(0)

w = win32com.client.DispatchEx('Word.Application'); w.Visible = False; w.DisplayAlerts = 0
try:
    # 공문: 바탕 글꼴, 번호 글, 합친 칸이 있는 표
    d = w.Documents.Add()
    para(d, '가나다 사무소', KR, 20, 1, 1, 4); para(d, '우리 동네 가짜 기관', BT, 11, 0, 1, 14)
    para(d, '수신  각 부서장', BT, 12); para(d, '제목  2027년 1분기 물품 구입 계획 알림', BT, 12, 1, 0, 12)
    for i, t in enumerate(['관련: 가나-123(2027. 1. 4.)호', '2027년 1분기 물품 구입 계획을 아래와 같이 알려 드리니 일정에 맞추어 준비하여 주시기 바랍니다. ' + LONG, LONG]):
        para(d, f'{i + 1}. ' + t, BT, 12, 0, 3, 6, 20, -20)
    for t in ['가. 기간: 2027. 1. 11.(월) ~ 3. 26.(금)', '나. 대상: 복사용지 등 12개 품목', '다. 예산: 금3,450,000원(금삼백사십오만원)']: para(d, t, BT, 12, 0, 0, 2, 40)
    t = table(d, 6, 5)
    rows = [['번호', '품목', '수량', '단가', '금액'], ['1', '복사용지 A4', '20', '23,000', '460,000'], ['2', '토너(검정)', '4', '98,000', '392,000'],
            ['3', '소화기', '3', '45,000', '135,000'], ['4', '난방유', '2', '310,000', '620,000'], ['합계', '', '', '', '1,607,000']]
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            x = t.Cell(r + 1, c + 1); x.Range.Text = v; x.Range.ParagraphFormat.Alignment = 2 if c > 1 and r else 1; x.VerticalAlignment = 1
            if r == 0: x.Shading.BackgroundPatternColor = 0xF7EBDD; x.Range.Font.Bold = 1
    t.Cell(6, 1).Merge(t.Cell(6, 4))
    para(d, '', BT, 12); para(d, '붙임  물품 목록 1부.  끝.', BT, 12, 0, 0, 24); para(d, '가나다 사무소장', KR, 18, 1, 1)
    save(d, '공문')

    # 보고서: 차례, 머리말, 쪽 번호, 그림, 글머리표, 각주, 메모
    im = Image.new('RGB', (900, 420), '#dfe9f7'); g = ImageDraw.Draw(im)
    for i, (h, c) in enumerate([(120, '#2b579a'), (220, '#217346'), (300, '#b7472a'), (180, '#7f7f7f')]): g.rectangle([90 + i * 200, 380 - h, 210 + i * 200, 380], fill=c)
    im.save(at('_p.png'))
    d = w.Documents.Add(); s = d.Sections(1)
    h = s.Headers(1).Range; h.Text = '2027년 사업 보고서(가짜)'; h.Font.NameFarEast = KR; h.Font.Size = 9; h.ParagraphFormat.Alignment = 2
    s.Footers(1).PageNumbers.Add(1)
    para(d, '2027년 사업 보고서', KR, 26, 1, 1, 20, style=-63)
    d.TablesOfContents.Add(end(d), True, 1, 2); end(d).InsertParagraphAfter(); end(d).InsertBreak(7)
    for k in range(1, 4):
        para(d, f'{k}. 사업 개요 {k}', KR, 16, 1, 0, 8, style=-2)
        para(d, f'{k}.1 추진 배경', KR, 13, 1, 0, 6, style=-3)
        for _ in range(2): para(d, LONG + ' ' + LONG, KR, 11, 0, 3, 8, 0, 11, style=-1)
        if k == 1:
            pic = d.InlineShapes.AddPicture(at('_p.png'), False, True, end(d)); pic.Width = 320; pic.Height = 150
            end(d).InsertParagraphAfter(); para(d, '그림 1. 분기별 이용 건수(가짜)', KR, 9, 0, 1, 10)
        para(d, f'{k}.2 세부 내용', KR, 13, 1, 0, 6, style=-3)
        for b in ['첫째 할 일을 정한다', '둘째 사람을 모은다', '셋째 결과를 나눈다']:
            f = para(d, b, KR, 11, 0, 0, 2).Range.ListFormat
            f.ApplyNumberDefault() if k == 2 else f.ApplyBulletDefault()
        para(d, LONG, KR, 11, 0, 3, 8, style=-1)
    d.Footnotes.Add(d.Paragraphs(d.Paragraphs.Count - 2).Range).Range.Text = '각주 시험입니다. 출처는 가짜 자료집 12쪽.' # Text= 로 주면 안 들어간다
    d.Comments.Add(Range=d.Paragraphs(20).Range, Text='이 부분 숫자를 확인해 주세요')
    d.TablesOfContents(1).Update(); save(d, '보고서')
    os.unlink(at('_p.png'))

    # 양식: 위아래와 옆으로 합친 칸이 많은 표
    d = w.Documents.Add(); d.PageSetup.LeftMargin = 50; d.PageSetup.RightMargin = 50
    para(d, '물 품 구 입 신 청 서', KR, 22, 1, 1, 14)
    t = table(d, 9, 6)
    for r in range(1, 10): t.Rows(r).HeightRule = 1; t.Rows(r).Height = 28
    def put(r, c, v, head):
        x = t.Cell(r, c); x.Range.Text = v; x.Range.Font.Bold = head; x.VerticalAlignment = 1; x.Range.ParagraphFormat.Alignment = 1
        if head: x.Shading.BackgroundPatternColor = 0xEFEFEF
    for q in [(1, 1, '신청인'), (1, 2, '소속'), (1, 4, '직위'), (2, 2, '이름'), (2, 4, '연락처'), (3, 1, '구입 기간'), (4, 1, '구입 까닭'), (5, 1, '물품'), (5, 2, '품명'), (5, 3, '규격'), (5, 4, '수량'), (5, 5, '단가'), (5, 6, '금액'), (9, 1, '비고')]: put(*q, 1)
    for q in [(1, 3, '가나팀'), (1, 5, '주임'), (2, 3, '김가람'), (2, 5, '000-0000-0000'), (3, 2, '2027. 1. 11. ~ 1. 15.(5일간)'), (4, 2, LONG), (6, 2, '의자'), (6, 3, '회전형'), (6, 4, '4'), (6, 5, '85,000'), (6, 6, '340,000'),
              (7, 2, '책상'), (7, 3, '1200x600'), (7, 4, '2'), (7, 5, '150,000'), (7, 6, '300,000'), (8, 2, '합계'), (8, 6, '640,000')]: put(*q, 0)
    t.Cell(4, 2).Range.ParagraphFormat.Alignment = 3
    for a, b in [((1, 5), (1, 6)), ((2, 5), (2, 6)), ((3, 2), (3, 6)), ((4, 2), (4, 6)), ((8, 2), (8, 5)), ((9, 2), (9, 6)), ((1, 1), (2, 1)), ((5, 1), (8, 1))]: t.Cell(*a).Merge(t.Cell(*b))
    t.Borders.OutsideLineWidth = 12
    para(d, '', KR, 11); para(d, '위와 같이 물품 구입을 신청합니다.', KR, 12, 0, 1, 12); para(d, '2027년   1월   11일', KR, 12, 0, 1, 12)
    para(d, '신청인  김가람  (서명)', KR, 12, 0, 2, 12); para(d, '☐ 승인   ☑ 보류   ☐ 반려', KR, 12, 0, 1)
    save(d, '양식')

    # 영문
    d = w.Documents.Add()
    para(d, 'Quarterly Supply Plan', 'Calibri', 24, 1, 0, 6, color=0x9A572B); para(d, 'Prepared for: All departments', 'Calibri', 11, 0, 0, 14)
    for _ in range(2): para(d, EN * 2, 'Times New Roman', 12, 0, 3, 8)
    para(d, 'Budget', 'Calibri', 16, 1, 0, 6)
    t = table(d, 4, 4); t.Range.Font.Name = 'Calibri'
    for r, row in enumerate([['Item', 'Qty', 'Unit price', 'Total'], ['Paper A4', '20', '$18.00', '$360.00'], ['Toner', '4', '$75.00', '$300.00'], ['Total', '', '', '$660.00']]):
        for c, v in enumerate(row): t.Cell(r + 1, c + 1).Range.Text = v
    para(d, '', 'Calibri', 11)
    for _ in range(3): para(d, EN * 3, 'Cambria', 11, 0, 0, 8)
    save(d, '영문')

    # 긴 문서(60쪽쯤)
    d = w.Documents.Add(); d.Content.Font.NameFarEast = KR
    for k in range(1, 61):
        para(d, f'제{k}장 긴 문서 시험', KR, 14, 1, 0, 6, style=-2)
        d.Content.InsertAfter('\r'.join([LONG + ' ' + LONG] * 5) + '\r')
    save(d, '긴 문서')

    # 옛 형식과 암호
    for n in ['공문', '보고서', '양식']:
        d = w.Documents.Open(at(n + '.docx'), False, True, False); d.SaveAs2(at(f'옛 {n}.doc'), 0); d.Close(0)
    d = w.Documents.Open(at('공문.docx'), False, True, False); d.SaveAs2(at('암호 공문.docx'), 16, False, '1234'); d.Close(0)
finally:
    w.Quit(0)
open(at('깨진 문서.docx'), 'wb').write(b'PK\x03\x04' + b'nope' * 50)
open(at('~$공문.docx'), 'wb').write(b'x' * 162)
