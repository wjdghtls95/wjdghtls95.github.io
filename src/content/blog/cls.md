---
title: "tx를 계속 넘기기 싫어서 쓴 CLS"
description: "파라미터로 넘기던 트랜잭션을 @Transactional()로 바꿨다. 인터셉터를 안 쓴 이유와 BullMQ에서 조심할 부분"
date: "2026-11-07"
tags: ["NestJS", "Prisma", "아키텍처"]
qa_done: true
rewritten: true
---

여러 Repository를 한 트랜잭션으로 묶으려면 같은 tx 클라이언트를 모두가 공유해야 한다

가장 쉬운 방법은 `tx`를 파라미터로 계속 넘기는 것이다

```ts
// ❌ 모든 함수가 tx를 받아야 한다
async createConversation(dto: CreateDto, tx: Prisma.TransactionClient) {
  const conv = await this.convRepo.create(dto, tx)
  await this.messageRepo.create(conv.id, tx)
  await this.memoryRepo.create(conv.id, tx)
}
```

대화, 메시지, 기억을 한 번에 만드는 정도만 돼도 `tx`가 Service부터 Repository까지 다 들어간다

기능이 늘수록 함수마다 `tx`가 붙는다

## CLS에 넣어 두고 꺼내 쓴다

`@nestjs-cls/transactional`은 이 문제를 CLS(Continuation Local Storage)로 푼다

CLS를 쓰면 async 함수가 다른 async 함수를 불러도 같은 저장소를 이어받는다 (Node.js의 `AsyncLocalStorage` 기반)

`@Transactional()`이 `tx`를 CLS에 넣어 두면, 그 안에서 불린 함수는 어디서든 `txHost.tx`로 꺼낼 수 있다

```ts
// ✅ tx를 안 넘긴다
@Transactional()
async createConversation(dto: CreateDto) {
  const conv = await this.convRepo.create(dto)
  await this.messageRepo.create(conv.id)
  await this.memoryRepo.create(conv.id)
}
```

Repository 쪽은 getter 하나만 알면 된다

```ts
export abstract class BaseRepository {
  constructor(protected readonly txHost: PrismaTransactionHost) {}

  protected get db() {
    return this.txHost.tx
    // @Transactional() 안이면 Prisma tx client
    // 밖이면 일반 PrismaClient
  }
}
```

Repository는 자기가 트랜잭션 안에 있는지 몰라도 된다

메서드가 잘 끝나면 커밋하고, 예외가 나면 되돌린다

직접 `AsyncLocalStorage`를 구현할 수도 있지만 Prisma 버전 대응을 직접 해야 해서, 공식 어댑터(`@nestjs-cls/transactional-adapter-prisma`)를 쓰는 쪽이 낫다고 판단했다

## 데코레이터는 이렇게 생겼다

`@Transactional()`은 메서드를 `withTransaction()`으로 감싸는 데코레이터다

```ts
let _txHost: PrismaTransactionHost | null = null

export function initTransactionHost(txHost: PrismaTransactionHost): void {
  _txHost = txHost
}

export function Transactional(): MethodDecorator {
  return (_target, _key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value as (...args: unknown[]) => Promise<unknown>
    descriptor.value = async function (...args: unknown[]) {
      if (!_txHost) throw new Error('TransactionModule not initialized')
      return _txHost.withTransaction(async () => original.apply(this, args))
    }
    return descriptor
  }
}
```

데코레이터는 DI 컨테이너 밖에서 실행되기 때문에, 모듈 레벨 변수에 `txHost`를 저장해두고 `TransactionModule` 생성자에서 `initTransactionHost()`로 채워 넣는다

## HTTP 인터셉터로 감싸지 않은 이유

글로벌 인터셉터에서 `lastValueFrom(next.handle())`를 `withTransaction()`으로 감싸면, 모든 요청을 자동으로 트랜잭션에 넣을 수 있을 것처럼 보인다

두 가지 이유로 쓰지 않았다

### Prisma는 시작과 끝을 나눌 수 없다

| 항목 | TypeORM QueryRunner | Prisma `$transaction()` |
|------|--------------------|-----------------------|
| 시작과 커밋 | 따로 부를 수 있음 | 콜백 안에서만 됨 |
| 인터셉터 통합 | QueryRunner를 CLS에 저장하고 인터셉터에서 commit | 모든 로직이 callback 안에 있어야 함 |
| SSE | 같이 쓸 수 있음 | 응답 전체가 콜백 안에 들어가야 함 |

TypeORM은 begin과 commit을 따로 호출할 수 있어서 인터셉터가 앞뒤를 감쌀 수 있다

Prisma는 `$transaction(async () => { ... })` 안에 로직이 전부 들어가야 같은 tx를 공유한다

밖에서 시작하고 밖에서 커밋하는 방법이 없다

### SSE가 DB 연결을 붙잡는다

