# 정부 서식 받기: python tools/get-forms.py <받아 둘 폴더>   (한/글이 깔린 PC. 한 해에 한 번이면 된다)
# 국가법령정보센터에서 규칙의 별지 서식을 받아 .hwpx 로 바꿔 public/forms 에 둔다. 서식의 내용은 고치지 않는다
# 이용 조건: 법령은 저작권 보호 대상이 아니고(저작권법 제7조) 영리 이용까지 자유(law.go.kr 「법적효력/저작권」, 2026-12-29 확인)
import html, json, os, re, sys, time, urllib.parse, urllib.request, zipfile
from pyhwpx import Hwp

LAWS = [ # 앱에 보일 이름, 규칙 이름
    ('재무·회계 규칙', '사회복지법인및사회복지시설재무ㆍ회계규칙'),
    ('우선구매 특별법', '중증장애인생산품우선구매특별법시행규칙'),
]
TMP = os.path.abspath(sys.argv[1]); os.makedirs(TMP, exist_ok=True)
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'forms'); os.makedirs(OUT, exist_ok=True)

def get(url):
    for n in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40) as r: return r.read()
        except OSError:
            if n == 2: raise
            time.sleep(3)

def save(p, b):
    with open(p, 'wb') as f: f.write(b)

# 만든 사람·저장한 사람 같은 파일 속성을 비우고 미리보기 그림을 뺀다
def clean(p):
    with zipfile.ZipFile(p) as z: parts = [(i.filename, z.read(i)) for i in z.infolist() if i.filename != 'Preview/PrvImage.png']
    with zipfile.ZipFile(p, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, b in parts:
            if n == 'Contents/content.hpf':
                t = re.sub(r'(<opf:title>)[^<]*', r'\1', b.decode('utf8'))
                b = re.sub(r'(<opf:meta name="(?:creator|lastsaveby|subject|description|keyword|date)"[^>/]*>)[^<]*', r'\1', t).encode('utf8')
            z.writestr(n, b, zipfile.ZIP_STORED if n == 'mimetype' else zipfile.ZIP_DEFLATED)

hwp = Hwp(new=True, visible=False)
laws, keep = [], {'list.json'}
try:
    for g, (short, law) in enumerate(LAWS):
        page = get('https://www.law.go.kr/' + urllib.parse.quote('법령') + '/' + urllib.parse.quote(law)).decode('utf8')
        seq = re.search(r'id="lsiSeq" value="(\d+)"', page)[1]
        s = get(f'https://www.law.go.kr/LSW/lsBylInfoR.do?lsiSeq={seq}').decode('utf8')
        forms = []
        for by, day, no, name in re.findall(r'<option value="(\d+),\d+,\d+,\d+,(\d+)">\[서식 ([^\]]+)\]\s*([^<]*)</option>', s):
            src = os.path.join(TMP, by + '.hwp')
            if not os.path.exists(src):
                d = get(f'https://www.law.go.kr/LSW/lsBylContentsInfoR.do?bylSeq={by}').decode('utf8')
                b = get('https://www.law.go.kr/LSW/flDownload.do?flSeq=' + re.search(r'id="hanFlSeq"[^>]*value="(\d+)"', d)[1])
                if b[:4] != b'\xd0\xcf\x11\xe0' and b[:2] != b'PK': raise SystemExit(f'한글 파일이 아님: {name}')
                save(src, b); time.sleep(1)
            m = re.match(r'(\d+)(?:의(\d+))?$', no.strip())
            fid = f'{g + 1}-{m[1]}' + (f'-{m[2]}' if m[2] else '')
            fn = fid + '.hwpx'
            hwp.open(src)
            text = re.sub(r'\s+', ' ', hwp.get_text_file('UNICODE', '')).strip()
            pages = hwp.PageCount
            hwp.save_as(os.path.join(OUT, fn), 'HWPX')
            hwp.clear()
            clean(os.path.join(OUT, fn))
            keep.add(fn)
            forms.append({'id': fid, 'no': f'제{m[1]}호' + (f'의{m[2]}' if m[2] else ''), 'name': re.sub(r'\s+', ' ', html.unescape(name)).strip(), 'text': text})
            print(fid, forms[-1]['no'], forms[-1]['name'], f'{pages}쪽', os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB', flush=True)
        laws.append({'name': short, 'law': html.unescape(re.search(r'id="lsNm" value="([^"]+)"', page)[1]), 'day': f'{day[:4]}-{day[4:6]}-{day[6:]}', 'forms': forms})
finally:
    hwp.quit()
for f in os.listdir(OUT):
    if f not in keep: os.remove(os.path.join(OUT, f)) # 없어진 서식
save(os.path.join(OUT, 'list.json'), json.dumps(laws, ensure_ascii=False).encode('utf8'))
print('서식', sum(len(x['forms']) for x in laws), '개', sum(os.path.getsize(os.path.join(OUT, f)) for f in keep) // 1024, 'KB')
