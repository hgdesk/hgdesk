# 우리 엑셀을 진짜 엑셀과 비교하는 도구

다른 웹 엑셀에서 나온 문제가 우리 엑셀에도 있는지 볼 때 만들었다(2026-12-30). 고친 뒤 다시 돌려 줄어들었는지 본다. 엑셀이 깔린 PC 에서만 되고, 자료는 모두 가짜다. 만든 것은 `tests/out/compare` 에만 쌓인다(깃에 안 올라감).

```
mkdir -p tests/out/compare/{f,out,shot} && cd tests/out/compare && K=../../excel/compare
python -X utf8 $K/make.py; python -X utf8 $K/make2.py; python -X utf8 $K/make3.py; python -X utf8 $K/parts.py make   # 시험 파일 만들기
node $K/formulas.mjs      # 수식 146개와 손으로 치는 입력 49개를 엑셀의 답과 비교. 정답 truth.json 은 truth.py 가 만든 것
node $K/open.mjs          # 특수한 모양의 파일 열기(웹 표 .xls, 옛 .xls, 한셀 모양, 암호 …)
node $K/edit.mjs [이름…]   # 고치고 저장하기. 이름 = recalc links protect pics names valid rich charref hancell nodim outer shared merge wrap fill fmt misc one big(one·big 은 1분쯤)
python -X utf8 $K/verify.py     # edit.mjs 를 모두 돌린 뒤, 저장본을 진짜 엑셀로 열어 보기
node $K/whole.mjs && python -X utf8 $K/verify_whole.py   # 한글 금액이 든 파일을 통째로 저장했을 때
node $K/parts.mjs && python -X utf8 $K/parts.py check   # 칸 안 일부 글자 서식. 엑셀에서 같은 일을 한 파일과 글자마다 견준다. 그림은 shot/parts*.png
node $K/screen.mjs        # 치는 도중 단추 누르기, 한글 조합, 메뉴, 링크, 인쇄. 그림은 shot/
```

정답표는 진짜 엑셀이 답한 것이라 문항을 늘릴 때만 다시 만든다(이 폴더에서): `python -X utf8 korean.py`(한글 금액·요일·오전오후 7,319개), `typed.py`(한국식으로 친 것 203개), `fill.py`(자동 채우기 158가지, 아래로·위로). 표와 다른 것 가운데는 일부러 다르게 둔 것도 있다.

앱 안에서(먼저 `npm run build`, 맨 위 폴더에서): `FAKE=tests/out/compare/f2 N=renamed node tests/excel/compare/app.mjs` 는 파일이 열리는 사이 찾기 칸에 친 글이 엑셀로 새는지 본다. `f2` 에는 `f` 에서 `names.xlsx`·`big1.xlsx`·`renamed.xls` 를 넣어 둔다. 맞으면 「찾기 칸 "sample words here"」가 나온다.
