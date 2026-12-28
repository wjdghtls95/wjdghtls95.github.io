---
title: "실패해도 넘어가야 하는 작업은 어떻게 처리할까"
description: "모든 에러를 throw하면 안 되는 때가 있다. JARVIS에서 WarnService를 따로 만든 이유"
date: "2026-09-17"
tags: ["NestJS", "아키텍처"]
qa_done: true
rewritten: true
---

JARVIS에서 예외가 나면 `AllExceptionFilter`가 잡아 준다

`throw new DomainException()`만 하면 서비스 코드에 try/catch가 없어도 로그와 응답이 처리된다

근데 이렇게 끝내면 안 되는 에러도 있다

실패해도 경고만 남기고 다음 줄로 넘어가야 하는 경우다

## throw하면 거기서 끝난다

- JS는 `throw`하면 함수가 그 자리에서 끝난다
  - 밑에 있는 `return updatedAlert`까지 못 간다
  - warn만 남기고 계속 실행하고 싶으면 `throw`를 못 쓴다
- `queue.remove().catch(err => { logger.warn(...) })` 같은 코드가 서비스마다 들어간다
- 서비스마다 `private readonly logger = new Logger(...)` 도 매번 적어야 한다
- `Promise.allSettled`로 실패한 것만 고르는 코드가 서비스마다 들어간다

## 메서드는 세 개다

- `warn()`: 로그만 남긴다
- `guard()`: 작업 하나를 돌리고, 실패하면 로그를 남긴 뒤 undefined를 돌려준다
- `guardAll()`: 작업 여러 개를 돌리고, 실패한 것만 모아서 로그를 한 번 남긴다

```typescript
@Injectable()
export class WarnService {
  private readonly logger = new Logger('ServiceLayer');

  warn(warnCode: ServiceWarnCode, data?: unknown): void

  async guard<T>(operation: Promise<T>, code: ServiceWarnCode): Promise<T | undefined> {
    try { return await operation; }
    catch (err: unknown) { this.warn(code, err); return undefined; }
  }

  async guardAll<T>(operations: Promise<T>[], code: ServiceWarnCode): Promise<void> {
    const results = await Promise.allSettled(operations);
    const failed = results.filter(r => r.status === 'rejected');
    if (failed.length > 0) {
      this.warn(code, { failedCount: failed.length, totalCount: results.length, reasons: ... });
    }
  }
}
```

try/catch는 `guard()` 안에만 있다

부르는 쪽은 실패해도 undefined를 받고 다음 줄로 넘어가면 된다

`guardAll()`의 로그에는 몇 개 중에 몇 개가 왜 실패했는지 들어간다

`WarnModule`을 `@Global()`로 선언해두면 CoreModule에서 한 번만 import해도 앱 전체에서 DI로 쓸 수 있다

## 만들게 된 이유

`alert.service.ts`에서 `queue.remove(alertId)`를 호출하는 코드가 계기였다

`Queue.remove()`는 active job이면 throw가 아니라 `0`을 반환한다

`Job.remove()`와는 다른 동작이다

이 반환값을 체크하려고 `.then()`으로 0인지 확인하고 `.catch()`로 throw까지 잡는 체이닝이 붙어 있었다

`cancelAllForEvent`에서도 `Promise.allSettled` + `failures.filter` + `logger.error` 이 똑같이 들어가 있었다

WarnService를 붙인 뒤 `alert.service.ts`에서 `.catch()` 3개, `.then()` 1개, `this.logger` 선언, `cancelPendingAlert` wrapper가 전부 사라졌다

## 해 보다가 접은 것

- `Queue.remove()`가 active job에서 throw할 거라고 예상했는데, 실제로는 `0`을 반환했다
  - `Job.remove()`와 헷갈리기 쉬운 부분
- `await new ServiceWarn(code)`처럼 써 보려다가 접었다
  - 전역 변수가 필요했고, `await`를 빼먹어도 에러가 안 났다
- 이벤트를 보내서 로그를 남기는 것도 생각해 봤다
  - WarnService를 바로 부르는 것보다 복잡하기만 해서 접었다
