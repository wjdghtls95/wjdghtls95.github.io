---
title: "Claude가 내 함수를 부르게 하는 Tool Use"
description: "LLM은 텍스트만 만들 수 있다. 캘린더나 DB를 조회하게 하려면 뭘 해 줘야 하는지"
date: "2026-09-19"
tags: ["Claude API", "Python"]
qa_done: true
rewritten: true
---

## 모델은 글만 쓸 수 있다

캘린더를 열어보거나 DB를 조회하는 건 직접 못 한다

대신 Tool Use를 쓰면 "이 함수를 실행해달라"고 서버에 부탁할 수 있다
서버가 함수를 실행해서 결과를 돌려주면, 모델은 그걸 보고 답을 쓴다

JARVIS AI에서는 `get_free_slots` 툴로 캘린더 빈 시간을 조회하는 데 쓴다

## 모델을 두 번 부른다

첫 번째(Round 1)에는 모델이 답 대신 "이 함수를 불러 줘"라고 한다
서버가 그 함수를 실행한다
두 번째(Round 2)에 결과를 `tool_result`로 넣어 보내면 모델이 그걸 보고 답을 쓴다

### 어떤 함수가 있는지 알려준다

JSON Schema 형식으로 함수 스펙을 정의한다
`name`, `description`, `input_schema`가 필수고, Claude는 description을 보고 언제 이 툴을 써야 하는지 판단한다

```python
GET_FREE_SLOTS_TOOL: dict = {
    "name": "get_free_slots",
    "description": "사용자의 캘린더에서 가능한 빈 시간대를 조회합니다. 일정 조율이나 미팅 시간 제안이 필요할 때 사용합니다.",
    "input_schema": {
        "type": "object",
        "properties": {
            "from": {
                "type": "string",
                "description": "조회 시작일 (ISO 8601, e.g. 2026-06-24)",
            },
            "to": {
                "type": "string",
                "description": "조회 종료일 (ISO 8601, e.g. 2026-06-30)",
            },
        },
        "required": ["from", "to"],
    },
}
```

### Round 1에서 tool_use 이벤트를 받는다

Claude가 툴을 선택하면 `content_block_start`에서 `tool_use` 타입 블록이 시작된다
input은 `input_json_delta`로 조각조각 오다가 `content_block_stop`에서 완성된다

이때 `tool_use_id`도 같이 온다
결과를 돌려줄 때 이 id를 그대로 넣어야 한다. Claude는 이걸 보고 어느 요청의 결과인지 안다

```python
elif event_type == "content_block_stop":
    if is_tool_block and current_tool_id and current_tool_name:
        parsed_input = json.loads(current_tool_input) if current_tool_input else {}
        yield (
            f"data: {json.dumps({'type': 'tool_use', 'id': current_tool_id, 'name': current_tool_name, 'input': parsed_input})}\n\n"
        )
        is_tool_block = False
        current_tool_id = None
        current_tool_name = None
        current_tool_input = ""
```

NestJS 쪽에서는 이 이벤트를 받으면 스트림을 멈추고 tool_use 정보를 저장해둔다

```typescript
// message.service.ts :: streamMessage()
let toolUseEvent: PendingToolUse | null = null;

for await (const chunk of this.inferenceClient.streamChat(basePayload)) {
    const parsed = JSON.parse(jsonStr);

    if (parsed.type === 'tool_use' && typeof parsed.id === 'string') {
        toolUseEvent = {
            id: parsed.id,
            name: parsed.name,
            input: (parsed.input ?? {}) as Record<string, unknown>,
        };
        break;
    }

    if (typeof textContent === 'string') accumulatedText += textContent;
    yield chunk;
}
```

### 서버가 함수를 실행한다

`MessageService`가 함수 이름을 보고 맞는 서비스를 부른다
지금은 `get_free_slots` 하나뿐이라 캘린더 서비스만 호출한다

```typescript
if (toolUseEvent) {
    const slots = await this.handleGetFreeSlots(user.id, toolUseEvent);
    const top3 = selectTop3Slots(slots);

    const slotEvent = JSON.stringify({ type: 'slot_suggestion', slots: top3 });
    yield `data: ${slotEvent}\n\n`;

    for await (const chunk of this.inferenceClient.streamChat({
        ...basePayload,
        pendingToolUse: toolUseEvent,
        toolResults: [{ toolUseId: toolUseEvent.id, content: JSON.stringify(top3) }],
    })) { ... }
}
```

`slot_suggestion`은 Claude가 보낸 게 아니다. NestJS가 빈 시간을 찾은 뒤 직접 끼워 넣은 이벤트다
Claude의 답과 섞여서 오기 때문에 웹(`useChat.ts`)에서 `type`을 보고 따로 처리한다

### Round 2에 tool_result를 넣어 보낸다

`tool_result` 블록으로 함수 실행 결과를 messages에 추가한다

```python
messages = [
    {"role": "user", "content": "언제 시간 돼?"},
    {"role": "assistant", "content": [{"type": "tool_use", "id": "toolu_xxx", "name": "get_free_slots", "input": {...}}]},
    {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_xxx", "content": "[{...slots...}]"}]},
]
```

JARVIS AI 코드에서는 이 구조를 함수로 만들어서 쓴다

```python
def _build_round2_messages(base_messages, pending_tool_use, tool_results) -> list[dict]:
    messages = list(base_messages)

    tool_use_block = {
        "type": "tool_use",
        "id": pending_tool_use.id,
        "name": pending_tool_use.name,
        "input": pending_tool_use.input,
    }
    messages.append({"role": "assistant", "content": [tool_use_block]})

    tool_result_blocks = [
        {
            "type": "tool_result",
            "tool_use_id": tr.tool_use_id,
            "content": tr.content,
        }
        for tr in tool_results
    ]
    messages.append({"role": "user", "content": tool_result_blocks})

    return messages
```

Round 2에서는 `tools = None if is_round2 else [GET_FREE_SLOTS_TOOL]`로 툴을 꺼둔다

## 막혔던 것

`tool_use_id`가 다르면 API가 에러를 돌려준다
Round 1에서 받은 id를 새로 만들지 말고 그대로 넘기면 된다

Round 2에서 tools를 안 지우면 답 대신 함수를 또 부를 수 있다
JARVIS는 두 번까지만 부르게 만들어서, 이러면 답이 비어 버린다
그래서 Round 2에서는 꼭 빼고 보낸다
