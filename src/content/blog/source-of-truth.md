---
title: "단일 원본과 표시 (Source of Truth)"
description: "PR 라벨과 승인 기록이 서로 다를 때 어느 쪽을 믿을지 미리 정하고, 라벨만 보고 머지하지 않게 하는 방법"
date: "2027-01-01"
tags: ["아키텍처"]
qa_done: true
rewritten: true
---

PR에 `approved` 라벨이 붙어 있다고 해 보자
근데 승인 기록을 열어 보니 아직 대기 중이다

이 PR은 머지해도 될까

어느 쪽을 믿을지 미리 정해 두지 않으면 답할 수 없다
그래서 진짜 기록은 한 곳에만 두고, 나머지는 그걸 보여 주기만 하게 한다
이 진짜 기록을 단일 원본, 영어로는 source of truth라고 한다

## 네 군데에 적힌 승인됨

팀 협업을 자동화하면서 승인 상태가 보이는 곳이 여러 군데가 됐다

| 어디 | 역할 |
|---|---|
| 승인 서버의 기록 | 원본 |
| PR 라벨 | 표시 |
| PR 댓글 | 표시 |
| Discord 글 | 표시 |

네 곳이 늘 같으면 문제가 없다
하나라도 어긋나면 그때부터는 원본이 이긴다

여러 곳에 적는 것 자체는 괜찮다
PR 목록에서 라벨만 보고 상태를 알 수 있으면 편하다
다만 편하게 보려고 붙인 것과 판단할 때 읽는 것은 따로 둬야 한다

## 승인 없이도 붙는 라벨

라벨을 원본으로 쓰지 않은 이유가 있다
라벨을 바꿀 수 있는 사람이면 승인하지 않고도 `approved`를 붙일 수 있다
실수로 붙이거나 떼는 일도 생긴다

그래서 라벨이 붙어 있다는 것만으로는 누가 승인했다고 말할 수 없다

```ts
// 개념을 보여주는 예시 코드
type PullRequest = { number: number; headSha: string; labels: string[] }
type ApprovalRecord = {
  status: 'pending' | 'approved' | 'cancelled'
  commitSha: string
}

// ❌ 표시를 보고 판단, 라벨만 붙이면 통과
function canMergeByLabel(pr: PullRequest) {
  return pr.labels.includes('approved')
}

// ✅ 원본을 읽고 판단
function canMerge(pr: PullRequest, record: ApprovalRecord | null) {
  if (record === null) return false
  return record.status === 'approved' && record.commitSha === pr.headSha
}
```

승인 서버도 머지 전에 확인할 때 라벨을 근거로 삼지 않는다
원본에 적힌 상태와 커밋 SHA로 판단한다
커밋까지 보는 이유는 [사람 승인 글](/blog/human-in-the-loop/)에 적어 뒀다

## 쓰는 곳은 하나, 보여 주는 곳은 여럿

정한 규칙은 세 가지다

- 상태를 바꿀 때는 원본에만 쓴다
- 라벨, 댓글, Discord 글은 원본을 보고 만든다
- 머지해도 되는지 판단할 때는 항상 원본을 읽는다

순서도 중요하다
표시를 먼저 바꾸면 원본 저장이 실패했을 때 라벨만 승인으로 남는다

```ts
// 개념을 보여주는 예시 코드

// ❌ 저장이 실패하면 라벨만 approved로 남음
await addLabel(prNumber, 'approved')
await saveApproval(prNumber, commitSha)

// ✅ 원본을 먼저 바꾸고 표시를 맞춤
await saveApproval(prNumber, commitSha)
await addLabel(prNumber, 'approved')
```

아래처럼 써도 라벨 붙이기가 실패하면 둘은 어긋난다
그래도 원본은 맞으니 그걸 보고 라벨을 다시 붙이면 된다
반대로 라벨만 남았다면 정말 승인이 있었는지 라벨만 보고는 알 수 없다

## 라벨을 떼면 요청이 취소되는데

여기서 헷갈리는 게 하나 있다
지금 승인 서버는 라벨을 떼면 승인 요청을 `cancelled`로 바꾼다

라벨이 상태를 바꿨으니 라벨이 원본처럼 보인다
실제로는 라벨을 뗐다는 소식을 서버가 받고, 원본에 취소를 적는다

```
라벨을 뗌
  → 서버가 이벤트를 받음
  → 원본에 cancelled를 적음
  → 이후 판단은 원본을 읽음
```

라벨은 요청을 전하는 버튼으로 쓰였을 뿐이다
취소됐는지 알고 싶을 때 라벨이 있는지 보는 게 아니라 원본을 본다

## 그래도 사람은 라벨을 믿는다

코드는 원본만 읽게 만들 수 있다
사람은 그렇지 않다

라벨이 눈에 잘 띄니까 라벨을 보고 판단하게 된다
표시와 원본이 달라 보이면 그때마다 헷갈린다

아직 못 푼 것도 있다
원본이 있는 서버가 멈추면 볼 수 있는 건 표시뿐이다
그때 라벨만 보고 머지하는 사람을 어떻게 막을지는 아직 모른다
