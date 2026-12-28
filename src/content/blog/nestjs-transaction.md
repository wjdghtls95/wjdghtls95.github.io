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

어떻게 되는 건지, BullMQ에서도 되는지까지 적었다. 이걸 왜 쓰게 됐는지는 [CLS 글](/blog/cls)에 있다

## tx를 CLS에 넣어 둔다

`@Transactional()`이 CLS라는 저장소에 트랜잭션(`tx`)을 넣어 둔다. 그 안에서 불린 Repository는 전부 같은 `tx`를 꺼내 쓴다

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

## 토큰을 바꿀 때 썼다

Refresh Token을 새것으로 바꿀 때는 옛 토큰을 지우고 새 토큰을 만든다. 둘 중 하나만 되면 안 돼서 여기에 붙였다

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

두 가지를 신경 썼다

- `private` 메서드에 붙이고 밖에서는 `rotateRefreshToken()`을 부른다
- 세션을 끊는 일은 트랜잭션 밖에서 한다. 안에 있으면 예외가 날 때 같이 되돌아간다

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

BullMQ에서는 기억을 추출하는 잡에 똑같이 붙였다

기억 여러 개를 저장하다가 하나라도 실패하면 전부 되돌린다

```typescript
@Transactional() // BullMQ worker에서도 동작
async process(job: Job<MemoryExtractJobData>): Promise<void> {
  const extracted = await this.inferenceClient.extractMemories({ userId, messages });
  await Promise.all(extracted.map((m) => this.memoryRepository.create(m)));
}
```

이 코드는 AI 호출까지 트랜잭션 안에 있어서 답을 기다리는 동안 DB 연결을 잡고 있다. DB 작업만 묶는 방법은 [CLS 글](/blog/cls)에 적었다

## 알고 있던 것과 달랐다

**`this.method()`로 불러도 트랜잭션이 걸린다**

Spring의 `@Transactional`은 프록시를 거쳐야 해서 같은 클래스 안에서 부르면 안 걸린다. 여기도 그럴 줄 알았는데 아니었다

이 데코레이터는 클래스를 정의할 때 메서드 자체를 감싼 함수로 바꿔 놓는다. 그래서 위의 `this.rotate()`처럼 `private` 메서드를 안에서 불러도 된다

**PostgreSQL은 트랜잭션 안에서 에러 한 번 나면 그 뒤 쿼리를 전부 거부한다**

되돌리기 전까지는 다른 쿼리도 다 실패한다

구글 로그인에서 유저를 찾거나 새로 만드는 함수에 `@Transactional()`을 안 붙인 이유가 이거다

이미 있는 사용자라서 실패하면 다시 조회해야 하는데, 트랜잭션 안이면 그 조회도 막힌다

에러를 잡고 나서 다시 조회하는 함수는 트랜잭션 밖에 둬야 한다

