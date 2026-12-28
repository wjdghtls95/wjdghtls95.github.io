---
title: "AI의 기억을 세 단계로 나눈 이유"
description: "고정해 둔 기억이 RAG 검색에서 밀렸다. CORE, SEARCHABLE, ARCHIVED로 나눠서 해결한 과정"
date: "2026-08-14"
tags: ["Project", "RAG", "Qdrant"]
project: "jarvis"
phase: "memory"
qa_done: true
---

AI를 쓰다 보면 전에 한 얘기를 잊어버리거나 잘못 기억할 때가 있다

JARVIS는 질문이 오면 비슷한 기억을 찾아서(RAG) Claude에게 넘긴다. 그래서 똑같은 문제가 있었다

기억이 쌓이면 비슷한 정도로만 순위를 매긴다. 그러다 보면 꼭 알아야 할 정보도 순위에서 밀려 Claude에게 안 넘어간다

그래서 기억을 세 단계로 나눴다

## 세 단계로 나눈 기준

**CORE**: 사용자가 직접 고정한 기억. 10개까지 된다. 검색하지 않고 항상 Claude에게 넘긴다

**SEARCHABLE**: 대화하다가 자동으로 저장된 기억. 질문과 관련 있는 것만 찾아서 넘긴다

**ARCHIVED**: 30일 넘게 안 쓴 기억. 검색에서 아예 뺀다

## CORE는 검색하지 않는다

처음엔 CORE도 RAG로 검색하면 되지 않을까 생각했다

근데 유사도 검색은 질문과 얼마나 비슷한지로 순위를 매긴다. "오늘 점심 뭐 먹을까?"라는 질문에 "사용자 이름: 홍길동"이 높은 점수를 받을 이유가 없다

그래서 CORE는 검색하지 않고 시스템 프롬프트 맨 위에 바로 넣는다

```python
def build_messages(request):
    # CORE는 RAG 점수 무관하게 항상 맨 앞에
    if request.core_memories:
        system = "핵심 기억:\n" + format_cores(request.core_memories) + "\n\n" + system
    # SEARCHABLE은 RAG 결과
    if request.memories:
        system += "\n관련 기억:\n" + format_memories(request.memories)
```

CORE가 먼저 들어가고 RAG 결과가 그 뒤에 붙는다. 그래서 Claude는 어떤 질문을 받아도 CORE는 알고 있다

## 오래된 기억은 아예 뺀다

30일 동안 한 번도 안 쓴 메모리도 검색에는 걸린다

그러면 예전에 살던 집 주소가 지금 질문의 답으로 올라올 수 있다. 쓰는 사람한테는 AI가 엉뚱한 걸 기억하는 것처럼 보인다

Qdrant에서 찾을 때 `must_not` 필터로 ARCHIVED를 뺐다

```python
must_not = [FieldCondition(key="tier", match=MatchValue(value="ARCHIVED"))]
```

기억 목록에서 검색할 때도, 채팅할 때도 같은 필터를 쓴다

## 만든 순서

앞 단계가 있어야 다음 단계를 만들 수 있어서 이 순서로 갔다

1. 검색 점수 개선: relevance 0.6 + recency 0.2 + importance 0.2
2. DB 스키마: `MemoryTier` enum + `tier` 컬럼 + composite index
3. 핀/언핀 API: CORE 최대 10개 제한 포함
4. CORE 주입: `streamMessage()`에서 `findCoreByUserId()` 호출
5. Qdrant 동기화: tier를 벡터 payload에 저장
6. UI: 메모리 목록에 CORE 섹션 + 핀 버튼
7. 자동 아카이브: BullMQ로 매일 자정 30일 초과 메모리 아카이브

## DB만 바꾸면 소용없다

기억은 DB와 Qdrant 두 군데에 있다. 둘을 같이 안 바꾸면 필터를 걸어도 소용이 없다

NestJS에서 `tier: ARCHIVED`로 업데이트해도 Qdrant payload에 반영이 안 되면, 다음 검색에서 ARCHIVED가 그대로 나온다. 5번을 빼먹고 7번을 만들었으면 아카이브를 해도 아무 소용이 없었을 것이다

`MemoryArchiveProcessor`에서 처음에 `skip/take` 방식으로 페이지네이션을 짰다가 코드리뷰에서 `cursor` 방식으로 바꿨다. skip/take는 배치 중간에 새 데이터가 추가되면 같은 항목을 두 번 처리할 수 있다

---

참고: MemGPT (Packer et al., 2023). working memory와 long-term storage를 분리한 아이디어를 참고했다
