---
title: "Redis를 캐시와 큐로 같이 쓸 때 조심할 것"
description: "TTL, TLS, 키 충돌. JARVIS에서 캐시와 BullMQ를 Redis에 올리면서 챙긴 것들"
date: "2026-10-27"
tags: ["Redis", "BullMQ"]
qa_done: true
rewritten: true
---

Redis는 데이터를 RAM에 두는 Key-Value 저장소다

디스크를 거치는 DB보다 응답이 훨씬 빠르고, 키마다 TTL(자동 만료 시간)을 걸 수 있어서 캐시로 많이 쓴다

List, Hash, Set, Sorted Set 같은 자료구조도 있어서 큐를 저장하는 데도 쓴다

## 왜 캐시로 쓰는가

만드는 데 오래 걸리는 결과를 잠깐 들고 있다가, 같은 요청이 오면 그대로 돌려주는 게 캐시다

JARVIS 서버에서는 브리핑 생성이 그런 작업이다

AI API 호출과 DB 쿼리가 같이 들어가는데, 같은 유저가 같은 날 다시 요청했다고 또 만들 이유가 없다

```typescript
const cacheKey = `briefing:${userId}:${dateKey}`;
const cached = await this.cacheService.get(cacheKey);

if (cached) {
  return JSON.parse(cached);  // 캐시 히트: 생성 없이 바로 반환
}

const briefing = await this.generateBriefing(userId);
await this.cacheService.set(cacheKey, JSON.stringify(briefing), 60 * 60 * 24);  // 24시간 TTL
```

캐시에서 찾으면 히트, 없으면 미스다

미스일 때만 실제로 만들고 결과를 저장한다

TTL을 24시간으로 잡아두면 다음 날엔 알아서 만료돼서 따로 지울 필요가 없다

## CacheService로 감싸기

JARVIS 서버는 ioredis 클라이언트를 CacheService 하나로 감싸서 get, set, del만 쓸 수 있게 했다

```typescript
@Injectable()
export class CacheService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(key, value, 'EX', ttlSeconds);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }
}
```

`'EX'`는 초 단위 TTL이고 `'PX'`는 밀리초다

단위를 헷갈리면 캐시가 1000배 오래 남거나 순식간에 사라진다

Redis는 값을 string으로만 저장해서 객체는 이렇게 다룬다

```typescript
// ✅ 저장할 땐 stringify, 읽을 땐 null 체크 후 parse
await redis.set('user:1', JSON.stringify({ name: '홍길동' }), 'EX', 3600);
const value = await redis.get('user:1');
const user = value ? JSON.parse(value) : null;

// ❌ 객체를 그대로 넣거나, null인데 바로 parse
await redis.set('user:1', { name: '홍길동' });   // "[object Object]"가 저장됨
JSON.parse(await redis.get('user:2'));            // 없는 키면 null을 parse하게 됨
```

## BullMQ가 Redis를 쓰는 방식

BullMQ는 잡 상태를 Redis 자료구조로 관리한다

대기 중인 잡은 List, 지연 잡은 Sorted Set(스코어가 실행 시각), 잡 상태 정보는 Hash에 들어간다

```typescript
// 로컬 Redis
BullModule.forRoot({
  connection: { host: 'localhost', port: 6379 },
})

// Upstash Redis (TLS 필수)
BullModule.forRoot({
  connection: {
    host: REDIS_HOST,
    port: REDIS_PORT,
    password: REDIS_PASSWORD,
    tls: {},
  },
})
```

캐시와 큐가 같은 Redis를 쓰면 키가 겹치지 않는지 봐야 한다

BullMQ는 `bull:*` 패턴의 키를 쓰니까 앱 캐시 키에는 `briefing:` 같은 prefix를 붙여서 구분한다

메모리가 찼을 때의 설정도 부딪힌다. 캐시는 오래된 키를 지워도 되지만 큐는 잡이 지워지면 안 된다

BullMQ 문서는 `maxmemory-policy`를 `noeviction`으로 두라고 한다. 이러면 캐시도 자동으로 안 지워지니 캐시 키에 TTL을 꼭 걸고, 캐시가 커지면 Redis를 따로 두는 게 낫다

그리고 BullMQ는 자기 ioredis 연결을 따로 쓰기 때문에 NestJS 쪽 Redis 클라이언트와 설정을 각각 관리해야 한다

## Upstash Redis와 TLS

Upstash 같은 관리형 Redis는 URL 스킴부터 다르다

```
REDIS_URL=rediss://default:password@my-redis.upstash.io:6379
```

`redis://`는 평문이고 `rediss://`는 TLS다. 's' 하나 차이지만 연결 방식이 다르다

URL을 host, port로 쪼개서 옵션 객체로 넘기면 `rediss://`라는 정보가 사라진다. 그래서 `tls` 옵션을 안 넣으면 TLS 없이 붙으려다 연결이 실패한다

빈 객체 `{}`라도 넣어야 TLS가 켜진다

```typescript
function parseRedis(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parseInt(parsed.port),
    password: decodeURIComponent(parsed.password),
    tls: url.startsWith('rediss://') ? {} : undefined,  // 스킴으로 TLS 여부 자동 감지
  };
}
```

URL을 직접 파싱해서 스킴으로 TLS를 정하면 로컬은 평문, 배포 환경은 TLS로 같은 코드가 돌아간다

## 쓸 때 확인할 것

- 저장 전 `JSON.stringify`, 읽은 뒤 `null` 체크 후 `JSON.parse`
- TTL 단위는 `'EX'`가 초, `'PX'`가 밀리초
- `rediss://`면 `tls: {}` 필수
- 캐시 키와 BullMQ 키는 prefix로 분리
- 큐가 같이 있으면 `maxmemory-policy`는 `noeviction`
- TTL만 믿지 말고, 원본이 바뀌었을 때 캐시를 어떻게 지울지도 정해두기

RAM에 두는 데이터는 설정에 따라 날아갈 수 있다

없어지면 안 되는 원본은 PostgreSQL 같은 DB에 두고, Redis는 캐시와 큐로만 쓰는 게 안전하다
