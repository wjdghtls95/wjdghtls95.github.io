---
title: "NestJS에 들어온 요청은 어디를 거쳐 갈까"
description: "Middleware, Guard, Pipe, Exception Filter가 도는 순서와 각자 맡는 일"
date: "2026-09-10"
tags: ["NestJS"]
qa_done: true
rewritten: true
---

NestJS에서 요청은 이 순서로 지나간다

Middleware → Guards → Interceptors (before) → Pipes → Controller → Interceptors (after) → Exception Filters

순서만 외워서는 어디에 뭘 넣어야 할지 잘 모르겠다

인증은 어디서 막아야 하는지, 에러가 나면 누가 잡는지를 JARVIS 코드로 하나씩 봤다

## 순서대로 하나씩

요청 → Middleware → Guard → Interceptor → Pipe → Controller → Exception Filter(에러 시)

![다이어그램](/diagrams/nestjs-request-lifecycle-1.svg)

### Middleware

Express 미들웨어와 같다. 요청이 제일 먼저 지나가는 곳이다

모든 요청에 적용하거나 특정 경로만 지정할 수 있다

- helmet: 보안 헤더를 붙인다
- cookie-parser: 쿠키를 `req.cookies`로 꺼내 쓰게 해 준다
- CORS: 다른 도메인에서 오는 요청을 허용한다

```typescript
private init(): void {
    this.app.use(helmet());
    this.app.use(cookieParser());
    this.app.enableCors({
        origin: this.config.getOrThrow<string>('app.webUrl'),
        credentials: true,
    });
}
```

### Guard

요청을 들여보낼지 여기서 막을지 정한다

`CanActivate` 인터페이스를 구현해서 `true`를 반환하면 통과, `false`나 예외를 던지면 401/403으로 끝난다

JARVIS는 `JwtAuthGuard`로 JWT 인증을, `GoogleAuthGuard`로 OAuth 시작을 처리한다

```typescript
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly authService: AuthService,
    @Inject(jwtConfig.KEY) jwtConfig: JwtConfig,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: jwtConfig.accessSecret,
      ignoreExpiration: false,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.authService.validateAccessToken(payload.sub);
    if (!user) throw new UnauthorizedException();
    return user;
  }
}
```

`validate()`가 반환한 값이 `req.user`에 그대로 주입되고, Controller에서는 `@CurrentUser()` 데코레이터로 꺼내 쓴다

### Interceptor

Controller 앞뒤에서 한 번씩 돈다. 걸린 시간을 재거나 응답 모양을 똑같이 맞출 때 쓴다

JARVIS에는 아직 직접 만든 Interceptor가 없다

### Pipe

들어온 값을 검사하고 바꾼다

`ValidationPipe`가 class-validator 데코레이터 기반으로 DTO를 검증하고, 통과 못하면 400으로 떨어진다

JARVIS는 `CoreModule`에서 `APP_PIPE` 토큰으로 `ValidationPipe`를 전역 등록한다

`app.useGlobalPipes()` 대신 `APP_PIPE`를 쓰는 이유는 DI 컨테이너 안에서 만들어야 Logger 같은 다른 의존성도 같이 주입받을 수 있어서다

### Exception Filter

예외를 잡아서 응답으로 바꾼다

`@Catch()`로 잡을 예외 타입을 지정할 수 있고 비워두면 전부 잡는다

`ArgumentsHost`로 현재 요청이 HTTP인지 WebSocket인지 구분해서 응답 형식을 맞춘다

JARVIS의 `AllExceptionFilter`는 DomainException, Prisma 에러, HttpException을 전부 한 곳에서 처리한다

```typescript
@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const errorInfo = this.resolveErrorInfo(exception);

    const responseBody = {
      timestamp: new Date().toISOString(),
      path: httpAdapter.getRequestUrl(request),
      error: { code: errorInfo.code, message: errorInfo.message },
    };

    httpAdapter.reply(response, responseBody, errorInfo.httpStatus);
    this.logError(request, errorInfo, exception);
  }

  private resolveErrorInfo(exception: unknown): ErrorInfo {
    if (exception instanceof DomainException) { ... }
    if (exception instanceof SystemException) { ... }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) { ... }
    if (exception instanceof HttpException) { ... }
    return { /* 500 fallback */ };
  }
}
```

분기 결과는 이렇게 나뉜다

- DomainException: 에러마다 정해 둔 상태 코드
- Prisma P2025(없는 데이터): 404
- Prisma P2002(이미 있는 값): 409
- 나머지: 500을 보내고 Sentry에 남긴다

## 필터가 못 잡는 에러

**SSE 스트리밍 시작 후 던진 예외는 AllExceptionFilter가 못 잡는다**

`res.flushHeaders()`가 호출된 순간 HTTP 헤더가 이미 전송돼서 상태 코드를 더는 바꿀 수 없기 때문

그래서 헤더를 보내기 전에 권한부터 확인해야 한다

JARVIS는 `message.controller.ts`에서 `flushHeaders()`를 부르기 전에 `getConversationOrThrow()`로 소유권을 먼저 확인한다

**`useGlobalFilters()`로 등록하면 주입을 못 받는다**

```typescript
// 수동 생성이라 HttpAdapterHost 같은 의존성을 주입받지 못함
app.useGlobalFilters(new AllExceptionFilter())
```

`APP_FILTER` 토큰으로 등록하면 DI 컨테이너가 인스턴스를 만들어서 필요한 의존성을 전부 주입받을 수 있다

`AllExceptionFilter`는 `HttpAdapterHost`를 주입받아야 해서 JARVIS는 `APP_FILTER` 쪽을 쓴다
