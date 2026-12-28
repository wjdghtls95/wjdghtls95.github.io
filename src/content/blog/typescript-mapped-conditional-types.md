---
title: "타입으로 타입을 만드는 Mapped, Conditional Types"
description: "JARVIS 기억은 단계마다 할 수 있는 작업이 다르다. 잘못된 조합을 컴파일에서 막은 방법"
date: "2026-08-11"
tags: ["TypeScript"]
qa_done: true
---

JARVIS는 기억을 세 단계로 나눠서 저장하는데, 단계마다 할 수 있는 작업이 다르다

- `CORE`: 핀으로 고정한 기억
- `SEARCHABLE`: 평소에 검색되는 기억
- `ARCHIVED`: 읽기 전용

if문으로 막자니 어디선가 빠뜨릴 것 같고, 타입으로 막자니 비슷한 정의가 자꾸 늘어났다

그래서 타입을 직접 쓰지 않고 계산해서 만드는 Mapped Types와 Conditional Types를 썼다. 잘못 섞으면 컴파일할 때 걸린다

## 왜 이 기술이 필요한가

`User`를 수정하는 DTO를 만든다고 하면 보통 이렇게 시작한다

```ts
interface UpdateUserDto {
  name?: string
  timezone?: string
  locale?: string
}
```

이러면 `User`가 바뀔 때마다 DTO도 같이 고쳐야 한다. 깜빡해도 아무 에러가 안 나서 나중에야 알게 된다

```ts
type UpdateUserDto = Partial<Pick<User, 'name' | 'timezone' | 'locale'>>
```

위에 쓴 인터페이스가 이 한 줄이면 된다. `User`에서 `locale`이 없어지면 여기서 바로 에러가 난다

`Partial`이랑 `Pick`이 이렇게 할 수 있는 건 안에서 Mapped Types를 쓰기 때문이다

## Mapped Types는 어떻게 동작하나

### 기본 문법

```ts
{ [K in keyof T]: T[K] }
```

타입에 쓰는 for문이라고 보면 된다. `keyof T`로 키를 전부 꺼내서 하나씩 돌면서 새 타입을 만든다

```ts
type Copy<T> = {
  [K in keyof T]: T[K]
}
// Copy<User> === User — 구조 그대로 복사
```

`Partial`이나 `Readonly`도 여기에 조금 더 붙인 것이다

### `?`와 `readonly`를 붙이고 떼기

앞에 `-`를 붙이면 떼어낸다

```ts
type MyPartial<T>  = { [K in keyof T]?: T[K] }         // optional 추가
type MyRequired<T> = { [K in keyof T]-?: T[K] }        // optional 제거
type MyReadonly<T> = { readonly [K in keyof T]: T[K] }  // readonly 추가
type Mutable<T>    = { -readonly [K in keyof T]: T[K] } // readonly 제거
```

`-?`가 낯설어 보이는데 TypeScript에 들어 있는 `Required<T>`도 이렇게 생겼다

### `as`로 키 이름 바꾸기

TypeScript 4.1부터는 키 이름도 바꿀 수 있다

```ts
type Getters<T> = {
  [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K]
}

interface User {
  id: string
  name: string
}

type UserGetters = Getters<User>
// { getId: () => string; getName: () => string }
```

`string & K`는 왜 있냐면, 키가 `symbol`일 수도 있는데 `Capitalize`는 문자열만 받아서 그렇다

`as never`라고 쓰면 그 키는 결과에서 빠진다

### 자주 쓰던 유틸리티 타입도 이걸로 만들어졌다

```ts
type Partial<T>                 = { [K in keyof T]?: T[K] }
type Required<T>                = { [K in keyof T]-?: T[K] }
type Readonly<T>                = { readonly [K in keyof T]: T[K] }
type Pick<T, K extends keyof T> = { [P in K]: T[P] }
type Record<K extends keyof any, T> = { [P in K]: T }
```

`Omit`은 `Exclude`까지 있어야 한다

```ts
type Omit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>
```

`Exclude`는 이제 볼 Conditional Types로 만들어졌다

## Conditional Types는 어떻게 동작하나

### 기본 문법

```ts
T extends U ? X : Y
```

