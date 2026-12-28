---
title: "Redis INCR 다음에 서버가 죽으면 생기는 일"
description: "TTL이 안 붙은 카운터는 영영 남는다. 하루 채팅 한도를 SET NX로 고친 과정"
date: "2026-11-04"
tags: ["Redis", "아키텍처"]
qa_done: true
rewritten: true
---

하루에 몇 번까지만 쓰게 하려면 보통 Redis 카운터를 쓴다
JARVIS도 FREE 플랜 채팅에 하루 20회 한도를 걸었고, 서버는 Redis 카운터로 관리하고 웹은 429 응답을 감지해서 배너를 띄우고 입력창을 막는다

가장 단순하게 짜면 이렇게 나온다
그런데 이 코드는 가끔 유저를 영영 막아버린다

```ts
// ❌ 원자성 없음
await redis.incr(key);        // 카운터 증가
await redis.expire(key, ttl); // TTL 설정
```

## INCR + EXPIRE가 위험한 이유

두 명령은 서로 다른 요청이라 사이에 틈이 있다
`incr`는 성공했는데 `expire` 전에 프로세스가 종료되면 키는 TTL 없이 그대로 남는다

TTL이 없으면 자정이 지나도 카운터가 초기화되지 않는다
그 유저는 한도를 넘긴 채로 영구 차단된다

평소엔 멀쩡하다가 배포나 재시작 타이밍에만 걸려서 눈에 잘 안 띈다

## SET NX EX를 먼저 하고 INCR을 한다

```ts
// ✅ SET NX: 키 없을 때만 TTL과 함께 0으로 초기화 (원자적)
await redis.set(key, 0, 'EX', ttlSeconds, 'NX');
// INCR: TTL 유지한 채로 숫자만 증가
const count = await redis.incr(key);

if (count > DAILY_FREE_LIMIT) {
  throw new DomainException(DOMAIN_ERRORS.CHAT_RATE_LIMIT_EXCEEDED);
}
```

순서를 바꾸면 안 된다

- `SET NX EX`가 먼저 실행된다, 키가 없을 때만 값 0과 TTL을 한 번에 세팅하고 이미 있으면 아무것도 안 한다
- `INCR`는 키가 있든 없든 +1만 하고 기존 TTL은 건드리지 않는다

두 명령 사이에 프로세스가 죽어도 괜찮다
TTL은 키가 만들어지는 순간 같은 명령 안에서 이미 붙어 있다

### 그래도 남는 틈

자정 직전에는 아직 문제가 생길 수 있다
`SET NX`를 할 때는 키가 있어서 그냥 지나갔는데 `INCR` 직전에 키가 만료되면, `INCR`이 TTL 없는 키를 새로 만든다

두 명령을 Lua 스크립트 하나로 묶으면 이 틈까지 없어진다

```ts
const script = `
  redis.call('SET', KEYS[1], 0, 'EX', ARGV[1], 'NX')
  return redis.call('INCR', KEYS[1])
`;
const count = await redis.eval(script, 1, key, ttlSeconds);
```

JARVIS에는 아직 `SET NX`와 `INCR`을 따로 부르는 코드가 들어 있다

## 자정까지 남은 초로 TTL 계산

카운터는 "하루"가 지나면 초기화돼야 하니 TTL은 유저 현지 자정까지 남은 초로 잡는다

```ts
function secondsUntilLocalMidnight(timezoneOffsetMinutes: number): number {
  const now = new Date();
  const localMidnight = new Date(now);
  localMidnight.setMinutes(localMidnight.getMinutes() + timezoneOffsetMinutes);
  localMidnight.setHours(24, 0, 0, 0);
  localMidnight.setMinutes(localMidnight.getMinutes() - timezoneOffsetMinutes);
  return Math.ceil((localMidnight.getTime() - now.getTime()) / 1000);
}
```

UTC 자정이 아니라 유저 시간대 기준이라 한국 유저는 한국 자정에 카운터가 리셋된다
`setHours`는 서버 시간대를 따르니 서버가 UTC로 돌아갈 때만 맞는 계산이다. 서버 시간대와 상관없게 하려면 `setUTCHours`를 쓴다

## Redis가 죽으면 어떻게 할까

횟수 제한은 서비스를 지키려고 넣은 것이다
Redis가 죽었다고 채팅까지 막히면 손해가 더 커서, 실패하면 경고만 남기고 통과시킨다

```ts
const count = await this.chatRateLimitService
  .checkAndIncrement(userId, timezoneOffset)
  .catch(() => {
    this.warnService.guard(/* CHAT_RATE_LIMIT_CACHE_FAILED */);
    return 0; // 장애 시 통과
  });
```

대신 장애가 난 동안은 20회를 넘겨 쓸 수 있다

## TDD로 먼저 잡은 케이스

이 원자성 문제는 구현 후 리뷰가 아니라 테스트 단계에서 먼저 잡았다

1. Test List에 "TTL 없이 키가 영구 잔존하는 경계 조건"을 추가
2. `incr + expire` 방식으로 테스트를 작성해서 Red 확인
3. 구현을 SET NX + INCR로 변경
4. Green

코드리뷰에서도 안 나온 부분이라, 테스트 목록에 먼저 적어두지 않았으면 놓쳤을 것 같다

## 다음에 카운터를 만들 때

값을 바꾸는 명령과 TTL을 거는 명령이 나뉘어 있으면 그 사이에 틈이 생긴다
키를 만들면서 TTL까지 한 번에 붙이고, 명령이 둘 이상이면 Lua로 묶는 게 안전하다
