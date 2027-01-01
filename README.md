# 한결데스크

**내 컴퓨터 폴더에 있는 한글(hwp, hwpx), 엑셀(xls, xlsx), 워드(doc, docx), PDF, md 문서를 브라우저에서 찾고 바로 고칩니다. 문서에 초대해 실시간으로 공동작업하세요.**

설치하거나 가입하지 않습니다. 무료이고 광고가 없습니다. 문서는 폴더에 그대로 있습니다.

### [www.hgdesk.kr 열기](https://www.hgdesk.kr)

![한결데스크 화면. 왼쪽에 폴더와 문서 목록이 있고, 오른쪽에서 표가 많은 한글 서식을 고친다](images/hangul.png)

[만든 까닭](#만든-까닭) · [할 수 있는 일](#할-수-있는-일) · [쓰는 방법](#쓰는-방법) · [내 문서는 어디에 있나요](#내-문서는-어디에-있나요) · [자주 묻는 것](#자주-묻는-것) · [소스](#소스) · [English](#english)

## 만든 까닭

업무 문서는 지난 문서를 찾아 복사해서 새로 쓰는 일이 많습니다. 그런데 한글, 엑셀, 워드, PDF는 저마다 다른 프로그램에서 열립니다. 예전 문서 하나를 찾으려면 파일을 여러 개 열어 봐야 합니다.

그래서 폴더를 한 번 연결하면 본문에 있는 글로 문서를 찾고 그 자리에서 고쳐 저장하는 화면을 만들었습니다. 파일을 내려받거나 올리지 않습니다.

## 할 수 있는 일

| 기능 | 하는 일 |
|---|---|
| **문서 찾기** | 파일 이름뿐 아니라 본문에 있는 글로도 찾습니다 |
| **한글(hwp, hwpx)** | 문서를 바로 고치고 PDF로도 저장합니다 |
| **엑셀(xls, xlsx)** | 수식, 서식, 차트를 고칩니다 |
| **워드(doc, docx)** | 글과 표를 고칠 수 있습니다 |
| **PDF** | 쪽을 합치거나 나누고 글자를 고칩니다. 형광펜, 밑줄, 메모, 도장도 넣습니다 |
| **md** | 왼쪽에 글을 쓰면 오른쪽에 완성된 모양이 보입니다 |
| **새 문서** | 빈 한글(hwpx), 엑셀(xlsx), 워드(docx) 문서, 지난 문서, 정부 서식 38개 중에서 골라 시작합니다 |
| **공동작업** | 한글(hwp, hwpx), 엑셀(xlsx), 워드(docx) 문서를 다섯 명까지 실시간으로 함께 고치고 대화합니다 |
| **메일** | 네이버, 다음, 지메일의 메일쓰기에 문서를 첨부합니다 |
| **이력과 휴지통** | 문서를 고치기 전으로 되돌리고 지운 파일을 되살립니다 |

### 공동작업

초대 번호를 알려 주고 들어온 사람을 허락하면 함께 고칩니다. 상대가 쓰는 자리에 이름이 보입니다.

![두 사람이 워드 문서 하나를 함께 고치는 모습. 한 사람은 본문을, 다른 사람은 표를 고치고 왼쪽에서 대화한다](images/together.gif)

### 엑셀과 PDF

| 엑셀: 수식, 서식, 차트 | PDF: 형광펜, 밑줄, 도장 |
|---|---|
| ![엑셀 파일의 표와 차트를 고치는 화면](images/excel.png) | ![PDF 견적서에 형광펜과 밑줄을 긋고 도장을 찍은 화면](images/pdf.png) |

화면 속 문서는 모두 가짜입니다. 맨 위의 한글 문서는 법령에 있는 빈 서식입니다.

## 쓰는 방법

1. 컴퓨터에서 크롬이나 엣지로 [www.hgdesk.kr](https://www.hgdesk.kr)을 엽니다.
2. [내 폴더 열기]를 누르고 문서가 있는 폴더를 고릅니다.
3. 왼쪽 목록에서 문서를 눌러 고치고 [저장]을 누릅니다.

함께 고치려면 이렇게 합니다.

1. **시작하는 사람:** 문서를 열고 [공동작업 시작]을 누른 다음, 나온 9자리 초대 번호를 알려 줍니다.
2. **초대받은 사람:** 첫 화면의 [초대 번호 입력]에 그 번호를 넣습니다. 폴더를 고르지 않아도 됩니다.
3. **시작한 사람:** [허락]을 누르면 상대에게 문서가 열립니다. 다 고치면 [저장하고 끝내기]를 누릅니다.

## 내 문서는 어디에 있나요

문서와 이력은 모두 내 폴더에 있습니다. 혼자 쓸 때는 문서를 서버로 보내지 않습니다.

```mermaid
flowchart LR
  A[내 폴더] <-->|찾기, 고치기, 저장| B[내 브라우저]
  B <-->|공동작업을 할 때만, 잠근 채로| C[공동작업 서버]
  C <-->|잠근 채로| D[상대의 브라우저]
```

문서가 밖으로 나가는 때는 두 가지입니다.

- **공동작업을 할 때:** 문서와 대화를 브라우저에서 잠근 다음 서버에 둡니다. 푸는 열쇠는 함께하는 사람의 브라우저에만 있어서 만든 사람도 읽을 수 없습니다. [저장하고 끝내기]를 누르면 서버에서 바로 지웁니다. 끝내지 않아도 마감 7일 뒤에는 지웁니다. 서버는 보통 서울이지만 다른 나라가 될 수도 있습니다.
- **메일에 첨부할 때:** 고른 메일 회사로 올라갑니다.

자세한 내용은 [개인정보 처리방침](https://www.hgdesk.kr/privacy)에 있습니다.

## 자주 묻는 것

**한글이나 오피스가 깔려 있지 않아도 열리나요?**<br>
네. 브라우저만 있으면 됩니다. 문서에 쓴 글꼴이 컴퓨터에 없으면 비슷한 글꼴로 보입니다.

**회사에서 써도 되나요?**<br>
네, 누구나 무료로 씁니다. 문서를 밖에 두면 안 되는 곳이라면 공동작업과 메일첨부는 그곳의 규정을 먼저 확인해 주세요.

**잘못 고치면 어떻게 하나요?**<br>
저장할 때마다 고치기 전 문서를 폴더 안의 「한결데스크 이력」에 남깁니다. [이력]에서 골라 되돌립니다.

**인터넷이 없어도 되나요?**<br>
아니요. 화면과 편집기를 인터넷에서 불러옵니다. 공동작업을 하다가 잠깐 끊긴 것은 괜찮습니다. 쓰던 글은 컴퓨터에 남아 있다가 이어지면 합쳐집니다.

**맥이나 휴대폰에서도 되나요?**<br>
윈도우의 크롬에서 만들고 시험했습니다. 맥에서는 아직 확인하지 못했습니다. 휴대폰 화면에는 맞추지 않았습니다.

## 알아 두세요

- **시험판입니다.** 중요한 문서는 사본을 따로 두고 쓰세요.
- 크롬과 엣지에서만 됩니다. 다른 브라우저에는 폴더를 연결하는 기능이 없습니다.
- 한글, 엑셀, 워드에서 볼 때와 모양이 조금 다를 수 있습니다. 그런 곳은 계속 고치고 있습니다.
- 엑셀 매크로는 파일에 그대로 남지만 실행되지 않습니다.
- PDF에 찍는 도장은 그림입니다. 법에서 인정하는 전자서명이 아닙니다.
- 메일에 자동으로 첨부하려면 크롬 확장 프로그램 [한결데스크 메일](https://chromewebstore.google.com/detail/gjcbadjhnopenpkpmigpppnhmmkmapla)을 설치합니다. 설치하지 않으면 파일을 내려받아 직접 첨부합니다.

계획한 기능은 다 들어갔습니다. 당분간 새 기능을 더하기보다 있는 것을 다듬습니다.

## 잘못된 곳을 찾았다면

[오류 신고 양식](../../issues/new?template=bug.yml)에 적어 주세요. 깃허브 계정이 있어야 합니다. 누구나 볼 수 있는 곳이니 **실제 업무 문서나 개인정보가 보이는 화면은 올리지 마세요.**

남의 문서를 볼 수 있게 되는 것 같은 보안 문제는 양식에 적지 말고 hgdeskhelp@gmail.com으로 알려 주세요.

## 소스

이 저장소에 있습니다. 켜 보는 법과 폴더 설명은 [개발.md](개발.md)에 적었습니다. 고친 것을 보내 주시려면 먼저 [Issues](../../issues)에 무엇을 고칠지 적어 주세요.

| 무엇 | 어디 | 사용 조건 |
|---|---|---|
| 한결데스크(앱, 공동작업 서버, 확장 프로그램) | 이 저장소 | [AGPL-3.0](LICENSE) |
| 한글 편집기와 엔진: [rhwp](https://github.com/edwardkim/rhwp)를 고친 판 | [hgdesk/rhwp](https://github.com/hgdesk/rhwp) | MIT |
| 엑셀 화면: ArtCraft 팀의 [GridCraft](https://github.com/storytold/gridcraft)를 고친 판 | [고친 내용](tools/gridcraft-20261231.patch) | MIT 또는 Apache-2.0 |
| 워드 화면: [CryptPad의 ONLYOFFICE 브라우저판](https://github.com/cryptpad/onlyoffice-editor)(Euro-Office 바탕)에 더하고 바꾼 것 | `word/`, `tools/put-word.mjs` | AGPL-3.0 |

누구나 쓰고 고치고 나눌 수 있습니다. 고친 판을 나눠 주거나 인터넷으로 서비스할 때는 고친 소스도 같은 조건으로 공개해야 합니다. 가져다 쓴 부품과 글꼴은 [THIRD_PARTY.md](THIRD_PARTY.md)에 있습니다. 이 프로그램들을 만들어 나눠 주신 분들께 고맙습니다.

## English

Hangyeol Desk opens the documents in a folder on your computer right in the browser. You can search them by content and edit Hangul (hwp, hwpx), Excel, Word, PDF and Markdown files in place. There is nothing to install and no sign-up.

- Files stay in your folder. Nothing is uploaded unless you co-edit a document or attach it to an e-mail.
- Up to five people can edit a Hangul, Excel or Word document together in real time. Documents and chat are encrypted in the browser before they reach the server, and only the participants hold the key.
- It needs Chrome or Edge on a desktop computer. The interface is in Korean only for now.
- The source is licensed under AGPL-3.0. It builds on [rhwp](https://github.com/edwardkim/rhwp), [GridCraft](https://github.com/storytold/gridcraft) and [CryptPad's ONLYOFFICE build](https://github.com/cryptpad/onlyoffice-editor).

---

Copyright (C) 2026-2027 hgdesk

한결데스크는 한글과컴퓨터, 마이크로소프트를 비롯해 위에 적은 회사나 프로젝트가 만들거나 보증하는 프로그램이 아닙니다. 제품 이름은 각 회사의 상표입니다.
