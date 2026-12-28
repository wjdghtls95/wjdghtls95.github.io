---
title: "같은 캐시인데 BullMQ에서는 에러를 삼키면 안 된다"
description: "HTTP 요청은 캐시가 죽어도 응답하면 된다. BullMQ 잡에서 똑같이 하면 재시도가 안 돈다"
date: "2026-09-16"
tags: ["NestJS", "BullMQ", "Redis"]
qa_done: true
rewritten: true
---

캐시(Redis)는 없어도 서비스가 돌아가야 한다

근데 BullMQ 잡 안에서 캐시 저장이 조용히 실패하면 얘기가 달라진다

실패를 삼키면 재시도 자체가 불가능해진다

같은 `CacheService`를 HTTP 요청과 BullMQ Processor 양쪽에서 쓰는데, 에러가 났을 때 해야 할 일은 정반대였다

## 어떻게 동작하나

서비스는 에러를 그대로 던지고, 어떻게 할지는 부른 쪽이 정한다

```typescript
// ✅ CacheService — 에러를 그대로 throw
async get(key: string): Promise<string | null> {
  return this.redis.get(key) // ReplyError 시 throw
}

// ❌ 서비스 내부에서 삼키면 BullMQ 호출부가 재시도 못 함
async get(key: string): Promise<string | null> {
  return this.redis.get(key).catch(() => null)
}
```

CacheService가 에러를 삼켜버리면 BullMQ Processor는 항상 성공으로 간주하고 넘어간다

재시도할 기회 자체가 사라진다

### HTTP에서는 캐시 없이 계속 간다 (Graceful Degradation)

Redis가 죽어도 사용자 응답은 끊기면 안 된다

```typescript
// 캐시 미스(null)와 Redis 장애(.catch → null)를 동일하게 처리
const cached = await this.cacheService.get(key).catch(() => null)
if (cached) return JSON.parse(cached)

// 캐시 없으면 원본 소스에서 데이터를 가져와 계속 진행
const data = await this.repository.findOne(id)
```

`cached === null`만 보면 캐시 미스인지 Redis 장애인지 코드상으로 구분이 안 된다

`.catch(() => null)`을 붙이면 장애가 나도 캐시 미스로 치고 넘어간다

캐시가 없어도 되는 곳에서만 써야 한다

### BullMQ에서는 바로 실패시킨다 (Fail-fast)

Processor에서는 일부러 `.catch()`를 안 붙인다

```typescript
// Processor에서는 .catch() 없음, 의도적
await this.cacheService.set(key, JSON.stringify(data), TTL)
// 실패 시 job fail, BullMQ가 attempts 횟수만큼 재시도

await this.someService.doWork() // 캐시 확인 후 실행
```

캐시 저장을 로직 앞에 두는 이유는 재시도할 때 캐시가 이미 끝나 있으면 이후 작업을 빠르게 통과시키기 위해서다

`.catch()`를 달면 캐시가 실패해도 이후 로직이 그냥 실행돼버린다

### Redis 연결 에러는 on('error')로 받는다

Node.js의 EventEmitter는 `error` 이벤트를 받는 곳이 없으면 예외를 던진다

ioredis는 이 경우를 따로 처리해서 프로세스를 죽이지 않고 `Unhandled error event`를 콘솔에 찍기만 한다 (5.11 기준)

그러면 연결이 끊겨도 콘솔을 보지 않는 한 모른다. 그래서 직접 받아서 로그와 Sentry로 보낸다

```typescript
client.on('error', (err: Error) => {
  logger.error('Redis 연결 에러', err.message)
  try {
    Sentry.captureException(err) // HTTP 컨텍스트 밖이라 Filter가 안 닿음, 직접 전송
  } catch {
    // Sentry 실패가 또 다른 uncaughtException을 유발하지 않도록
  }
})

retryStrategy: (times) => Math.min(times * 100, 3000)
```

`retryStrategy`는 안 적어도 기본값으로 재연결한다. 여기서는 간격을 100ms씩 늘려 최대 3초로 바꿨다

세 경우를 모으면 이렇다

| 레이어 | 패턴 | 이유 |
|-------|------|------|
| Redis 클라이언트 초기화 | EventEmitter Error Guard | 연결 레벨 에러, AllExceptionFilter 밖 |
| HTTP Service | Graceful Degradation | UX 우선, 캐시 없어도 응답해야 함 |
| BullMQ Processor | Caller-decides + Fail-fast | 재시도 보장 |

![다이어그램](/diagrams/http-vs-bullmq-1.svg)

## JARVIS에서 실제로 어떻게 썼나

JARVIS 에러 파이프라인에도 이 구분을 그대로 적용했다

캐시를 쓰는 HTTP 엔드포인트는 Graceful Degradation으로 캐시 없이도 응답이 나가게 하고, 캐시를 쓰는 BullMQ Processor는 Fail-fast로 캐시 저장 실패를 job fail로 넘겨 재시도가 돌게 했다

Redis 클라이언트는 `on('error')` 핸들러 안에서 Sentry로 바로 보낸다

BullMQ Processor는 HTTP 어댑터를 거치지 않아서 `AllExceptionFilter`가 여기까진 안 닿기 때문이다

## 조심할 것

- `on('error')` 안의 Sentry 호출은 반드시 try-catch로 감싸야 한다, 안 그러면 핸들러 안에서 또 다른 uncaughtException이 날 수 있다
- `AllExceptionFilter`는 BullMQ에서 동작 안 한다, HTTP 어댑터가 없어서 Processor 에러는 Filter를 거치지 않는다
- `.catch()` 위치가 잘못되면 실패가 조용히 삼켜진다, 서비스 내부에 두면 BullMQ가 재시도 기회를 통째로 잃는다
- 재시도는 잡에 `attempts`를 정해 둬야 돈다, 안 적으면 한 번 실패하고 끝난다
- 연결을 계속 열어 두는 클라이언트는 명령 에러와 별개로 연결 에러가 따로 온다, `on('error')`도 붙여 둔다
