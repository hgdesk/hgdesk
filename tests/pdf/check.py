# 저장한 PDF 를 다른 프로그램(PyMuPDF)으로 열어 살핀다 → JSON. raw = 파일 속 모든 것을 풀어 모은 글
import json, sys
import pymupdf as fitz
fitz.TOOLS.mupdf_display_errors(False)
fitz.TOOLS.reset_mupdf_warnings()
d = fitz.open(sys.argv[1])
raw = ''
for x in range(1, d.xref_length()):
    try: raw += d.xref_object(x) + '\n'
    except Exception: pass
sys.stdout.buffer.write(json.dumps({
    'warn': fitz.TOOLS.mupdf_warnings(), 'fix': d.is_repaired, 'toc': [[t, n] for _, t, n in d.get_toc()], 'xrefs': d.xref_length(),
    'pages': [{'t': p.get_text().replace('\n', ' ').strip(), 'w': round(p.rect.width), 'h': round(p.rect.height), 'r': p.rotation, 'fields': [[w.field_name, w.field_value] for w in p.widgets()]} for p in d],
    'streams': [d.xref_stream(x)[:200].decode('latin1') for x in range(1, d.xref_length()) if d.xref_is_stream(x) and not d.xref_is_font(x) and b'BT' in (d.xref_stream(x) or b'')],
    'raw': raw,
}, ensure_ascii=False).encode('utf-8'))
