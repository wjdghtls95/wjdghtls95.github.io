---
title: "DB에는 저장됐는데 큐에는 안 들어갔다면"
description: "try-catch로는 못 막는 문제를 Outbox 패턴이 푸는 방법. JARVIS에는 왜 안 넣었는지도 적었다"
date: "2026-11-08"
tags: ["아키텍처", "PostgreSQL", "BullMQ"]
qa_done: true
rewritten: true
---

DB에 저장하고 나서 큐에 작업을 넣는 코드는 어디에나 있다

```ts
// ❌ 두 시스템에 따로 쓴다
const alert = await this.alertRepository.create(dto) // PostgreSQL
await this.queue.add('send-alert', { alertId: alert.id }) // Redis(BullMQ)
```

`queue.add()`가 실패하면 DB에는 PENDING 상태의 행이 남는다
그 행을 처리할 잡은 영원히 만들어지지 않는다
알림은 영구 미발송이고 아무도 모른다

JARVIS의 `createAlertSlot()`을 보다가 이 문제를 발견했다

## 왜 try-catch로는 안 되나

PostgreSQL과 Redis는 각자 독립적인 트랜잭션 매니저를 가진다
하나의 트랜잭션으로 둘을 묶어서 원자적으로 커밋할 방법이 없다 (분산 트랜잭션이 어려운 이유)

그럼 `queue.add()` 실패 시 DB 행을 지우는 보상 트랜잭션을 두면 어떨까
보상 로직 자체도 실패할 수 있다
그러면 똑같은 문제로 돌아온다

## 큐에 바로 넣지 말고 DB에 적어둔다

Outbox 패턴은 큐에 넣을 일을 "나중에 할 일"로 DB에 같이 적어둔다

```ts
// ✅ 원본 데이터와 outbox 행을 같은 트랜잭션으로 저장
await prisma.$transaction(async (tx) => {
  const alert = await tx.alert.create({ data: dto })
  await tx.outbox.create({
    data: { type: 'send-alert', payload: { alertId: alert.id } },
  })
})
```

둘 다 PostgreSQL 안에서 일어나니까 DB 트랜잭션의 원자성을 그대로 쓴다
알림 행이 있으면 outbox 행도 있고, 롤백되면 둘 다 없다

실제 전달은 별도의 polling worker가 맡는다

1. outbox 테이블을 읽는다
2. BullMQ나 FCM 같은 외부 시스템에 전달한다
3. 성공하면 outbox 행을 삭제한다
4. 실패하면 행이 남아 있으니 다음 주기에 재시도한다

메일의 보낼편지함과 같아서 이름도 Outbox다
편지함에 쌓아두면 보내는 건 다른 프로세스가 한다

## 대신 생기는 일

### at-least-once라서 중복이 생긴다

worker가 외부 시스템에 전달은 성공했는데 outbox 행을 지우기 전에 죽으면 다음 주기에 같은 메시지를 또 보낸다
그래서 수신 측이 멱등해야 한다
같은 `alertId`로 FCM을 두 번 보내도 사용자에게 알림이 두 번 가지 않게 만들어야 한다

### 순서는 직접 챙겨야 한다

outbox 행에 `created_at`이나 `sequence` 컬럼을 두고 그 순서대로 처리하면 순서를 보장할 수 있다

### 운영해야 할 게 하나 늘어난다

polling worker라는 새 프로세스가 생긴다
주기가 짧으면 DB 부하가 늘고 길면 전달이 늦어진다
몇 초로 잡아야 좋은지는 아직 모르겠다

## JARVIS는 Outbox를 쓰지 않았다

지금은 outbox 테이블을 만들지 않고 `@Transactional()`과 예외 전파를 선택했다

- `queue.add()`가 예외를 던지면 `@Transactional()` 데코레이터가 Prisma 트랜잭션을 롤백한다
- 추가 인프라 없이 `queue.add()`가 실패하는 경우는 막을 수 있다

polling worker를 운영하는 비용이 MVP 단계에서 요구되는 정합성 수준보다 크다고 판단했다

### 남은 구멍

`queue.add()`는 커밋 전에 실행된다
그래서 워커가 커밋보다 먼저 잡을 꺼내면 아직 없는 행을 찾게 되고, 큐에 넣은 뒤 커밋이 실패하면 행 없는 잡이 남는다

JARVIS는 그 뒤에 큐에 넣는 일을 모아 뒀다가 커밋한 다음 실행하도록 바꿨다
대신 커밋 직후에 큐 등록이 실패하면 경고만 남고 잡은 빠진다. 어느 쪽이든 틈이 남고, 둘 다 없애려면 Outbox가 필요하다

`cacheService.del/set` 같은 Redis write는 Prisma의 CLS 컨텍스트에 참여하지 않아서 같은 패턴이 안 통한다
DB는 롤백됐는데 캐시는 이미 바뀐 상태가 될 수 있다

Outbox를 넣을 시점은 이 케이스가 실제로 문제를 일으킬 때다

## Outbox가 더 나은 상황

- 큐 말고도 외부 API나 여러 시스템으로 이벤트를 내보내야 할 때
- 메시지 유실이 곧 금전적 손실이나 데이터 불일치로 이어질 때
- 예외 전파만으로 커버되지 않는 write가 계속 늘어날 때

반대로 대상이 BullMQ 하나뿐이고 실패 시 요청 전체를 롤백해도 괜찮다면 `@Transactional()`과 예외 전파가 훨씬 가볍다

## 참고

- Chris Richardson, *Microservices Patterns* (2018) 의 Transactional Outbox 챕터
- Hohpe & Woolf, *Enterprise Integration Patterns* (2003) 의 Message Store, Guaranteed Delivery
