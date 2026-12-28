---
title: "NestJS 모듈, 어디서 나눠야 할까"
description: "나누는 것보다 의존 방향을 지키는 게 더 어렵다. 순환 참조가 생겼을 때 푸는 순서"
date: "2026-10-26"
tags: ["아키텍처", "NestJS"]
qa_done: true
rewritten: true
---

모듈은 나누는 것보다 나눈 뒤가 더 어렵다
A가 B를 쓰고 B가 다시 A를 쓰기 시작하면 서버가 안 뜨거나, 떠도 이상하게 동작한다

그래서 JARVIS AI 서버는 규칙을 두 개 정했다

도메인마다 책임은 하나씩, 의존은 한 방향으로만

## 도메인 목록과 책임

`app.module.ts`에 등록된 도메인은 이렇게 나뉜다

| 도메인 | 책임 | Prisma 모델 |
|--------|------|-------------|
| Auth | JWT 발급, OAuth, Refresh Token Rotation | RefreshToken, Account |
| User | 유저 프로필, 계정 삭제 | User, Account, Device |
| Conversation | 대화 CRUD, 상태 관리 | Conversation |
| Message | 메시지 저장, SSE 스트리밍 | Message |
| Memory | 장기 기억 CRUD, RAG 검색 | Memory |
| Queue | BullMQ worker 등록 | 없음 |
| Calendar | Google Calendar API 연동 | CalendarEvent |
| Alert | FCM/APNs 알림 발송 | Alert |
| Task | 할일 관리, 리마인더 | Task |
| Briefing | 아침 브리핑 cron | BriefingSetting |
| Routine | 반복되는 습관 찾기 | RoutineFeedback |

도메인마다 Prisma 모델과 enum도 자기 것만 가진다
`Plan`은 User, `Provider`는 Auth, `MemoryCategory`는 Memory 하는 식이다

## 한쪽으로만 부른다

![다이어그램](/diagrams/domain-design-1.svg)

예를 들면 이렇다

- `auth → user` ✅ Auth가 User를 참조
- `user → auth` ❌ User가 거꾸로 Auth를 참조

화살표를 뒤집고 싶어지면 도메인을 잘못 나눈 건 아닌지 먼저 본다
다른 도메인의 Service를 불러도 되지만 서로 부르면 안 된다. 그럴 때는 아래의 이벤트나 큐로 나눈다

## 순환 참조가 생기면 이 순서로 푼다

1. **제대로 나눴는지 다시 본다**: 두 모듈이 사실 하나는 아닌지, 한쪽으로만 부르게 바꿀 수 있는지
2. **같이 쓰는 코드를 `libs/common`으로 뺀다**
3. **이벤트로 바꾼다**: 결과를 바로 안 받아도 되면 직접 부르지 않는다
4. **`forwardRef()`를 쓴다**: 위 셋이 다 안 될 때만

```ts
// UserService 상호 의존 불가피, 리팩토링 예정
@Inject(forwardRef(() => AuthService))
```

`forwardRef()`를 써도 서로 얽힌 건 그대로 남는다
그래서 쓸 때는 리팩토링 예정이라는 주석을 반드시 남기는 규칙을 둔다

## 다른 도메인에 일을 맡기는 방법

### 바로 부르기

방향이 정해져 있고 결과를 바로 받아야 할 때 쓴다

```ts
// ✅ Message가 Conversation을 쓴다. 반대로는 안 쓴다
@Injectable()
export class MessageService {
  constructor(private readonly conversationService: ConversationService) {}
}
```

### 이벤트

보내는 쪽이 누가 받는지 몰라도 될 때 쓴다. JARVIS에는 아직 이벤트로 나눈 곳이 없어서 아래는 예시다

```ts
// 보내는 쪽
this.eventEmitter.emit('user.deleted', { userId });

// 받는 쪽
@OnEvent('user.deleted')
async handleUserDeleted(payload: { userId: string }) { ... }
```

### 큐

결과를 기다릴 필요가 없는 일에 쓴다

```ts
// 메시지 처리 후 메모리 추출 잡을 enqueue
await this.memoryQueue.add(JOB.MEMORY_EXTRACT, { userId, conversationId, messageIds });
```

실제 처리는 QueueModule의 worker가 맡는다
MessageModule은 큐에 넣기만 하니까 worker 쪽 도메인과 직접 의존이 생기지 않는다

## 한 파일에서 몰아 내보내지 않는다

`libs/common`에서 가져올 때는 `@libs/common` 한 줄로 쓰지 않고 파일 경로를 끝까지 적는다

```ts
// ❌ 한 파일에 몰아 둔 것(barrel)을 가져옴
import { BaseRepository } from '@libs/common';

// ✅ 파일을 직접 가져옴
import { BaseRepository } from '@libs/common/repositories/base.repository';
import { DomainException } from '@libs/common/exceptions/domain.exception';
```

barrel은 파일 하나가 전부 다시 내보낸다. 순환 참조가 생겨도 어디서 꼬였는지 찾기 어렵다

## 새 도메인을 추가할 때

1. `prisma/schema.prisma`에 모델과 enum 추가
2. `prisma migrate dev`로 마이그레이션 파일을 만들고 `prisma generate` 실행
3. `apps/server/src/{domain}/` 아래에 module, service, controller(HTTP API가 있다면), `repositories/{domain}.repository.ts` 생성
4. `app.module.ts`에 import 추가
5. 의존하는 도메인 모듈에서 필요한 Service가 export되어 있는지 확인

스키마를 고친 뒤 `prisma generate`를 빼먹으면 코드에서 새 모델이 보이지 않는다

## 공통 설정은 CoreModule에

`CoreModule`이 `ConfigModule`, `ClsModule`, `DatabaseModule`처럼 모두가 쓰는 것을 맡고, 나머지 도메인은 그 위에 올라간다
