---
title: "Claude API 스트리밍, SDK에서 브라우저까지 따라가 보기"
description: "SDK가 보내는 이벤트를 FastAPI에서 왜 다시 포장하는지, 브라우저에서는 어떻게 읽는지"
date: "2026-08-29"
tags: ["Claude API", "Python", "프론트엔드"]
qa_done: true
rewritten: true
phase: "chat"
project: "jarvis"
---

Claude가 답을 다 쓰는 데는 몇 초에서 몇십 초가 걸린다

다 쓸 때까지 기다리면 그동안 화면은 멈춰 있다

스트리밍을 켜면 토큰이 만들어지는 대로 이벤트로 받아볼 수 있다

응답은 SSE(Server-Sent Events)로 온다

그 안에 어떤 이벤트가 들어 있고, 받아서 어떻게 처리했는지 적어둔다

## SDK가 보내는 이벤트 구조

Claude SDK를 스트리밍 모드로 호출하면, 응답은 하나의 텍스트 덩어리가 아니라 여러 이벤트로 쪼개져서 온다

```
event: message_start
data: {"type":"message_start","message":{"id":"msg_...","usage":{"input_tokens":10,...}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"안녕"}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":20}}
```

이벤트는 크게 세 층으로 나뉜다

- `message_start` / `message_delta`: 메시지 메타데이터, 토큰 사용량 포함
- `content_block_start` / `content_block_stop`: 블록 하나의 시작과 끝
- `content_block_delta`: 블록 내용의 증분, 텍스트는 `text_delta`, Tool Use는 `input_json_delta`

텍스트와 Tool Use는 같은 이벤트로 오고 delta 타입만 다르다

## FastAPI에서 이벤트를 다시 포장하는 이유

SDK가 주는 이벤트를 그대로 흘려보내도 되지만, JARVIS는 FastAPI 레이어에서 한 번 더 손을 댄다

내부적으로는 `text_delta`와 `tool_use` 두 종류로만 단순화해서 다시 yield한다

```python
async with claude.messages.stream(**kwargs) as stream:
    async for event in stream:
        event_type = event.type

        if event_type == "content_block_start":
            block = event.content_block
            if block.type == "tool_use":
                is_tool_block = True
                current_tool_id = block.id
                current_tool_name = block.name
            else:
                is_tool_block = False

        elif event_type == "content_block_delta":
            delta = event.delta
            if is_tool_block and delta.type == "input_json_delta":
                current_tool_input += delta.partial_json
            elif not is_tool_block and delta.type == "text_delta":
                yield f"data: {json.dumps({'type': 'text_delta', 'text': delta.text})}\n\n"

        elif event_type == "content_block_stop":
            if is_tool_block and current_tool_id:
                parsed_input = json.loads(current_tool_input) if current_tool_input else {}
                yield f"data: {json.dumps({'type': 'tool_use', 'id': current_tool_id, 'name': current_tool_name, 'input': parsed_input})}\n\n"
```

Tool Use의 input은 `input_json_delta`로 조각조각 나눠서 온다

조각난 상태에서는 완전한 JSON이 아니라서 파싱이 안 된다

그래서 `content_block_delta` 단계에서는 문자열로 이어붙이기만 하고, 블록이 끝났다는 신호인 `content_block_stop`에서 한 번에 파싱한다

중간에 파싱을 시도하면 매번 에러가 난다

## NestJS를 지나 브라우저까지

여기서부터는 NestJS가 이 SSE 프레임을 그대로 릴레이해서 브라우저에 전달하는데, 그 부분은 이전 글에서 다뤘다

여기서는 브라우저가 스트림을 받는 부분만 본다

브라우저 표준은 `EventSource`다

```javascript
❌ 브라우저 표준 — EventSource
const evtSource = new EventSource('/sse')
evtSource.onmessage = (event) => { console.log(event.data) }
```

JARVIS는 이걸 안 쓰고 `fetch` + `ReadableStream` 조합을 쓴다

- `EventSource`는 GET 요청만 가능, 메시지 전송은 POST라 애초에 안 맞음
- `EventSource`는 커스텀 헤더를 못 붙임, JWT를 `Authorization` 헤더로 보내야 하는데 방법이 없음

```typescript
✅ JARVIS 실제 방식 — fetch + ReadableStream
const res = await fetch(`${API_URL}/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAccessToken() ?? ''}`,
    },
    body: JSON.stringify({ content }),
})

const reader = res.body.getReader()
const decoder = new TextDecoder()

while (!isDone) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    const result = processLines(lines, accumulated, setStreamingContent, (slots) =>
        setSlotSuggestion({ slots }),
    )
    accumulated = result.accumulated
    isDone = result.isDone
}
```

`EventSource`가 편한 이유는 재연결이나 파싱을 브라우저가 대신 해주기 때문인데, POST와 커스텀 헤더가 막히는 순간 쓸 이유가 없어진다

## 조심할 것

- Tool Use의 `input_json_delta`는 완성된 JSON이 아니다, `content_block_stop` 전까지는 문자열로만 누적하고 파싱을 미뤄야 한다
- `text_delta`와 `input_json_delta`는 같은 `content_block_delta` 이벤트 타입 안에 있다, `is_tool_block` 플래그로 분기하지 않으면 텍스트와 Tool 입력이 섞인다
- `EventSource`는 GET + 헤더 제한 때문에 인증이 필요한 스트리밍 API에는 애초에 못 쓴다, `fetch` + `ReadableStream`으로 직접 파싱해야 한다

