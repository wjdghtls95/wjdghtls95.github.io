---
title: "@Transactional()을 붙이면 무슨 일이 생길까"
description: "delete는 됐는데 create가 실패하면 데이터가 반쪽만 남는다. 데코레이터 하나로 묶이는 원리"
date: "2026-09-13"
tags: ["NestJS", "Prisma", "PostgreSQL"]
qa_done: true
rewritten: true
---

delete는 됐는데 create가 실패하면 데이터가 반쪽만 남는다

둘 다 되거나 둘 다 안 되게 하려면 트랜잭션으로 묶어야 한다

`@nestjs-cls/transactional`의 `@Transactional()`을 쓰면 데코레이터 하나로 묶을 수 있다

CLS가 뭔지, HTTP 요청이 아닌 BullMQ에서도 되는지까지 같이 적었다

## 어떻게 동작하나

`@Transactional()`이 CLS(Continuation Local Storage)에 트랜잭션 컨텍스트를 주입하면, 같은 async 실행 체인에서 호출되는 모든 Repository가 자동으로 같은 tx 클라이언트를 쓴다

![다이어그램](/diagrams/nestjs-transaction-1.svg)

Repository 쪽 코드는 CLS에 트랜잭션이 있는지만 확인한다

```typescript
export abstract class BaseRepository {
  constructor(protected readonly txHost: PrismaTransactionHost) {}

  protected get db() {
    return this.txHost.tx; // CLS에 tx 있으면 tx 클라이언트, 없으면 일반 prisma
  }
}
```

`@Transactional()` 함수 안에서 `this.db`를 쓰면 tx 클라이언트가 잡히고, 밖에서 쓰면 일반 prisma 클라이언트가 잡힌다

Repository 코드는 자기가 트랜잭션 안에 있는지 신경 쓸 필요가 없다

### BullMQ에서도 동작하는 이유

BullMQ worker는 HTTP 요청이 아니라서 CLS 미들웨어가 실행되지 않는다

그런데도 동작하는 이유는 `@Transactional()` 내부가 `cls.run({ ifNested: 'inherit' })`을 직접 호출해서 컨텍스트를 스스로 만들기 때문

HTTP 미들웨어가 없어도 데코레이터가 알아서 만든다

## JARVIS에서 실제로 어떻게 썼나

Refresh Token Rotation에서 구 토큰 삭제와 신규 토큰 생성이 같이 성공하거나 같이 실패해야 하는 지점에 붙였다

```typescript
@Transactional()
private async rotate(oldToken: string): Promise<TokenPair> {
  const stored = await this.refreshTokenRepository.delete(oldToken);

  if (stored.expiresAt < new Date()) {
    throw new DomainException(DOMAIN_ERRORS.AUTH_REFRESH_TOKEN_EXPIRED);
  }

  return this.generateTokenPair(stored.userId);
}
```

공식 예제와 다른 점 두 가지

- `private` 메서드에 직접 붙임, `public`인 `rotateRefreshToken()`이 이 함수를 호출하는 구조
- 세션 무효화(`handleReuseDetected`)는 tx 밖에서 실행, 롤백에 말려들면 보안 조치 자체가 취소돼버림

```typescript
async rotateRefreshToken(oldToken: string): Promise<TokenPair> {
  try {
    return await this.rotate(oldToken);
  } catch (e) {
    if (e instanceof DomainException && e.code === DOMAIN_ERRORS.AUTH_INVALID_REFRESH_TOKEN.code) {
      await this.handleReuseDetected(oldToken); // tx 완전히 끝난 뒤 실행
    }
    throw e;
  }
}
```

BullMQ 쪽은 메모리 추출 job에서 같은 패턴을 쓴다

메시지에서 뽑아낸 기억 여러 개를 저장할 때, 하나라도 실패하면 전부 롤백돼야 부분 저장으로 데이터가 꼬이지 않는다

```typescript
@Transactional() // BullMQ worker에서도 동작
async process(job: Job<MemoryExtractJobData>): Promise<void> {
  const extracted = await this.inferenceClient.extractMemories({ userId, messages });
  await Promise.all(extracted.map((m) => this.memoryRepository.create(m)));
}
```

이 코드는 AI 호출까지 트랜잭션 안에 있어서 답을 기다리는 동안 DB 연결을 잡고 있다. DB 작업만 묶는 방법은 [CLS 글](/blog/cls)에 적었다

## 삽질한 것

**`this.method()`로 불러도 트랜잭션이 걸린다**

Spring의 `@Transactional`은 프록시를 거쳐야 해서 같은 클래스 안에서 부르면 안 걸린다. 여기도 그럴 줄 알았는데 아니었다

이 데코레이터는 클래스를 정의할 때 메서드 자체를 감싼 함수로 바꿔 놓는다. 그래서 위의 `this.rotate()`처럼 `private` 메서드를 안에서 불러도 된다

**PostgreSQL은 트랜잭션 안에서 에러 한 번 나면 그 뒤 쿼리를 전부 거부한다**

트랜잭션이 aborted state로 들어가서 커밋도 롤백 전까지는 후속 쿼리가 안 먹힌다

구글 로그인에서 유저를 찾거나 새로 만드는 함수에 `@Transactional()`을 안 붙인 이유가 이거다

실패 시 catch 블록에서 재조회 쿼리를 날려야 하는데, tx 안에 있으면 그 재조회 자체가 막힌다

catch 블록에서 DB 재쿼리가 필요한 함수는 애초에 tx 밖에 둬야 한다

