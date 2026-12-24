---
title: "어디뒀지"
description: "오래 안 건드릴 물건을 어디에 뒀는지 사진과 이름으로 남겨 두고, 나중에 검색해서 찾는 웹앱"
date: "2026-12-09"
status: "in-progress"
stack: ["TypeScript", "IndexedDB", "Service Worker"]
results:
  - value: "1,252개"
    label: "통과한 자동 테스트 (2026년 12월 CI 기준)"
demo:
  video: "/projects/where-did-i-put-it.mp4"
  poster: "/projects/where-did-i-put-it.jpg"
  width: 584
  height: 1140
  alt: "여권을 안방 서랍장 둘째 칸에 뒀다고 저장한 뒤 이름으로 다시 찾는 화면 녹화"
  caption: "실제 앱을 데스크톱 브라우저에서 휴대폰 크기로 녹화 (소리 없음, 15초). 물건과 사진은 예시"
flow:
  - "물건 이름과 둔 장소를 적고, 원하면 사진을 더한다"
  - "저장하면 이 기기의 브라우저(IndexedDB)에 남는다"
  - "나중에 물건이나 장소 이름으로 검색한다"
  - "장소 사진을 눌러 크게 보고 찾으러 간다"
repoURL: "https://github.com/wjdghtls95/where-did-i-put-it"
---

## 무엇을 하나

- 물건 이름과 보관한 장소를 기록, 사진은 선택
- 물건 이름이나 장소 이름으로 검색
- 데이터는 기본적으로 내 기기 안에만 저장, 계정과 추적 없음
- 파일 하나로 백업하고 다시 불러오기
- 원하면 내 컴퓨터에 띄운 작은 서버로 사본 보내기

## 지금 어디까지 왔나

- 저장, 검색, 백업, 서버로 보내기까지 구현
- 자동 테스트와 데스크톱 Chrome으로 확인
- 아직 배포 전이고, 실제 아이폰에서의 확인이 남아 있음
