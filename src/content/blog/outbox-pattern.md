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
알림은 영영 안 가고 아무도 모른다

JARVIS의 `createAlertSlot()`을 보다가 이 문제를 발견했다

## 왜 try-catch로는 안 되나

PostgreSQL과 Redis는 서로 다른 시스템이다
둘을 트랜잭션 하나로 묶을 방법이 없다

그럼 `queue.add()`가 실패했을 때 DB 행을 지우면 되지 않을까
지우는 것도 실패할 수 있다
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

둘 다 PostgreSQL에 쓰는 거라 트랜잭션 하나로 묶인다
알림 행이 있으면 outbox 행도 있고, 롤백되면 둘 다 없다

실제로 보내는 일은 따로 도는 프로세스(polling worker)가 한다

1. outbox 테이블을 읽는다
2. BullMQ나 FCM 같은 외부 시스템에 전달한다
3. 성공하면 outbox 행을 삭제한다
4. 실패하면 행이 남아 있으니 다음 주기에 재시도한다

메일의 보낼편지함과 같아서 이름도 Outbox다
편지함에 쌓아두면 보내는 건 다른 프로세스가 한다

## 대신 생기는 일

### 같은 게 두 번 갈 수 있다

worker가 외부 시스템에 전달은 성공했는데 outbox 행을 지우기 전에 죽으면 다음 주기에 같은 메시지를 또 보낸다
그래서 받는 쪽이 두 번 받아도 괜찮아야 한다
같은 `alertId`로 FCM을 두 번 보내도 사용자에게 알림이 두 번 가지 않게 만들어야 한다

### 순서는 직접 챙겨야 한다

outbox 행에 `created_at`이나 `sequence` 컬럼을 두고 그 순서대로 처리하면 순서를 보장할 수 있다

### 운영해야 할 게 하나 늘어난다

polling worker라는 새 프로세스가 생긴다
주기가 짧으면 DB 부하가 늘고 길면 전달이 늦어진다
몇 초로 잡아야 좋은지는 아직 모르겠다

## JARVIS는 Outbox를 안 넣었다

outbox 테이블을 따로 만들고 프로세스를 하나 더 돌리는 건 지금 규모에 과하다고 봤다. 대신 두 번 고쳤다

처음에는 `@Transactional()` 안에서 `queue.add()`를 불렀다. 큐에 넣다가 실패하면 예외가 나고 DB도 같이 되돌아간다

근데 `queue.add()`는 커밋보다 먼저 실행된다. 워커가 너무 빨리 잡을 꺼내면 DB에 아직 행이 없고, 커밋이 실패하면 행 없는 잡만 남는다

그래서 큐에 넣을 일을 모아 뒀다가 커밋한 다음에 넣도록 바꿨다. 이번에는 커밋 직후에 큐 등록이 실패하면 잡이 빠진다. 지금은 경고 로그만 남긴다

알림은 큐를 아예 뺐다. DB에 저장된 알림을 주기적으로 읽어서 보낼 때가 된 것을 보낸다. 큐에 넣는 단계가 없으니 처음에 말한 문제도 없다. outbox 테이블만 없을 뿐 생각은 비슷하다

### 캐시는 같이 되돌아가지 않는다

`cacheService`로 Redis에 쓴 값은 DB 트랜잭션과 상관이 없다. DB는 되돌아갔는데 캐시는 이미 바뀌어 있을 수 있다

## 이럴 때는 Outbox를 쓰는 게 낫다

- 큐 말고 외부 API나 다른 시스템에도 알려야 할 때
- 하나라도 빠지면 돈이 안 맞거나 데이터가 틀어질 때

잡이 가끔 빠져도 다시 만들 수 있다면 커밋한 뒤에 큐에 넣는 것만으로도 충분하다

## 참고

- Chris Richardson, *Microservices Patterns* (2018) 의 Transactional Outbox 챕터
- Hohpe & Woolf, *Enterprise Integration Patterns* (2003) 의 Message Store, Guaranteed Delivery
