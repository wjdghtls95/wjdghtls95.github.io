---
title: "enum이랑 as const, 뭐가 다를까"
description: "겉은 비슷한데 컴파일해 보면 다르다. 번들 크기와 역방향 매핑, const enum까지 비교했다"
date: "2026-07-27"
tags: ["TypeScript"]
rewritten: true
---

정해진 값 몇 개를 묶을 때 enum을 써도 되고 as const를 써도 된다. 타입 검사는 둘 다 되는데, 컴파일하고 나면 남는 코드가 다르다

## enum의 컴파일 결과

TypeScript에서 enum을 쓰면 런타임에 실제 JavaScript 객체가 생긴다

```typescript
enum Direction {
  Up = "UP",
  Down = "DOWN",
}
```

컴파일 후:

```javascript
var Direction;
(function (Direction) {
  Direction["Up"] = "UP";
  Direction["Down"] = "DOWN";
})(Direction || (Direction = {}));
```

enum은 타입이면서 값이기도 해서 이 코드가 남는다. 안 쓰는 enum을 지워 줄지는 번들러마다 다르다

## as const의 컴파일 결과

```typescript
const Direction = {
  Up: "UP",
  Down: "DOWN",
} as const;
```

컴파일 후:

```javascript
const Direction = {
  Up: "UP",
  Down: "DOWN",
};
```

`as const`는 TypeScript 전용 키워드다. 런타임엔 평범한 객체고, 사용하지 않으면 번들러가 제거한다

## 타입 추출

as const로 만든 객체에서 유니온 타입을 뽑으려면 한 줄이 필요하다

```typescript
const Direction = {
  Up: "UP",
  Down: "DOWN",
} as const;

type DirectionValue = typeof Direction[keyof typeof Direction];
// "UP" | "DOWN"
```

익숙해지면 자연스럽지만, 처음엔 `typeof Direction[keyof typeof Direction]`이 낯설다. enum은 타입 이름 자체가 유니온 역할을 해서 별도 추출이 필요 없다

## 숫자 enum의 역방향 매핑

숫자 enum에는 특수한 동작이 있다

```typescript
enum Status {
  Active,   // 0
  Inactive, // 1
}

console.log(Status[0]); // "Active"
```

값으로 이름을 역조회할 수 있다. 컴파일 결과를 보면 이유가 명확하다

```javascript
var Status;
(function (Status) {
  Status[Status["Active"] = 0] = "Active";
  Status[Status["Inactive"] = 1] = "Inactive";
})(Status || (Status = {}));
```

양방향 매핑이라 남는 코드가 더 길다. 문자열 enum은 역방향 매핑이 없다

## const enum은 왜 잘 안 쓰나

`const enum`이라는 변형도 있다. 컴파일 타임에 값을 직접 인라이닝하고 런타임 객체를 생성하지 않는다

```typescript
const enum Direction {
  Up = "UP",
  Down = "DOWN",
}

const d = Direction.Up;
```

컴파일 후:

```javascript
const d = "UP"; // enum 객체 자체는 사라짐
```

남는 코드가 없어서 좋아 보이지만, 파일을 하나씩 따로 변환하는 도구에서는 다른 파일에 있는 값을 못 읽는다. 라이브러리가 내보낸 `const enum`은 `isolatedModules`를 켜면 쓸 수 없어서 피하는 편이 낫다

## 실제로 뭘 쓸 것인가

대부분의 경우 `as const`가 낫다

```typescript
// ❌ 이 정도 상황에서 enum은 번들 비용이 아깝다
enum Theme {
  Light = "light",
  Dark = "dark",
}

// ✅ 같은 타입 안전성, 더 가벼운 번들
const Theme = {
  Light: "light",
  Dark: "dark",
} as const;

type Theme = typeof Theme[keyof typeof Theme];
```

enum은 이럴 때 쓴다
- 숫자 enum의 역방향 매핑이 실제로 필요한 레거시 코드
- enum 타입을 요구하는 외부 라이브러리와 연동

