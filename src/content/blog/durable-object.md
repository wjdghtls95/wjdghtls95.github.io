---
title: "승인 버튼을 둘이 동시에 누르면? Durable Object로 막기"
description: "요청을 객체 하나로 모으면 두 번 승인되는 걸 막을 수 있다. 나중에 보낼 리마인더는 알람으로 처리한다"
date: "2026-12-23"
tags: ["인프라", "아키텍처"]
qa_done: true
rewritten: true
---

승인 버튼을 두 사람이 동시에 누르면 어느 쪽을 먼저 처리할지 정해야 한다
아무도 누르지 않으면 나중에 한 번 깨워서 리마인더도 보내야 한다

Cloudflare Durable Object를 쓰면 둘 다 객체 하나로 처리할 수 있다

## Durable Object는 무엇인가

이름 하나에 딱 하나만 있는 서버리스 객체다
일반적인 서버리스 함수는 요청마다 어느 인스턴스가 받을지 알 수 없지만, Durable Object는 같은 이름으로 보낸 요청이 같은 객체로 모인다

- 객체마다 저장소가 따로 있다
- 무료 플랜에서는 SQLite에 저장한다
- 코드는 한 번에 하나씩 실행된다

메모리에 둔 값은 객체가 내려가면 사라진다
남아야 하는 상태는 반드시 저장소에 써야 한다

## 승인을 기록하기에 좋은 이유

승인 처리는 "아직 대기 중인지 확인하고, 승인으로 바꾼다"는 두 단계다
여러 서버가 이걸 동시에 하면 둘 다 대기 중이라고 읽고 둘 다 승인해버릴 수 있다

요청이 객체 하나로 모이면 확인과 변경을 한 자리에서 끝낼 수 있다
다만 모든 요청이 통째로 줄을 서는 건 아니다

저장소 작업 중에는 다른 요청이 끼어들지 못하게 막아주지만, `fetch()` 같은 외부 호출을 `await`하는 동안에는 다른 요청이 실행될 수 있다

```ts
// 개념을 보여주는 예시 코드

// ❌ 확인과 변경 사이에 외부 호출이 있음
async approve(id: string, userId: string) {
  if (this.getStatus(id) !== 'pending') return
  await this.notify(id) // 이 사이에 다른 승인이 끼어들 수 있음
  this.markApproved(id, userId)
}

// ✅ 상태를 먼저 확정하고 외부 호출은 뒤로
async approve(id: string, userId: string) {
  if (this.getStatus(id) !== 'pending') return
  this.markApproved(id, userId)
  await this.notify(id)
}
```

여기서 `getStatus`와 `markApproved`는 SQLite를 동기로 읽고 쓰는 메서드라고 가정했다
순서를 바꾸면 중복 승인은 막히지만, 알림 전송이 실패했을 때 다시 보내는 처리는 따로 필요하다

## 초기화는 어떻게 하나

테이블을 만들기 전에 요청이 들어오면 안 된다
`blockConcurrencyWhile`로 감싸면 초기화가 끝날 때까지 다른 요청이 기다린다

```ts
import { DurableObject } from 'cloudflare:workers'

export class ApprovalLedger extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      this.createTables()
    })
  }
}
```

모든 요청을 이걸로 감싸면 안전해 보이지만 처리량이 크게 떨어진다
공식 문서도 초기화와 마이그레이션 용도로만 쓰라고 권한다

## 정해 둔 시각에 깨우기

알람은 정해둔 시각에 객체가 스스로 깨어나게 하는 기능이다
`setAlarm()`으로 시각을 정하면 그때 `alarm()`이 호출된다

알아둘 제약은 이렇다

- 객체 하나에 알람도 하나다
- 반복은 안 된다. 다음 알람은 직접 예약한다
- 실패하면 점점 뜸하게 다시 시도한다
- 적어도 한 번은 실행된다. 드물게 두 번 실행될 수 있다

알람이 하나뿐이라서 리마인더가 여러 개면 예약할 때 조심해야 한다
이미 잡힌 알람보다 늦은 시각으로 덮어쓰면 먼저 울려야 할 리마인더가 밀린다

```ts
// ❌ 기존 알람을 확인하지 않고 덮어쓰기
await this.ctx.storage.setAlarm(remindAt)

// ✅ 더 이른 알람을 유지
const current = await this.ctx.storage.getAlarm()
if (current === null || remindAt < current) {
  await this.ctx.storage.setAlarm(remindAt)
}
```

리마인더 시각 목록은 저장소에 따로 두고, 알람이 울릴 때마다 처리할 것을 처리한 뒤 다음으로 이른 시각을 다시 예약하면 된다

두 번 실행될 수 있으니 이미 보낸 리마인더인지 저장소에서 확인하는 단계도 필요하다

## 승인 서버에 넣은 것

팀 협업을 자동화하면서 승인 서버를 만들었다. 객체 하나에 승인 요청, 승인한 사람, 커밋 SHA, 상태, 사용량을 저장한다
초기화는 `blockConcurrencyWhile`로 하고, 리마인더는 30분, 2시간, 하루 간격의 알람으로 처리했다

알람은 한 번 고쳤다

- 아무리 짧아도 5분 1초 뒤에 울린다
- 더 이른 알람이 있으면 그대로 둔다
- 울릴 일이 없으면 지운다
- 4번 실패하면 그만둔다

횟수를 안 정하면 실패한 리마인더를 끝없이 다시 보내려고 한다

## 테스트에서 걸린 부분

Node 테스트로는 알람을 돌릴 수 없었다
그래서 로컬 Cloudflare 환경에서 시간을 줄여 직접 울려봤다
이때 호환 날짜 문제로 로컬 실행 옵션이 따로 필요했다

아직 남은 건 실제 Cloudflare에서의 확인이다
로컬 테스트 환경의 시계와 실환경은 다를 수 있어서, 로컬에서 울렸다는 것만으로 끝났다고 보지는 않는다

## 참고 자료

- [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects)
- [Durable Objects Alarms](https://blog.cloudflare.com/durable-objects-alarms/)
