---
title: "LLM을 쓰려면 알아야 하는 토큰, 컨텍스트, temperature"
description: "긴 대화는 왜 끊기고 비용은 왜 갑자기 뛸까. JARVIS 설정값을 놓고 하나씩 봤다"
date: "2026-09-18"
tags: ["LLM"]
qa_done: true
rewritten: true
---

LLM API는 잘 몰라도 일단 쓸 수 있다

그러다 막히는 때가 온다

긴 대화가 갑자기 에러로 끊기거나, 비용이 어느 순간 확 올라간다
토큰, 컨텍스트, temperature를 모르면 설정값을 봐도 왜 그런지 모른다

하나씩 보고, JARVIS에서는 값을 어떻게 잡았는지도 같이 적었다

## 다음에 올 토큰을 맞히는 것

글을 토큰으로 자르고, 다음에 올 토큰을 하나씩 맞혀 가면서 글을 쓴다
한 번에 볼 수 있는 양(컨텍스트 윈도우)이 정해져 있고, 그 안에 있는 것만 안다

![다이어그램](/diagrams/llm-basics-1.svg)

---

### 토큰이란

- 모델은 글을 토큰이라는 작은 조각으로 잘라서 읽는다
- 글자 수와 토큰 수는 다르다. 영어 단어 하나는 대략 1~2토큰이고 한국어는 더 많이 쓴다
- "안녕하세요"는 대략 4~6토큰
- 돈은 입력과 출력을 따로 계산한다. 토큰 하나 값은 출력이 더 비싸다

공식 SDK로 토큰 수를 직접 셀 수도 있다

```python
import anthropic
client = anthropic.Anthropic()
response = client.messages.count_tokens(
    model="claude-opus-4-5",
    messages=[{"role": "user", "content": "Hello, Claude"}]
)
print(response.input_tokens)  # 10
```

JARVIS는 토큰을 직접 세지는 않고, 답을 최대 얼마나 쓸지(max_tokens)만 나눠서 정했다

```python
claude_chat_model: str = "claude-opus-4-5"
chat_max_tokens: int = 4096
claude_extraction_model: str = "claude-haiku-4-5-20251001"
extraction_max_tokens: int = 1024
```

채팅은 4096, 메모리 추출은 1024로 다르게 잡았다
모델도 채팅은 opus, 추출은 haiku로 나눴다. 간단한 일에 비싼 모델을 쓸 필요가 없어서다

### 컨텍스트 윈도우

- 모델이 한 번에 볼 수 있는 토큰 수다
- Claude API는 넘친 만큼 알아서 잘라 주지 않는다. 너무 길면 `prompt is too long` 에러(400)가 난다. 오래된 대화를 빼거나 요약하는 건 직접 해야 한다
- claude-opus-4-5는 200K 토큰 컨텍스트를 지원한다
- 대화가 길어질수록 입력이 늘어나서 비싸지고 느려진다

JARVIS는 최근 메시지 20개만 보낸다

```typescript
const HISTORY_LIMIT = 20;
// 현재 유저 메시지를 저장하기 전에 히스토리를 먼저 조회 — context에 중복 포함 방지
const history = await this.messageRepository.findHistoryForInference(
    conversationId,
    HISTORY_LIMIT,
);
```

그보다 오래된 이야기는 저장해 둔 기억에서 찾아온다(RAG)
대화를 통째로 안 보내도 앞에서 한 얘기를 이어 갈 수 있다

### 읽는 건 빠르고 쓰는 건 느리다

- 입력은 한꺼번에 읽어서 빠르다 (Prefill)
- 답은 토큰을 하나씩 만들어서 느리다 (Decode)
- 스트리밍할 때 글자가 조금씩 나오는 것도 하나씩 만들기 때문이다
- 긴 시스템 프롬프트는 [캐싱](/blog/claude-api-prompt-caching)하면 읽는 값을 줄일 수 있다

### temperature와 top_p

- temperature는 답을 얼마나 다양하게 할지 정한다. 0이면 거의 같은 답이 나오고, 커질수록 다양해진다
- top_p는 가능성이 높은 토큰부터 어디까지 후보로 둘지 정한다. 보통 둘 중 하나만 만진다
- JARVIS는 temperature와 top_p를 따로 설정하지 않고 기본값을 쓴다

공식 예제는 temperature를 직접 적는다

```python
response = client.messages.create(
    model="claude-opus-4-5",
    max_tokens=1024,
    temperature=0.7,   # 0~1, 높을수록 창의적
    messages=[{"role": "user", "content": "시 한 편 써줘"}]
)
```

JARVIS 채팅 호출은 temperature를 지정하지 않는다

```python
kwargs = dict(
    model=self._cfg.claude_chat_model,
    max_tokens=self._cfg.chat_max_tokens,
    system=system,
    messages=messages,
)
# temperature 미설정 — 기본값(1.0) 사용
```

대화는 매번 똑같이 답하면 어색해서 기본값을 그대로 쓴다
반대로 기억 추출처럼 정해진 모양으로 답을 받아야 하면 0이 낫다

## JARVIS에서는 이렇게 잡았다

- 채팅은 opus에 max_tokens 4096, 기억 추출은 haiku에 1024
- 채팅의 temperature는 기본값(1.0)
- 메시지는 최근 20개만 보내고 나머지는 기억에서 찾기

## 답이 중간에 잘렸다면

max_tokens는 여기까지만 쓰라는 뜻이다. 답이 안 끝났어도 거기서 잘린다

기억을 추출하다가 `stop_reason`이 `max_tokens`로 나오면 중간에 잘린 것이다. 그대로 저장하면 안 된다

```
❌ stop_reason 체크 없이 추출 결과를 그대로 저장
✅ stop_reason == "max_tokens"면 ExtractionError로 처리하고 재시도하거나 버림
```

같은 내용이라도 한국어가 토큰을 더 먹는다
JARVIS 채팅을 4096으로 넉넉하게 잡은 것도 그래서다
