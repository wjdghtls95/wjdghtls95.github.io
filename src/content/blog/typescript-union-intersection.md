---
title: "유니온과 인터섹션, |와 & 제대로 쓰기"
description: "이거 아니면 저거, 이것도 저것도. 타입 가드와 빠진 경우를 잡는 방법까지"
date: "2026-07-31"
tags: ["TypeScript"]
study: "학습/TypeScript/union-intersection.md"
rewritten: true
qa_done: true
---

TypeScript에서 타입을 합칠 때는 `|`나 `&`를 쓴다

`|`는 이거 아니면 저거, `&`는 이것도 저것도

## Union (`|`)은 언제 쓰나

값이 문자열일 수도 있고 숫자일 수도 있을 때처럼, 여러 타입 중 하나가 들어올 때 쓴다

```ts
type StringOrNumber = string | number;
type Status = 'active' | 'inactive' | 'archived';
type NullableUser = User | null;
```

유니온으로 받은 값은 모든 타입에 다 있는 속성만 바로 꺼낼 수 있다

한쪽에만 있는 속성을 쓰려면 지금 어느 타입인지 먼저 확인해야 한다. 이걸 타입 가드라고 하고 뒤에서 다룬다

## Intersection (`&`)은 언제 쓰나

이미 있는 타입에 필드를 더 얹고 싶을 때 쓰기 좋다

```ts
type AdminUser = User & { permissions: string[] };
type WithTimestamp = { createdAt: Date; updatedAt: Date };
type AuditableUser = User & WithTimestamp;
```

`AdminUser`가 되려면 `User`에 있는 필드도 다 있어야 하고 `permissions`도 있어야 한다

## 둘이 헷갈릴 때

```ts
interface A { x: number }
interface B { y: string }

type UnionAB = A | B;
// x만 있거나, y만 있거나, 둘 다 있어도 됨
// 타입 가드 없이는 공통 속성만 접근 가능

type InterAB = A & B;
// x와 y 둘 다 있어야 함

const obj: InterAB = { x: 1, y: 'hello' }; // ✅
```

유니온은 하나만 맞아도 되고, 인터섹션은 다 맞아야 한다

## Discriminated Union은 뭔가

유니온에 타입이 여러 개 들어가면 지금 값이 그중 뭔지 알아내야 한다

타입마다 `type`이나 `kind` 같은 이름표를 하나씩 달아 두면 된다. switch로 이름표를 보면 TypeScript가 그 안에서 타입을 알아서 좁혀준다

```ts
type Shape =
  | { type: 'circle'; radius: number }
  | { type: 'square'; side: number }
  | { type: 'rectangle'; width: number; height: number };

function area(shape: Shape): number {
  switch (shape.type) {
    case 'circle':    return Math.PI * shape.radius ** 2;
    case 'square':    return shape.side ** 2;
    case 'rectangle': return shape.width * shape.height;
  }
}
```

JARVIS의 예외 필터도 비슷하게 생겼다. 여기서는 이름표 대신 `instanceof`로 에러 종류를 나눈다

```ts
// apps/server/libs/common/filters/all-exception.filter.ts
if (exception instanceof DomainException) { ... }
if (exception instanceof SystemException) { ... }
if (exception instanceof Prisma.PrismaClientKnownRequestError) { ... }
if (exception instanceof HttpException) { ... }
// unknown error fallback
```

`type` 필드는 없지만 클래스 자체가 이름표 노릇을 한다

## 타입 가드는 어떻게 쓰나

방법이 네 가지 있다. 앞의 세 개는 JavaScript에 원래 있던 문법이다

### typeof

```ts
function format(value: string | number): string {
  if (typeof value === 'string') {
    return value.toUpperCase(); // string으로 좁혀짐
  }
  return value.toFixed(2); // number로 좁혀짐
}
```

### instanceof

```ts
function handleException(e: DomainException | SystemException) {
  if (e instanceof DomainException) {
    // DomainException으로 좁혀짐
  }
}
```

### in

```ts
function process(data: User | AdminUser) {
  if ('permissions' in data) {
    // AdminUser로 좁혀짐
    console.log(data.permissions);
  }
}
```

### 사용자 정의 타입 가드 (`is`)

같은 확인을 여기저기서 하고 있다면 함수로 빼면 된다

그런데 반환 타입을 `boolean`으로 두면 함수 밖에서는 타입이 안 좁혀진다. `e is DomainException`이라고 써야 한다

```ts
// ❌ boolean 반환 — 타입 좁히기 안 됨
function check(e: unknown): boolean {
  return e instanceof DomainException;
}

// ✅ is 반환 — 타입 좁히기 됨
function isDomainException(e: unknown): e is DomainException {
  return e instanceof DomainException;
}

if (isDomainException(e)) {
  // e가 DomainException으로 좁혀짐
}
```

## 빠뜨린 케이스는 어떻게 잡나

유니온에 값을 하나 추가하고 switch 고치는 걸 깜빡하기 쉽다. `never`를 쓰면 이걸 컴파일할 때 잡을 수 있다 (Exhaustive Check)

`never`에는 어떤 값도 넣을 수 없다. switch에서 케이스를 다 처리했으면 `default`까지 올 값이 없으니 `action`은 `never`가 된다

```ts
type Action = 'create' | 'update' | 'delete';

function handle(action: Action): string {
  switch (action) {
    case 'create': return 'created';
    case 'update': return 'updated';
    case 'delete': return 'deleted';
    default:
      const _exhaustive: never = action; // 모든 케이스 처리됨 → action은 never → ✅
      return _exhaustive;
  }
}
```

여기서 `Action`에 `'archive'`만 추가하고 switch는 그대로 두면 `default`에 `'archive'`가 남는다. `never`에 넣을 수 없으니 바로 에러가 난다

```ts
type Action = 'create' | 'update' | 'delete' | 'archive';

// case 'archive' 추가하지 않으면
// default: const _exhaustive: never = action;
// ❌ Type 'archive' is not assignable to type 'never'
```

알림 상태, 에러 코드, 역할별 권한처럼 나중에 값이 늘어날 것 같은 곳에 넣어 두면 좋다

## 주의할 점

**`string & number`는 `never`가 된다**

```ts
// ❌
type Impossible = string & number; // never
```

문자열이면서 숫자인 값은 없으니까

**같은 키인데 타입이 다를 때도 그렇다**

```ts
// ❌
type Result = { x: string } & { x: number }; // { x: never }
```

**유니온이 너무 길어지면 이름표를 달 때다**

```ts
// ❌
type HugeUnion = TypeA | TypeB | TypeC | TypeD | TypeE | TypeF | TypeG;
// → Discriminated Union 패턴으로 정리
```

**`strictNullChecks`는 켜 둬야 한다**

꺼져 있으면 아무 타입에나 `null`과 `undefined`를 넣을 수 있다. `User | null`이라고 써도 확인해 주지 않는다