타입에 쓰는 삼항 연산자다. T를 U에 넣을 수 있으면 X, 아니면 Y

```ts
type IsString<T> = T extends string ? true : false

type A = IsString<string>    // true
type B = IsString<number>    // false
type C = IsString<'hello'>   // true — string literal은 string의 서브타입
```

### 유니온을 넣으면 하나씩 따로 계산한다

```ts
type ToArray<T> = T extends unknown ? T[] : never

type A = ToArray<string | number>
// = ToArray<string> | ToArray<number>
// = string[] | number[]
```

통째로 계산하고 싶으면 대괄호로 감싼다

```ts
type NoDistribute<T> = [T] extends [unknown] ? T[] : never

type B = NoDistribute<string | number>  // (string | number)[]
```

### infer로 안쪽 타입 꺼내기

`Promise<string>`에서 `string`만 꺼내고 싶을 때 쓴다

```ts
// Promise 내부 타입 추출
type Unwrap<T> = T extends Promise<infer U> ? U : T

type A = Unwrap<Promise<string>>  // string
type B = Unwrap<number>           // number

// 함수 반환 타입 추출 (ReturnType 내부 구현)
type MyReturnType<T> = T extends (...args: any[]) => infer R ? R : never

// 배열 요소 타입 추출
type ElementType<T> = T extends (infer U)[] ? U : never
type C = ElementType<User[]>  // User
```

`infer`는 `extends` 절 안에서만 쓸 수 있다

## 둘을 같이 쓰면 뭐가 되나

### 원하는 타입의 키만 고르기

`User`에서 값이 문자열인 키만 뽑고 싶다고 해 보자

```ts
type KeysOfType<T, U> = {
  [K in keyof T]: T[K] extends U ? K : never
}[keyof T]

interface User {
  id: string
  name: string
  age: number
  isActive: boolean
}

type StringKeys = KeysOfType<User, string>   // 'id' | 'name'
type BoolKeys   = KeysOfType<User, boolean>  // 'isActive'
```

조건에 맞는 키에는 자기 이름을, 아닌 키에는 `never`를 넣는다. 마지막에 `[keyof T]`로 값을 꺼내면 `never`는 유니온에서 사라지고 이름만 남는다

### 서비스가 돌려주는 타입 가져다 쓰기

```ts
// 서비스 메서드 반환 타입을 별도로 정의하지 않고 추론
type UserResult = Awaited<ReturnType<typeof UserService.prototype.updateUser>>
// → User

type AuthResult = Awaited<ReturnType<typeof AuthService.prototype.rotateRefreshToken>>
// → TokenPair
```

서비스 쪽 반환 타입이 바뀌면 여기도 같이 바뀐다

## JARVIS에서는 어떻게 썼나

### 단계마다 할 수 있는 작업 적어 두기

```ts
// Prisma schema에서 가져온 enum
type MemoryTier = 'CORE' | 'SEARCHABLE' | 'ARCHIVED'
```

`CORE`는 이미 핀이 꽂혀 있으니 푸는 것만 되고, `SEARCHABLE`은 핀을 꽂을 수 있고, `ARCHIVED`는 아무것도 못 고친다. `Record`로 적으면 이렇다

```ts
type TierPermissions = Record<MemoryTier, {
  canPin: boolean
  canUpdate: boolean
  canDelete: boolean
}>

const TIER_PERMISSIONS: TierPermissions = {
  CORE:       { canPin: false, canUpdate: true,  canDelete: true  },
  SEARCHABLE: { canPin: true,  canUpdate: true,  canDelete: true  },
  ARCHIVED:   { canPin: false, canUpdate: false, canDelete: false },
}
```

`Record`를 쓰면 세 단계를 다 적어야 한다. 나중에 단계를 하나 늘리고 여기를 안 고치면 컴파일이 안 된다

### 응답의 tier를 하나로 좁히기

`pinMemory`를 부르고 나면 tier는 무조건 `CORE`다. `unpinMemory`는 무조건 `SEARCHABLE`이고. 이것도 타입으로 쓸 수 있다

