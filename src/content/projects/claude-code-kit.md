---
title: "claude-code-kit"
description: "AI에게 코딩을 맡길 때 필요한 안전장치와 작업 순서를 담은 Claude Code 플러그인 모음"
date: "2026-11-19"
status: "in-progress"
stack: ["Python", "Claude Code"]
results:
  - value: "6개"
    label: "공개한 플러그인"
  - value: "193개"
    label: "통과한 자동 테스트 (2026년 11월 CI 기준)"
repoURL: "https://github.com/wjdghtls95/claude-code-kit"
---

## 쓰면 무엇이 나오나

- **quality-guard**: Claude가 계획을 밝히지 않고 코드를 고치려 할 때<br>→ 수정이 막히고, 먼저 할 일이 안내됨
- **code-review**: PR을 검토할 때<br>→ 네 관점의 지적을 합친 보고서 하나. 지적마다 파일 위치와 처리 방법 표시
- **git-workflow**: 작업을 올릴 때<br>→ 확인받은 커밋과 PR. 머지 뒤에는 브랜치까지 정리
- **session-handoff**: 작업을 멈추거나 이어 갈 때<br>→ 한 일 요약, 다음 세션의 첫 작업
- **lookup**: 라이브러리나 최신 정보를 물을 때<br>→ 설치된 버전에 맞춘 답. 출처와 확인하지 못한 점 표시
- **decision-log**: 결정하거나 일을 미룰 때<br>→ 결정 문서, 미룬 일과 다시 꺼낼 조건

필요한 것만 골라 설치할 수 있고, 문서는 한국어와 영어로 제공

## 실제 출력

### 계획 없이 고치려 하면 막는다

`quality-guard` 훅에 예시 상황을 넣고 실행한 출력의 앞부분

```text
[quality-guard] no tier declaration found in this turn for src/order.ts

Declare a tier in your reply before editing source files:
  [A] new feature / bug fix / design change -> full 6-round protocol, then wait for confirmation
  [B] review fixes / assertion or constant changes -> abbreviated check (intent, risk, why the rest is skipped)
  [C] docs / meta files -> one-line reason
```

### 내 프로젝트에 설치된 버전을 찾는다

`lookup`의 스크립트로 이 블로그의 `astro`를 찾은 결과에서 일부만 옮김

```json
{
  "package": "astro",
  "declared": "^5.13.9",
  "installed": "5.18.2",
  "links": {
    "repository": "https://github.com/withastro/astro",
    "homepage": "https://astro.build"
  }
}
```

## 지금 만들고 있는 것

**project start (가칭)**: 새 프로젝트를 시작할 때 첫 결정을 함께 해 주는 플러그인. 준비 중이라 아직 설치할 수 없음

- 무엇을 만드는지 하나씩 묻고, 프로젝트가 무너질 만한 위험부터 확인
- 언어, DB, 로그인, 서버를 이유와 대안까지 붙여 추천
- 사용자가 확정한 뒤에만 세팅 시작
- 나오는 것: 결정 문서, 바로 실행되는 프로젝트 뼈대(린트와 테스트 포함), 첫 작업 하나

지금은 최소 기능을 만들어 가상 사용자로 시험한 단계. 동작은 FastAPI에서만 확인했고, 실제 사람이 써 보는 일이 남아 있음
