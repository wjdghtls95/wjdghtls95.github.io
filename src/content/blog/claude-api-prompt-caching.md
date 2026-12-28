---
title: "Claude 프롬프트 캐싱으로 API 비용 줄이기"
description: "시스템 프롬프트를 매번 새로 계산하지 않고 캐시에서 꺼내 쓰는 방법"
date: "2026-09-20"
tags: ["Claude API"]
qa_done: true
rewritten: true
---

Claude API는 이전 요청을 기억하지 않는다

그래서 매번 시스템 프롬프트와 대화 히스토리를 통째로 다시 보내고, 모델도 처음부터 다시 읽는다

대화가 길어질수록 똑같은 앞부분에 계속 돈을 내게 된다

Prompt Caching은 반복되는 프롬프트 앞부분을 캐시에 저장해두고
다음 호출에서 같은 prefix가 오면 재계산 없이 그대로 읽어온다

캐시에서 읽으면 새로 계산할 때보다 싸고 빠르다

## 어떻게 동작하나

프롬프트 앞부분(시스템 프롬프트, 긴 문서 등)에 `cache_control: {"type": "ephemeral"}`을 마킹하면
그 지점까지가 캐시 경계로 잡힌다

첫 호출에서는 캐시를 새로 생성하고, 같은 prefix로 다시 호출하면 캐시를 읽는다

![다이어그램](/diagrams/claude-api-prompt-caching-1.svg)

공식 문서 기준으로 5분짜리 캐시는 만들 때 일반 입력 가격의 1.25배, 읽을 때 0.1배를 낸다. 읽기 가격은 모델에 따라 더 싸기도 하다
한 번 만들어두고 여러 번 읽어야 이득이다

캐시는 기본 5분 동안 남고, 읽을 때마다 시간이 다시 늘어난다. `"ttl": "1h"`를 같이 적으면 1시간짜리도 쓸 수 있는데, 만들 때 2배를 낸다
그 시간 안에 같은 prefix로 다시 호출해야 히트한다

```python
response = client.messages.create(
    model="claude-opus-4-5",
    max_tokens=1024,
    system=[
        {
            "type": "text",
            "text": "You are an AI assistant tasked with analyzing literary works.",
        },
        {
            "type": "text",
            "text": "<the entire contents of 'Pride and Prejudice'>",
            "cache_control": {"type": "ephemeral"}
        }
    ],
    messages=[{"role": "user", "content": "Analyze the major themes."}],
)
```

`cache_control`을 붙인 블록까지가 캐시 대상이다

시스템 프롬프트 마지막 블록에 붙이면 시스템 전체가 캐시되고
긴 문서나 RAG 컨텍스트 뒤에 붙이면 거기까지만 캐시된다

캐시 효과가 큰 건 시스템 프롬프트처럼 매 요청 동일한 부분, 긴 문서나 RAG 컨텍스트다

이번에 새로 들어온 메시지는 매번 다르니 캐시할 게 없다. 지난 대화는 똑같이 다시 보내니까 마지막 메시지에 `cache_control`을 붙이면 다음 요청에서 거기까지 캐시로 읽는다
프롬프트가 모델마다 정해진 최소 길이보다 짧으면 아예 캐시되지 않는다

## JARVIS에서 실제로 어떻게 썼나

JARVIS AI 추론 서버의 Anthropic 프로바이더에서 시스템 프롬프트를 구성할 때
마지막 블록에 `cache_control`을 붙이는 형태로 캐시를 적용했다

```python
system = [
    {
        "type": "text",
        "text": "당신은 JARVIS입니다...",
        "cache_control": {"type": "ephemeral"}
    }
]
```

캐시가 실제로 히트했는지는 스트리밍 응답의 `message_start` 이벤트에서 확인할 수 있다
`usage` 안에 `cache_read_input_tokens`와 `cache_creation_input_tokens`가 따로 들어온다

```python
elif event_type == "message_start":
    if hasattr(event, "message") and event.message and hasattr(event.message, "usage"):
        usage = event.message.usage
        input_tokens = usage.input_tokens or 0
        cache_read_tokens = usage.cache_read_input_tokens or 0
        cache_creation_tokens = usage.cache_creation_input_tokens or 0

log.info(
    "stream complete",
    provider="anthropic",
    input_tokens=input_tokens,
    output_tokens=output_tokens,
    cache_read_tokens=cache_read_tokens,
    cache_creation_tokens=cache_creation_tokens,
)
```

`cache_read_input_tokens`가 0보다 크면 캐시 히트다
이 값을 로그로 남겨두면 나중에 캐시가 실제로 얼마나 히트하고 있는지 추적할 수 있다

## 캐시가 안 먹는 경우

캐시 prefix가 바뀌면 캐시가 미스난다

시스템 프롬프트 앞에 현재 시각처럼 매번 바뀌는 값을 넣으면
호출할 때마다 prefix 전체가 달라져서 캐시가 아예 안 먹는다

```
❌ f"현재 시각: {now}\n당신은 JARVIS입니다..."
```

이렇게 쓰면 매 요청마다 prefix가 바뀌어서 캐시 생성만 계속 반복된다
동적인 값은 캐시 대상 블록 뒤쪽에 배치해야 앞부분 prefix가 고정된다

프롬프트가 너무 짧아도 소용없다
최소 길이는 모델에 따라 512토큰에서 4096토큰까지 다르다. 이보다 짧으면 `cache_control`을 붙여도 에러 없이 그냥 처리되고, 캐시 토큰 값이 둘 다 0으로 나온다
캐시를 적용하기 전에 대상 프롬프트가 이 기준을 넘는지부터 확인해야 한다
