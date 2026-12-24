---
title: "stage3d-ai-cinema"
description: "AI 영상을 만들기 전에 카메라와 인물 위치를 3D로 먼저 맞춰 보는 로컬 도구"
date: "2026-12-15"
stack: ["Three.js", "Python"]
demo:
  video: "/projects/stage3d-ai-cinema.mp4"
  poster: "/projects/stage3d-ai-cinema.jpg"
  width: 1180
  height: 640
  alt: "3D 바 장면을 평면도와 여러 카메라 구도로 바꿔 보고 인물 동작을 재생하는 화면 녹화"
  caption: "저장소에 들어 있는 예시 장면을 실제로 실행해 녹화 (소리 없음, 15초)"
flow:
  - "공간, 인물, 카메라 위치를 장면 파일(JSON)에 적는다"
  - "평면도와 카메라별 구도를 3D로 확인한다"
  - "5초 또는 10초 동작을 재생해 움직임을 맞춰 본다"
  - "사람이 구도를 승인하면 그 장면을 기준으로 AI 영상을 만든다"
repoURL: "https://github.com/wjdghtls95/stage3d-ai-cinema"
---

## 왜 필요한가

AI로 영상을 만들 때 장면마다 공간과 인물 위치가 달라지면 다시 생성해야 하고, 그만큼 비용이 든다

생성하기 전에 3D로 구도를 확정하면 헛되이 쓰는 생성 횟수를 줄일 수 있다

## 무엇을 하나

- 파일을 고치면 바로 반영되는 3D 미리보기
- 원본 컷, 시작 장면, 생성된 영상을 나란히 비교
- 긴 웹툰 이미지를 컷 단위로 분리
- 사람이 구도를 승인한 뒤에만 생성으로 넘어가는 작업 순서
