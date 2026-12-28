---
title: "mock 말고 진짜 DB로 NestJS 테스트하기"
description: "mock은 쿼리가 틀려도 통과한다. 진짜 DB를 붙이면서 느려지지 않게 롤백으로 격리했다"
date: "2026-09-14"
tags: ["NestJS", "Prisma"]
qa_done: true
rewritten: true
---

DB고 Redis고 다 mock으로 바꾸면 테스트는 잘 통과하는데 진짜 버그는 못 잡는다

쿼리 조건 하나 틀려도 mock이 알아서 원하는 값을 뱉어주니까 테스트가 초록불이다

그래서 실제 DB를 붙이는 통합 테스트가 필요한데, 문제는 속도다

spec마다 AppModule을 새로 컴파일하면 이렇게 된다

```ts
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  // 컴파일에만 대략 10초
});

afterAll(async () => {
  await module.close();
});
```

spec 파일이 30개면 컴파일만 5분 넘게 걸린다

## 어떻게 해결하나

두 가지를 바꿨다

- AppModule 컴파일은 spec 파일 하나에 한 번
- 각 테스트는 트랜잭션으로 감싸고 끝나면 롤백

```ts
// spec 파일마다 한 번 실행되는 Promise
export const testAppModule: Promise<TestAppContext> = (async () => {
  // AppModule 컴파일 한 번
  // 테스트용 트랜잭션 헬퍼 초기화 한 번
})();

beforeEach(() => TestTransaction.begin());   // savepoint 시작
afterEach(() => TestTransaction.rollback()); // 롤백, DB 상태 원복
```

Promise를 모듈 스코프에 선언해두면 한 spec 파일 안에서는 `describe`가 여러 개여도 같은 인스턴스를 쓴다

처음에는 모든 spec 파일이 하나를 공유하는 줄 알았는데 아니었다. Jest는 테스트 파일마다 모듈을 새로 불러와서, `--runInBand`로 한 프로세스에서 돌려도 파일마다 다시 만든다

그래서 컴파일 횟수를 더 줄이려면 관련 있는 테스트를 한 파일에 모아야 한다

`--runInBand`는 다른 이유로 쓴다. 테스트 DB 하나에 여러 파일이 동시에 붙으면 서로 잠금에 걸릴 수 있어서 차례로 돌린다

## 트랜잭션 프록시가 하는 일

앱을 만들 때 실제 DB 클라이언트 대신 트랜잭션 프록시 클라이언트를 주입한다 (`@chax-at/transactional-prisma-testing` 같은 라이브러리가 이 프록시를 만들어줌)

```ts
const helper = new PrismaTestingHelper(prisma);
TestTransaction.init(helper);

const builder = Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(DatabaseService)
  .useValue(helper.getProxyClient())     // 실제 DB 대신 트랜잭션 프록시
  .overrideProvider(InferenceClient)
  .useValue(inferenceClientMock)         // 외부 API 호출은 mock
```

흐름은 이렇다

```
DatabaseService를 프록시로 교체 등록
  ↓
테스트 코드에서 module.get(DatabaseService)
  ↓
실제 DB가 아닌 트랜잭션 프록시 반환
  ↓
Factory가 이 프록시로 INSERT
  ↓
모든 쿼리가 테스트 savepoint 안에서 실행
  ↓
afterEach: rollback → 데이터 전부 사라짐
```

`new DatabaseService()`를 직접 생성해서 쓰면 이 프록시를 안 거치니까 트랜잭션 밖에서 진짜로 INSERT된다

그러면 테스트가 끝나도 데이터가 남는다

## Factory로 테스트 데이터 만들기

테스트마다 데이터를 직접 만들면 코드가 길어지고 자꾸 겹친다

```ts
export class ConversationFactory {
  static async create(
    module: TestingModule,
    userId: string,
    overrides: Partial<{ title: string | null; status: ConversationStatus }> = {},
  ) {
    const db = module.get(DatabaseService); // 트랜잭션 프록시

    return db.conversation.create({
      data: { userId, title: null, status: 'ACTIVE', ...overrides },
    });
  }
}
```

Factory도 `module.get(DatabaseService)`로 DB를 가져오니까 여기서 만든 데이터 역시 테스트 트랜잭션 안에 갇힌다

테스트 끝나면 자동으로 사라진다는 뜻

## 뭘 테스트할까

API가 200이나 201을 반환하는지는 코드만 읽어도 알 수 있다

볼 만한 건 조건에 따라 결과가 달라지는 곳이다

```ts
// ❌ 코드 읽으면 알 수 있는 것
it('conversation 생성 → 201 반환', ...)

// ✅ 조건에 따라 결과가 달라지는 것
it('ARCHIVED conversation은 목록에서 제외됨', ...)
it('다른 유저의 conversation → FORBIDDEN', ...)
it('isIncomplete 메시지는 inference context에서 제외됨', ...)
it('다른 유저 memory 삭제 → FORBIDDEN 아닌 NOT_FOUND', ...)
```

마지막 케이스가 특히 그렇다

남의 것이라서 안 된다고 하면 그게 있다는 걸 알려 주는 셈이다. 그래서 없는 것처럼 답한다

이름을 이렇게 상황으로 적어 두면 코드가 바뀌어도 뭘 보는 테스트인지 알 수 있다

## mock 상태 공유 막기

BullMQ 큐나 외부 API 클라이언트는 mock으로 대체하는데, 이 mock들이 테스트 간에 상태를 공유하면 안 된다

```ts
beforeEach(() => {
  jest.clearAllMocks(); // 호출 기록만 지운다
  TestTransaction.begin();
});
```

`clearAllMocks()`는 몇 번 불렸는지 같은 기록만 지우고 `mockResolvedValue(...)`로 바꾼 동작은 남긴다

한 테스트에서만 동작을 바꾸려면 `mockResolvedValueOnce(...)`를 쓴다. `resetAllMocks()`는 기본 동작까지 지워서 다시 설정해야 한다

## 막히기 쉬운 것

- 테스트가 가끔 멈추면 `--runInBand`가 있는지부터 본다
- 스키마를 바꾸면 테스트 DB에도 따로 반영해야 한다
- 디버거로 멈춰 두면 트랜잭션이 시간 초과로 끝나 버린다. 헬퍼의 timeout을 늘려야 한다
