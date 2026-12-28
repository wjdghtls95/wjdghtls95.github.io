---
title: "같은 함수를 타입마다 만들고 있다면, 제네릭"
description: "string용, number용 함수를 하나로 합치는 방법. extends로 제한하기와 Repository 예시까지"
date: "2026-07-28"
tags: ["TypeScript"]
study: "학습/TypeScript/generics.md"
rewritten: true
---

하는 일은 같은데 타입만 달라서 함수를 여러 개 만들 때가 있다. `getStringFirst`, `getNumberFirst`... 이걸 하나로 묶는 게 제네릭이다

## 기본 개념

타입을 파라미터처럼 받는다. `<T>`에서 T는 타입 변수고, 보통 T, U, K, V를 쓴다

```ts
function identity<T>(arg: T): T {
  return arg;
}

identity<string>('hello'); // T = string, 명시적 지정
identity('hello');         // T = string, 추론
identity(42);              // T = number, 추론
```

대부분의 경우 TypeScript가 인수에서 T를 알아서 추론한다. `<string>`을 직접 쓸 일은 거의 없다

## 함수 제네릭

```ts
// ✅ 배열의 첫 번째 요소 반환
function first<T>(arr: T[]): T | undefined {
  return arr[0];
}

// ✅ 두 값 교환 — 타입이 다를 수 있으니 T, U 둘 다 받음
function swap<T, U>(a: T, b: U): [U, T] {
  return [b, a];
}
```

`any`로 하면 타입이 사라지는데 `T`로 하면 그대로 남는다

## 인터페이스/타입 제네릭

형태는 같고 안에 든 데이터 타입만 다를 때 쓴다

```ts
// ✅ 페이지네이션 응답
interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

type UserPage = PaginatedResult<User>;
type ConversationPage = PaginatedResult<Conversation>;
```

API 응답처럼 겉모양이 똑같은 데 자주 쓴다

## 클래스 제네릭

클래스도 같은 방식으로 타입 파라미터를 받는다

```ts
class Stack<T> {
  private items: T[] = [];

  push(item: T): void {
    this.items.push(item);
  }

  pop(): T | undefined {
    return this.items.pop();
  }
}

const numStack = new Stack<number>();
numStack.push(1);
const val = numStack.pop(); // number | undefined
```

여기서 적은 `T`는 클래스 안 어디서든 쓸 수 있다

## 타입 제약 (extends)

T가 뭔지 모르면 `item.id`를 쓸 수 없다. `extends`로 `id`가 있어야 한다고 적어 주면 된다

```ts
// ✅ T는 반드시 { id: string }을 가져야 함
function findById<T extends { id: string }>(items: T[], id: string): T | undefined {
  return items.find(item => item.id === id);
}

findById(users, '123'); // ✅ User는 id: string 보유
```

`keyof`와 조합하면 객체의 키를 타입 안전하게 다룰 수 있다

```ts
// ✅ K는 T의 키여야 함
function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}

const user: User = { id: '1', email: 'a@b.com', name: 'John' };
getProperty(user, 'email'); // ✅ string
getProperty(user, 'xyz');   // ❌ 컴파일 에러 — 'xyz'는 User의 키가 아님
```

TypeScript에 들어 있는 `Pick`도 `K extends keyof T`를 쓴다

```ts
// Pick 내부 구현
type Pick<T, K extends keyof T> = { [P in K]: T[P]; };

// 실무 예시
conversationHistory: Pick<Message, 'role' | 'content'>[];
```

## 기본값

T에 기본 타입을 지정할 수 있다

```ts
interface Repository<T = unknown> {
  findAll(): Promise<T[]>;
}

const repo: Repository = ...;           // Repository<unknown>
const userRepo: Repository<User> = ...; // Repository<User>
```

타입을 안 넘겨도 되는 공통 인터페이스를 만들 때 쓴다

## Repository에 써보면

Repository마다 똑같은 CRUD를 다시 적기 싫을 때 쓸 수 있다

```ts
// ✅ 제네릭 기반 추상 Repository
abstract class BaseRepository<T, ID = string> {
  abstract findById(id: ID): Promise<T | null>;
  abstract findAll(): Promise<T[]>;
  abstract save(entity: T): Promise<T>;
}

// ✅ 각 도메인이 타입만 지정해서 상속
class UserRepository extends BaseRepository<User> {
  async findById(id: string): Promise<User | null> {
    return this.db.user.findUnique({ where: { id } });
  }
  // findAll, save도 구현해야 컴파일된다 (여기서는 생략)
}
```

어떤 메서드가 있어야 하는지는 `BaseRepository`가 정하고, 구현은 서브클래스가 맡는다

## 안 써도 되는 경우

여러 타입에 같이 쓸 게 아니라면 제네릭을 안 쓰는 게 읽기 쉽다

```ts
// ❌ 불필요한 제네릭 — 타입이 항상 string이면 그냥 string
function logString<T extends string>(msg: T): void {
  console.log(msg);
}
// ✅
function log(msg: string): void {
  console.log(msg);
}

// ❌ 반환 타입에 any 사용
function process<T>(data: T): any { ... }
// ✅ 반환 타입도 T나 구체적인 타입으로

// ❌ 타입 파라미터 3개 초과 — 읽기가 어려워짐
function combine<A, B, C, D>(a: A, b: B, c: C, d: D): [A, B, C, D] { ... }
// ✅ 객체로 받는 게 더 명확
```

## 조심할 것

`T`를 받아 놓고 안에서 `as any`를 쓰면 타입 검사가 꺼진다

```ts
function wrap<T>(val: T): void {
  (val as any).doesNotExist(); // 컴파일은 되는데 실행하면 에러
}
```

`<T extends any>`나 `<T extends unknown>`은 그냥 `<T>`와 같다. 제한할 게 없으면 `<T>`로 쓰면 된다
