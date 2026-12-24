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

## 무엇이 들어 있나

- `quality-guard`: 위험한 변경일수록 더 엄격한 절차를 거치고, 테스트를 먼저 쓰게 하는 장치
- `code-review`: 변경에 맞는 리뷰 수준을 고르고 PR을 여러 관점에서 검토
- `git-workflow`: 커밋부터 PR, 머지 후 정리까지의 흐름과 안전 규칙
- `session-handoff`: 하던 작업을 다음 세션으로 넘기는 진행 기록
- `lookup`: 설치된 라이브러리 버전과 1차 자료를 확인하게 하는 장치
- `decision-log`: 결정과 미룬 일이 사라지지 않게 남기는 기록

필요한 플러그인만 골라 설치할 수 있고, 문서는 한국어와 영어로 제공
