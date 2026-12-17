---
title: "Pydantic — Python에서 타입 검증을 제대로 하는 법"
description: "BaseModel, Field, field_validator, pydantic-settings로 요청 검증부터 환경변수 파싱까지 한 흐름으로 정리"
date: "2026-11-13"
tags: ["Python"]
qa_done: true
rewritten: true
---

Python은 동적 타입 언어라서 dict를 그대로 쓰면 `KeyError`나 타입 오류가 런타임에야 터진다
`TypedDict`는 타입 힌트만 줄 뿐 실제 값을 검증해주지는 않는다

Pydantic은 이 빈틈을 메운다
스키마를 선언하면 런타임에 검증하고, 직렬화까지 자동으로 해준다
FastAPI와 붙으면 요청과 응답 타입 검증이 그대로 따라온다

## 요청이 검증되는 흐름

```
HTTP Request Body
  → FastAPI
  → Pydantic model_validate
  → 실패: 422 Unprocessable Entity
  → 성공: BaseModel 인스턴스가 핸들러에 전달
  → 비즈니스 로직
  → 응답 BaseModel을 model_dump로 JSON 직렬화
```

검증 실패는 핸들러에 도달하기 전에 422로 끝난다
핸들러 안에서는 이미 검증된 객체만 다루면 된다

## 기본 BaseModel

```python
from pydantic import BaseModel

class Item(BaseModel):
    name: str
    price: float
    is_offer: bool | None = None
```

JARVIS AI의 채팅 요청 스키마는 이렇게 생겼다

```python
class MessageDto(BaseModel):
    role: str   # "user" | "assistant"
    content: str

class UserProfileDto(BaseModel):
    id: str
    name: str
    timezone: str
    plan: str     # "FREE" | "PRO"
    locale: str = "ko"  # 기본값 있는 필드

class ChatStreamRequest(BaseModel):
    user_id: str
    user_message: str
    conversation_history: list[MessageDto]
    user_profile: UserProfileDto
    pending_tool_use: PendingToolUseDto | None = None
    tool_results: list[ToolResultDto] | None = None
```

`str | None = None`은 Python 3.10 이상 문법의 Optional 필드다
`list[MessageDto]` 같은 중첩 모델은 안쪽까지 재귀로 검증된다

## Field로 조건 걸기

```python
class MemorySearchRequest(BaseModel):
    user_id: str = Field(min_length=1)
    query: str = Field(min_length=1)
    top_k: int = Field(default=5, ge=1, le=50)  # 1 이상 50 이하, 기본값 5
```

빈 문자열이나 범위 밖의 `top_k`는 핸들러에 닿기 전에 걸러진다

## field_validator로 커스텀 검증

타입과 범위로 표현이 안 되는 규칙은 `@field_validator`로 직접 쓴다
`memory_id`가 UUID 형식인지 확인하는 예시다

```python
class MemoryIndexRequest(BaseModel):
    memory_id: str

    @field_validator("memory_id")
    @classmethod
    def must_be_uuid(cls, v: str) -> str:
        try:
            _uuid.UUID(v)
        except ValueError:
            raise ValueError("memory_id must be a valid UUID string")
        return v
```

`@classmethod`가 붙는 이유는 검증이 인스턴스가 만들어지기 전 시점에 돌기 때문이다

## Enum으로 허용 값 고정

```python
class MemoryCategory(str, Enum):
    PREFERENCE = "PREFERENCE"
    ROUTINE = "ROUTINE"
    FACT = "FACT"
    EVENT = "EVENT"
    GOAL = "GOAL"

class ExtractedMemory(BaseModel):
    content: str
    category: MemoryCategory  # 목록 밖의 값이 들어오면 422
```

`str`을 같이 상속하면 JSON 직렬화 때 값 문자열("PREFERENCE") 그대로 나간다

## pydantic-settings로 환경변수 파싱

```python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    # 필수 값: 환경변수가 없으면 시작 시 즉시 에러
    anthropic_api_key: str
    openai_api_key: str
    inference_secret: str

    # 기본값이 있는 선택 값
    qdrant_url: str = "http://localhost:6333"
    ai_provider: str = "auto"
    qdrant_score_threshold: float = 0.7
    qdrant_top_k: int = 5
```

`BaseSettings`는 환경변수를 타입에 맞게 변환해준다 (str → int, str → float)
필수 값이 빠져 있으면 서버가 뜨는 시점에 바로 실패하니, 런타임 중간에 터지는 것보다 훨씬 빨리 알 수 있다
설정 객체는 `lru_cache`로 싱글턴으로 쓴다

## NestJS와 FastAPI 사이의 케이스 변환

NestJS는 camelCase, FastAPI 스키마는 snake_case만 쓴다
변환은 NestJS 쪽에서 호출할 때 수동으로 한다

```typescript
body: JSON.stringify({
  user_id: payload.userId,
  user_message: payload.userMessage,
  conversation_history: payload.conversationHistory.map((m) => ({
    role: m.role.toLowerCase(),   // "USER" → "user"
    content: m.content,
  })),
})
```

변환 로직이 NestJS에 모이니 FastAPI 스키마는 snake_case 하나로 깔끔하게 유지된다

## 함정

- `@field_validator`는 반드시 `return v`를 해야 한다 안 하면 필드가 `None`이 된다
- Pydantic v2에서 `dict()`는 deprecated라서 `model_dump()`를 쓴다
- `lru_cache`와 `pydantic-settings`를 같이 쓰면 테스트에서 설정을 바꿀 때 `get_settings.cache_clear()`가 필요하다
- `str | None`이라고만 쓰고 `= None`을 빼면 required 필드로 처리된다
