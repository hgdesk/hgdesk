# 가져다 쓴 것

한결데스크는 아래의 것들을 바탕으로 만들었습니다. 저마다의 사용 조건은 그대로 이어집니다. 한결데스크 자체의 사용 조건은 [LICENSE](LICENSE)(AGPL-3.0)에 있습니다.

## 고쳐서 쓰는 것

| 이름 | 쓰는 곳 | 사용 조건 | 고친 소스 |
|---|---|---|---|
| [rhwp](https://github.com/edwardkim/rhwp) | 한글 편집기와 엔진 | MIT, Copyright (c) 2025-2026 Edward Kim | [hgdesk/rhwp](https://github.com/hgdesk/rhwp) |
| [GridCraft](https://github.com/storytold/gridcraft) | 엑셀 화면 | MIT 또는 Apache-2.0, Copyright (c) 2026 ArtCraft Team and the GridCraft contributors | [tools/gridcraft-20261231.patch](tools/gridcraft-20261231.patch) |
| [onlyoffice-editor](https://github.com/cryptpad/onlyoffice-editor), [onlyoffice-x2t-wasm](https://github.com/cryptpad/onlyoffice-x2t-wasm) | 워드 화면 | AGPL-3.0, Copyright (C) Ascensio System SIA, Euro-Office contributors, XWiki CryptPad Team | `word/`, `tools/put-word.mjs` |

- 엑셀 화면에 함께 든 것은 [public/gridcraft/NOTICE](public/gridcraft/NOTICE)와 [public/gridcraft/ATTRIBUTION.md](public/gridcraft/ATTRIBUTION.md)에 있습니다. 메뉴 아이콘은 [Tabler Icons](https://github.com/tabler/tabler-icons)(MIT, Copyright (c) 2020-2026 Paweł Kuna)에서 쓰는 것만 추렸습니다.
- 한글 엔진의 일부 고침은 [이음오피스](https://github.com/pblsketch/ieumoffice)(Apache-2.0)를 만든 pblsketch 님의 허락을 받고 가져왔습니다.

## 부품

| 이름 | 쓰는 곳 | 사용 조건 |
|---|---|---|
| [React](https://github.com/react/react) | 화면 | MIT |
| [@rhwp/editor](https://github.com/edwardkim/rhwp) | 한글 편집기를 화면에 끼우기 | MIT |
| [pdf.js](https://github.com/mozilla/pdf.js) | PDF 보기 | Apache-2.0 |
| [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib), [@cantoo/fontkit](https://github.com/cantoo-scribe/fontkit) | PDF 만들기와 고치기 | MIT |
| [marked](https://github.com/markedjs/marked) | md 모양 보기 | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | md 속 위험한 것 거르기 | Apache-2.0 또는 MPL-2.0 |
| [fflate](https://github.com/101arrowz/fflate) | 압축 풀고 묶기 | MIT |
| [emf-converter](https://github.com/ChristopherVR/emf-converter) | 워드에 든 윈도우 그림(EMF, WMF) 보기 | Apache-2.0 |

## 글꼴과 자료

| 이름 | 쓰는 곳 | 사용 조건 |
|---|---|---|
| 나눔고딕, 나눔명조 | PDF 글자(`public/fonts/`) | SIL OFL 1.1, 글은 같은 폴더에 있습니다 |
| [Pretendard](https://github.com/orioncactus/pretendard) | 화면 글자(인터넷에서 받음) | SIL OFL 1.1 |
| 정부 서식 38개 | 새 문서(`public/forms/`) | 법령의 별지 서식입니다. 법령은 저작권 보호 대상이 아닙니다(저작권법 제7조). [국가법령정보센터](https://www.law.go.kr)에서 받았습니다 |
| `vbaProject.bin` | 매크로가 든 엑셀의 시험(`tests/excel/`) | [XlsxWriter](https://github.com/jmcnamara/XlsxWriter), BSD-2-Clause, Copyright (c) 2013-2026 John McNamara |

한글 편집기에 든 글꼴은 [hgdesk/rhwp](https://github.com/hgdesk/rhwp)의 글꼴 목록에, 워드 화면에 든 글꼴은 [word/NOTICE.txt](word/NOTICE.txt)에 있습니다.

「한글」과 「HWP」는 한글과컴퓨터의 상표이고 「엑셀」, 「Excel」, 「워드」, 「Word」는 마이크로소프트의 상표입니다. 한결데스크는 위에 적은 회사나 프로젝트가 만들거나 보증하는 프로그램이 아닙니다.
