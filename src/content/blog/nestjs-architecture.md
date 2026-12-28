---
title: "Controller, Service, Repository는 어떻게 이어질까"
description: "NestJS가 레이어를 나누고 DI로 연결하는 방식을 JARVIS 코드로 따라가 봤다"
date: "2026-09-09"
tags: ["NestJS", "아키텍처"]
qa_done: true
rewritten: true
---

Express나 Fastify는 코드 구조를 정해주지 않는다

파일을 어디에 두든 동작은 하니까, 프로젝트가 커질수록 어떤 로직이 어디 있는지 찾기가 점점 어려워진다

NestJS는 Module, Controller, Provider라는 틀을 준다. 필요한 객체는 알아서 만들어 넣어 준다(DI). Service와 Repository로 나누는 건 꼭 해야 하는 건 아니고 많이들 그렇게 쓴다

어디에 뭘 둘지 고민할 일이 줄고, 테스트할 때 의존성을 갈아끼우기도 쉽다

## 누가 뭘 맡나

여기에 Controller, Service, Repository를 등록해두면 DI 컨테이너가 필요한 곳에 넣어준다

```
AppModule
 ├─ MemoryModule
 │   ├─ MemoryController  (HTTP 요청 처리)
 │   ├─ MemoryService     (비즈니스 로직)
 │   └─ MemoryRepository  (DB 접근)
 ├─ AuthModule
 └─ MessageModule
```

부르는 방향은 한쪽이다

Controller → Service → Repository → DB

### Module

같이 쓰는 클래스를 묶는 단위다

- `imports`: 다른 모듈에서 가져올 것
- `controllers`: HTTP 요청을 처리할 클래스 목록
- `providers`: DI 컨테이너에 등록할 클래스 목록 (Service, Repository 등)

```typescript
@Module({
  imports: [InferenceModule],
  controllers: [UserController],
  providers: [UserService, UserRepository, DeviceRepository],
  exports: [UserService, UserRepository], // 다른 모듈에서도 쓸 것
})
export class UserModule {}
```

### Controller

요청을 받아서 Service에 넘긴다

실제 일은 여기서 하지 않는다

요청을 읽고, 권한을 보고, 응답 모양을 맞추는 정도만 한다

```typescript
@Controller('conversations/:conversationId/messages')
export class MessageController {
  constructor(
    private readonly messageService: MessageService,
    private readonly conversationService: ConversationService,
  ) {}

  @Post()
  async handleSendMessage(
    @CurrentUser() user: User,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    await this.conversationService.getConversationOrThrow(user.id, conversationId);
    // 이후 로직은 Service에 위임
  }
}
```

소유권 체크와 요청 파싱까지만 Controller가 하고, 실제 로직은 Service로 넘긴다

### Service

실제 일을 하는 곳이다

규칙을 확인하고, 트랜잭션을 묶고, 외부 서비스를 부르는 코드가 여기 모인다

다른 Service를 불러도 된다. JARVIS도 `MessageService`에서 `ConversationService`를 쓴다

대신 한쪽으로만 불러야 한다. 서로 부르기 시작하면 순환 참조가 된다

```typescript
@Injectable()
export class MemoryService {
  constructor(private readonly memoryRepository: MemoryRepository) {}

  async deleteMemory(userId: string, id: string): Promise<void> {
    const memory = await this.memoryRepository.findOneByUserIdAndId(userId, id);
    if (!memory) throw new DomainException(DOMAIN_ERRORS.MEMORY_NOT_FOUND);
    await this.memoryRepository.delete(id, userId);
  }
}
```

### Repository

DB만 다룬다

공통 클래스를 하나 만들어 두면 트랜잭션 안인지 밖인지 신경 안 써도 된다

```typescript
export abstract class BaseRepository {
  constructor(protected readonly txHost: PrismaTransactionHost) {}

  protected get db() {
    return this.txHost.tx;  // 트랜잭션 중이면 tx, 아니면 일반 prisma client
  }
}

export class RefreshTokenRepository extends BaseRepository {
  delete(token: string): Promise<RefreshToken> {
    return this.db.refreshToken.delete({ where: { token } });
  }
}
```

`txHost.tx`가 활성 트랜잭션 여부에 따라 알아서 tx client나 일반 client를 돌려준다

`@Transactional()`과 같이 쓰면 Repository는 그냥 `this.db`만 쓰면 된다

## JARVIS는 기능별로 나눴다

JARVIS 서버는 모듈이 이렇게 나뉜다

Auth, User, Conversation, Message, Memory, Calendar, Alert, Task, Briefing, Routine

이렇게 나눠두면 한 도메인을 고칠 때 다른 도메인까지 건드릴 일이 줄어든다

설정, DB 연결, 캐시처럼 다 같이 쓰는 건 따로 모듈로 뺐다

## 막히기 쉬운 것

**`useGlobalFilters()`로 등록하면 DI를 못 쓴다**

```typescript
// 이렇게 쓰면 DI 컨테이너 밖에서 수동으로 인스턴스를 만드는 거라
app.useGlobalFilters(new AllExceptionFilter())
```

`AllExceptionFilter`가 다른 Provider를 주입받아야 하는 상황이면 이 방식으로는 안 된다

`APP_FILTER`, `APP_PIPE`, `APP_GUARD` 토큰으로 등록하면 DI 컨테이너가 생성을 맡아준다

```typescript
{
  provide: APP_FILTER,
  useClass: AllExceptionFilter,
}
```

**Service끼리 서로 부르면 순환 참조가 생긴다**

Service A가 Service B를 주입받고, Service B가 다시 Service A를 주입받으면 NestJS가 인스턴스를 못 만든다

해결 순서는 이렇게 잡았다

- 둘이 정말 서로 알아야 하는지 다시 본다
- 같이 쓰는 코드면 따로 뺀다
- 결과를 안 기다려도 되면 이벤트로 바꾼다
- 그래도 안 되면 `forwardRef()`를 쓴다
