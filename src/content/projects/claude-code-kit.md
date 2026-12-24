---
title: "claude-code-kit"
description: "Claude Code로 개발하면서 필요해서 만든 플러그인 모음"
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

## 쓰면 뭐가 나오나

- **quality-guard**: Claude가 계획도 말하지 않고 코드부터 고치려고 하면 막는다. 뭘 먼저 해야 하는지도 같이 알려 준다
- **code-review**: PR 하나를 리뷰어 넷이 따로 보고 보고서 한 장으로 합쳐 준다. 지적마다 파일 위치가 붙는다
- **git-workflow**: 커밋 메시지를 확인받고 PR까지 올린다. 머지하고 나면 브랜치도 지운다
- **session-handoff**: 오늘 한 일을 정리하고 다음에 뭐부터 하면 되는지 남긴다
- **lookup**: 내 프로젝트에 깔린 버전에 맞춰 답을 찾는다. 출처를 달고, 확인 못 한 건 못 했다고 쓴다
- **decision-log**: 왜 이렇게 정했는지, 뭘 나중으로 미뤘는지 문서로 남긴다
- **project start (예정)**: 새 프로젝트를 시작할 때 쓴다. 아직 만드는 중이라 설치는 안 된다

필요한 것만 골라서 설치하면 된다. 문서는 한국어와 영어로 써 뒀다

## 실제 출력

### quality-guard가 막았을 때

예시 상황을 넣고 훅을 직접 돌려 봤다. 아래는 출력 앞부분이다

```text
[quality-guard] no tier declaration found in this turn for src/order.ts

Declare a tier in your reply before editing source files:
  [A] new feature / bug fix / design change -> full 6-round protocol, then wait for confirmation
  [B] review fixes / assertion or constant changes -> abbreviated check (intent, risk, why the rest is skipped)
  [C] docs / meta files -> one-line reason
```

### lookup으로 버전을 찾았을 때

이 블로그에 깔린 `astro`를 찾아 봤다. 결과가 길어서 일부만 옮겼다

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

## project start (예정)

새 프로젝트를 시작할 때 쓰려고 만들고 있다. 이름은 바뀔 수 있다

뭘 만들 건지 하나씩 물어보고, 잘못되면 프로젝트가 통째로 엎어질 만한 것부터 확인한다. 그다음 언어, DB, 로그인, 서버를 추천하는데 왜 그걸 골랐는지랑 다른 선택지도 같이 보여 준다. 내가 정하기 전에는 세팅을 시작하지 않는다

끝나면 이런 게 남는다

- 뭘 왜 골랐는지 적은 결정 문서
- 린트와 테스트가 들어 있고 바로 실행되는 프로젝트
- 처음 할 작업 하나

지금은 가상 사용자로만 시험해 봤고 FastAPI에서만 돌아가는 걸 확인했다. 실제 사람이 써 보는 건 아직이다
