---
title: "Prisma를 쓰면 SQL 오타가 컴파일에서 걸린다"
description: "schema.prisma 하나로 타입과 마이그레이션을 같이 관리한다. 쓰면서 막힌 부분도 적었다"
date: "2026-09-15"
tags: ["Prisma", "TypeScript"]
qa_done: true
rewritten: true
---

SQL을 직접 쓰면 컬럼명을 잘못 적어도 실행해봐야 안다

Prisma는 `schema.prisma`에서 TypeScript 타입을 자동 생성해서 컴파일할 때 걸러준다

마이그레이션도 관계 조회도 이 스키마 파일 하나에서 시작한다

## 어떻게 동작하나

`schema.prisma`를 정의하면 `prisma generate`가 TypeScript 클라이언트를 만들고, Repository는 그 클라이언트로 타입 안전하게 쿼리한다

![다이어그램](/diagrams/prisma-1.svg)

모델 정의 규칙

- 모델명은 PascalCase, 테이블명은 snake_case (`@@map`으로 분리)
- 관계는 `@relation` 데코레이터 + `onDelete` 정책 명시
- soft delete는 `isDeleted`, `deletedAt` 컬럼으로 처리

```prisma
model User {
  id           String    @id @default(uuid())
  email        String    @unique
  isDeleted    Boolean   @default(false)
  deletedAt    DateTime?

  refreshTokens RefreshToken[]

  @@map("users")
}

model RefreshToken {
  id        String   @id @default(uuid())
  userId    String
  token     String   @unique
  expiresAt DateTime

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("refresh_tokens")
}
```

공식 예제는 `autoincrement()` id를 쓰는데, 여기서는 `uuid()`로 바꿨다

분산 환경에서 여러 서버가 동시에 insert해도 id 충돌이 안 나기 때문이다

`@@index([userId])`도 직접 추가했다

Prisma는 외래키에 인덱스를 자동으로 안 만들어준다, 안 넣으면 `findFirst` 같은 쿼리가 풀 스캔을 탄다

### migrate dev와 db push는 뭐가 다른가

- `migrate dev`: 마이그레이션 파일 생성 + 적용, 변경 이력이 남는다
- `db push`: 이력 없이 스키마를 바로 반영, 자주 바뀌는 개발 초기에 사용

스키마를 언제 뭘 바꿨는지 남겨야 해서 `migrate dev`를 골랐다. 자동으로 되돌려 주는 기능은 없어서, 되돌리려면 반대로 바꾸는 마이그레이션을 새로 만든다

컨테이너 시작 시점엔 `migrate deploy`로 미적용 마이그레이션만 적용한다

```dockerfile
CMD ["sh", "-c", "prisma migrate deploy && node dist/main"]
```

### findUnique와 findFirst는 언제 쓰나

`findUnique`는 조건에 `@id`나 `@unique` 필드가 하나는 있어야 한다

유니크 필드 없이 조회하려면 `findFirst`를 써야 한다

```typescript
// token이 @unique — findUnique
await db.refreshToken.findUnique({ where: { token } });

// 유니크 필드가 없음 — findFirst
await db.memory.findFirst({ where: { userId, category: 'FACT' } });
```

`findFirst`는 인덱스가 없으면 풀 스캔으로 이어진다

`@@index([userId])`를 빼먹으면 여기서 느려진다

### N+1은 include로 줄인다

목록 조회 후 각 항목마다 연관 데이터를 따로 조회하면 N+1이 생긴다

100개를 조회하면 쿼리가 101번 나간다

```typescript
// N+1 — conversations 조회 후 각각 messages 조회
const conversations = await prisma.conversation.findMany();
for (const conv of conversations) {
  await prisma.message.findMany({ where: { conversationId: conv.id } });
}

// include로 한 번에
const conversations = await prisma.conversation.findMany({
  include: { messages: true },
});
```

## 실제로 뭘 쓸 것인가

토큰처럼 유니크 필드로 찾을 때는 `findUnique`, 그 밖의 조건은 `findFirst`를 쓴다

외래키 컬럼에는 예외 없이 `@@index`를 붙였다

Prisma가 자동으로 챙겨주지 않는 부분이라 빠뜨리면 나중에 쿼리 성능에서 티가 난다

목록과 연관 데이터를 같이 읽어야 하면 반복문 대신 `include`를 쓴다

## 삽질한 것

**Prisma CLI가 로컬 개발 환경에서 크래시난 적이 있다**

원인은 개발 도구가 `NODE_OPTIONS`에 임시 파일 경로를 주입해서, Prisma 자식 프로세스가 그 파일을 못 찾고 죽는 것이었다

`unset NODE_OPTIONS`를 Prisma CLI 명령 앞에 붙이면 해결된다

**외래키에 인덱스가 자동으로 안 생긴다**

`@relation`을 걸어도 Prisma가 인덱스를 알아서 추가해주지 않는다

외래키로 쓰는 컬럼마다 `@@index`를 직접 붙여야 한다, 안 그러면 조회가 늘어날수록 느려지는 걸 나중에야 알아차리게 된다

**빌드 시점에 `DATABASE_URL`이 없으면 `prisma generate`가 실패한다**

실제 DB에 연결하는 건 아닌데도 환경변수 존재 자체는 검증한다

빌드용 더미 값(`postgresql://x:x@localhost:5432/x`)을 넣어주면 넘어간다
