---
title: "stage3d-ai-cinema"
description: "AI로 영상을 뽑기 전에 카메라와 인물 위치를 3D로 먼저 맞춰 보는 도구"
date: "2026-12-15"
stack: ["Three.js", "Python"]
demo:
  video: "/projects/stage3d-ai-cinema.mp4"
  poster: "/projects/stage3d-ai-cinema.jpg"
  width: 1180
  height: 640
  alt: "3D 바 장면을 평면도와 여러 카메라 구도로 바꿔 보고 인물 동작을 재생하는 화면 녹화"
  caption: "저장소에 있는 예시 장면을 직접 돌려서 녹화했다. 소리는 없다"
flow:
  - "원작 컷을 주면 AI가 공간과 인물, 카메라 위치를 짐작해서 장면 파일을 만든다"
  - "만든 장면이 위쪽 목록에 뜬다. 거기서 장면을 고르고 카메라 구도도 바꿔 본다"
  - "평면도로 위치를 보고, 5초나 10초짜리 동작을 재생해 본다"
  - "이상한 데를 말하면 AI가 파일을 고치고 화면이 바로 바뀐다"
  - "내가 괜찮다고 해야 이미지와 영상을 만들기 시작한다"
repoURL: "https://github.com/wjdghtls95/stage3d-ai-cinema"
---

## 왜 만들었나

AI로 영상을 만들면 컷마다 방 구조나 인물 위치가 달라진다. 그러면 다시 뽑아야 하고 그때마다 돈이 든다

그래서 3D로 구도를 먼저 정해 놓고 뽑기로 했다

## 다른 기능

- 원본 컷, 시작 장면, 완성된 영상을 나란히 놓고 볼 수 있다
- 세로로 긴 웹툰 이미지를 컷별로 잘라 준다
