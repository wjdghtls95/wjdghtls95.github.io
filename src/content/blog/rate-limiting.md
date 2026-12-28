---
title: "Redis INCR 다음에 서버가 죽으면 생기는 일"
description: "TTL이 안 붙은 카운터는 영영 남는다. 하루 채팅 한도를 만들면서 처음에 잘못 짠 코드를 SET NX로 고쳤다"
date: "2026-11-04"
tags: ["Redis", "아키텍처"]
qa_done: true
rewritten: true
---

하루에 몇 번까지만 쓰게 하려면 보통 Redis 카운터를 쓴다
JARVIS도 무료 사용자는 하루에 20번까지만 채팅할 수 있다. 횟수는 서버가 Redis로 세고, 한도를 넘으면 웹에서 안내를 띄우고 입력창을 막는다

처음 올린 코드는 이랬다
근데 이 코드는 가끔 사용자를 영영 막아 버린다

```ts
// ❌ 두 명령 사이에 서버가 죽으면 TTL이 안 붙는다
const count = await this.redis.incr(key);

if (count === 1) {
  await this.redis.expire(key, ttlSeconds);
}
```

## INCR과 EXPIRE 사이에 틈이 있다

Redis에는 명령이 두 번 따로 간다
`incr`는 성공했는데 `expire` 전에 프로세스가 종료되면 키는 TTL 없이 그대로 남는다

TTL이 없으면 자정이 지나도 카운터가 초기화되지 않는다
한도를 다 쓴 사용자는 다음 날에도 계속 막혀 있다

평소에는 멀쩡하다가 배포하거나 재시작할 때만 걸려서 눈에 잘 안 띈다

## 키를 만들 때 TTL도 같이 건다

```ts
// ✅ 키가 없을 때만 0을 넣고 TTL도 같이 건다
await this.redis.set(key, '0', 'EX', ttlSeconds, 'NX');
// 숫자만 올린다. TTL은 그대로다
return this.redis.incr(key);

```

순서를 바꾸면 안 된다

- `SET NX EX`를 먼저 한다. 키가 없을 때만 0과 TTL을 한 번에 넣고, 이미 있으면 아무것도 안 한다
- `INCR`은 1만 더하고 TTL은 건드리지 않는다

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

## 자정까지 몇 초 남았는지 센다

한도는 하루가 지나면 풀려야 한다. 그래서 TTL은 사용자가 있는 곳의 자정까지 남은 초로 잡는다

```ts
export function secondsUntilLocalMidnight(timezone: string): number {
  const { end } = localDayBounds(timezone); // 그 시간대에서 오늘이 끝나는 시각
  return Math.max(Math.ceil((end.getTime() + 1 - Date.now()) / 1000), 1);
}
```

한국에 있는 사용자는 한국 시간 자정에 풀린다. 서버가 어느 시간대로 돌아가는지는 상관없다

마지막에 `Math.max(..., 1)`을 넣어서 0초가 나오지 않게 했다. Redis는 TTL로 0을 받으면 에러를 낸다

## Redis가 죽으면 그냥 통과시킨다

횟수 제한은 서비스를 지키려고 넣은 것이다. Redis가 죽었다고 채팅까지 막히면 손해가 더 크다

그래서 세다가 실패하면 경고만 남기고 채팅은 보내 준다

```ts
// guard()는 실패하면 경고를 남기고 undefined를 돌려준다
const count = await this.warnService.guard(
  this.cacheService.increment(key, ttlSeconds),
  SERVICE_WARN_ERRORS.CHAT_RATE_LIMIT_CACHE_FAILED,
);

if (count !== undefined && count > DAILY_FREE_CHAT_LIMIT) {
  throw new DomainException(DOMAIN_ERRORS.MESSAGE_DAILY_LIMIT_EXCEEDED);
}
```

대신 Redis가 죽어 있는 동안에는 20번을 넘겨 쓸 수 있다

## 테스트는 통과했었다

처음 코드를 올릴 때 테스트도 같이 넣었다. 20번까지는 되고 21번째에 막히는지 봤고, 다 통과했다

두 명령 사이에 서버가 죽는 경우는 테스트에 없었다. 같은 날 코드는 고쳤는데 이 경우를 확인하는 테스트는 아직 없다

## 다음에 카운터를 만들 때

값을 바꾸는 명령과 TTL을 거는 명령이 나뉘어 있으면 그 사이에 틈이 생긴다
키를 만들면서 TTL까지 한 번에 붙이고, 명령이 둘 이상이면 Lua로 묶는 게 안전하다