```ts
type MemoryWithTier<T extends MemoryTier> = Omit<Memory, 'tier'> & { tier: T }

// pinMemory → tier가 'CORE'로 고정된 Memory
type PinnedMemory = MemoryWithTier<'CORE'>

// unpinMemory → tier가 'SEARCHABLE'로 고정된 Memory
type UnpinnedMemory = MemoryWithTier<'SEARCHABLE'>
```

다만 지금 서비스 코드에는 안 넣었고 Prisma의 `Memory`를 그대로 돌려준다. 응답 DTO에서 tier를 좁혀야 할 때 쓸 만한 방법이다

### ARCHIVED는 읽기 전용으로 내보내기

```ts
type WritableMemoryFields = KeysOfType<Memory, string | number>  // 수정 가능한 필드만
type ArchivedMemoryResponse = Readonly<Pick<Memory, 'id' | 'content' | 'createdAt' | 'tier'>>
```

`Readonly`로 감쌌으니 받은 쪽에서 값을 바꾸려고 하면 타입 에러가 난다

### 서비스 코드

핀은 10개까지만 꽂을 수 있다. 그 확인은 트랜잭션 안(`pinMemoryInTx`)에서 한다

```ts
async pinMemory(userId: string, id: string): Promise<Memory> {
  const before = await this.memoryRepository.findOneByUserIdAndId(userId, id)

  if (!before) throw new DomainException(DOMAIN_ERRORS.MEMORY_NOT_FOUND)

  // 이미 CORE면 early return — 불필요한 트랜잭션 없음
  if (before.tier === 'CORE') return before

  const updated = await this.pinMemoryInTx(userId, id)

  // Qdrant sync는 best-effort — 실패해도 DB 상태가 정답
  await this.warnService.guard(
    this.inferenceClient.updateMemoryTier(id, 'CORE'),
    SERVICE_WARN_ERRORS.MEMORY_TIER_SYNC_FAILED,
  )

  return updated
}
```

여기서 `'CORE'`를 `'CROE'`라고 잘못 쳐도 컴파일할 때 걸린다. Prisma가 만든 `Memory` 타입의 `tier`가 그냥 문자열이 아니라 `MemoryTier`라서 그렇다

## 쓰다가 헷갈리는 것들

**`keyof`와 `Object.keys()`는 다르다**

`keyof T`는 컴파일할 때만 있고 실행할 때는 없다. `Object.keys(obj)`는 실행할 때 키를 꺼내 주는데 타입이 그냥 `string[]`이다. 타입에 없는 키가 섞여 있어도 알려주지 않는다

**원래 있던 `readonly`가 남을 때가 있고 아닐 때가 있다**

`keyof T`로 돌면 원본의 `readonly`와 `?`가 그대로 따라온다 (동형, Homomorphic). 키를 따로 받아서 돌면 안 따라온다

```ts
// 동형 — User의 readonly 필드가 있으면 유지됨
type MyPartial<T> = { [K in keyof T]?: T[K] }

// 비동형 — 새 타입 생성, 원본 수정자 없음
type MyRecord<K extends string, V> = { [P in K]: V }
```

**`never`를 넣으면 `never`가 나온다**

유니온을 하나씩 따로 계산하는 건 제네릭 `T`로 받았을 때만 그렇다. `never`는 비어 있는 유니온이라 계산할 게 없어서 그대로 `never`가 나온다. 이게 싫으면 앞에서처럼 `[T] extends [U]`로 감싼다

**자기를 다시 부르는 타입은 깊이 제한이 있다**

`Awaited<T>`처럼 자기를 다시 부르는 타입은 너무 깊어지면 컴파일러가 멈춘다. `Promise`를 그렇게까지 겹쳐 쓸 일은 거의 없어서 만나기는 어렵다

**너무 겹쳐 쓰면 못 읽는다**

```ts
// ❌ 3단계 — 설명 없이 읽기 어려움
type T = Readonly<Partial<Pick<Omit<User, 'id'>, 'name' | 'timezone'>>>

// ✅ 중간 타입으로 쪼개기
type EditableFields = Pick<Omit<User, 'id'>, 'name' | 'timezone'>
type UpdateUserDto  = Partial<EditableFields>
```

두 겹이 넘어가면 중간에 이름을 하나 붙이는 게 낫다