트랜잭션을 시작하면 끝날 때까지 DB 연결 하나를 혼자 쓴다

`lastValueFrom(next.handle())`은 SSE 스트림이 끝날 때까지 기다리므로, LLM 답을 기다리는 5~30초 동안 연결 하나가 놀면서 묶여 있다

Little's Law로 어림해보면 이렇다

```
L = λ × W   (평균 연결 수 = 처리율 × 평균 체류 시간)

가정: RPS 50, SSE 비율 30%, SSE 평균 15초, 일반 API 200ms
  L_sse    = 50 × 0.3 × 15  = 225 연결
  L_normal = 50 × 0.7 × 0.2 = 7 연결
```

실측이 아니라 가정한 수치다

그래도 요청 수는 SSE가 더 적은데 연결은 SSE가 훨씬 많이 잡고 있다는 건 알 수 있다

연결이 다 차면(기본값은 `CPU 코어 수 × 2 + 1`개) 다른 요청은 기다리다가 타임아웃이 난다

그래서 `@Transactional()`은 필요한 메서드에만 붙이기로 했다

SSE 쪽에는 안 붙이니 연결이 바닥날 일도 없다

## BullMQ에서는 범위를 좁힌다

BullMQ worker는 HTTP 요청이 아니라서 ClsMiddleware가 실행되지 않는다

그래도 `@Transactional()`은 동작하는데, 내부에서 `cls.run()`을 스스로 호출해 컨텍스트를 만들기 때문이다

문제는 범위다

processor 메서드 전체에 `@Transactional()`을 붙이면 외부 API 호출 같은 네트워크 대기까지 트랜잭션 안에 들어간다

SSE와 같은 이유로 DB 연결을 낭비하게 된다

```ts
@Injectable()
export class TransactionRunner {
  async run<T>(fn: () => Promise<T>): Promise<T> {
    return this.txHost.withTransaction(fn)
  }
}
```

이런 클래스를 하나 만들어 DB 작업 구간만 `run()`으로 감싸고, inference API 호출은 바깥에 두면 된다

JARVIS의 메모리 추출 잡은 아직 메서드 전체가 묶여 있어서 이렇게 바꿔야 한다

```ts
// ❌ 외부 호출이 tx 안에 들어가 연결을 오래 잡는다
@Transactional()
async process(job) {
  const result = await this.inferenceApi.extract(job.data)
  await this.memoryRepo.save(result)
}

// ✅ DB 작업만 tx로 묶는다
async process(job) {
  const result = await this.inferenceApi.extract(job.data)
  await this.txRunner.run(() => this.memoryRepo.save(result))
}
```

## 확인하지 말고 바로 지운다

Refresh Token을 새것으로 바꿀 때처럼 확인하고 나서 지우면, 그 사이에 다른 요청이 끼어들 수 있다. 이런 문제를 TOCTOU라고 부른다

```ts
// ❌ findUnique(확인) 후 delete(사용), 두 요청이 동시에 확인을 통과할 수 있다
const stored = await txHost.tx.refreshToken.findUnique({ where: { token } })
await txHost.tx.refreshToken.delete({ where: { token } }) // 두 번째 요청은 P2025

// ✅ 바로 지운다. 동시에 와도 하나만 성공한다
try {
  stored = await txHost.tx.refreshToken.delete({ where: { token } })
} catch (e) {
  if (e.code === 'P2025') throw new DomainException(DOMAIN_ERRORS.AUTH_INVALID_REFRESH_TOKEN)
  throw e
}
```

지워지면 있던 것이고, 안 지워지면 없던 것이다

## 세션을 끊는 일은 트랜잭션 밖에서 한다

이미 쓴 토큰이 또 들어오면 그 사용자의 세션을 전부 끊어야 한다

이걸 트랜잭션 안에서 하면 뒤에 던지는 예외 때문에 같이 되돌아간다. 끊었는데 안 끊긴 게 된다

```ts
async rotateRefreshToken(oldToken: string) {
  try {
    return await this.rotate(oldToken) // @Transactional() 메서드
  } catch (e) {
    // tx가 완전히 끝난 뒤에 실행된다
    await this.invalidateAllSessions(userId)
    throw e
  }
}
```

`@Transactional()`은 `rotate()`에만 붙이고, 밖에서 부르는 쪽이 예외를 잡아서 세션을 끊는다

## 아직 남은 것

`@Transactional()`을 붙여도 DB 저장과 `queue.add()`는 한 묶음이 아니다

DB에는 저장됐는데 큐에는 안 들어갈 수 있다. 이 이야기는 [Outbox 글](/blog/outbox-pattern)에 적었다

SSE 요청이 늘면 DB 연결을 몇 개로 할지도 아직 안 정했다

DB 연결 타임아웃이 나기 시작하면 그때 다시 볼 생각이다
