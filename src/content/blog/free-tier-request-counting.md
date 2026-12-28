---
title: "요청은 25,000건인데 무료 한도가 먼저 찼다면"
description: "Cloudflare Workers와 Durable Objects는 한도를 따로 센다. 어디서 세고 언제 경고할지 정한 기준"
date: "2026-12-26"
tags: ["인프라"]
qa_done: true
rewritten: true
---

무료 플랜은 한도를 넘으면 요금이 더 나오는 게 아니라 서비스가 멈춘다
그래서 지금 몇 건을 썼는지 스스로 세고, 멈추기 전에 알 수 있게 만드는 것도 운영에 들어간다

Cloudflare Workers와 Durable Objects로 만든 승인 서버를 예로 정리했다

## 한도는 하나가 아니다

2026년 12월 공식 문서 기준으로 무료 플랜의 하루 한도는 이렇다

| | 하루 한도 |
|---|---|
| Workers 요청 | 100,000건 |
| Durable Objects 요청 | 100,000건 |
| Durable Objects 쓰기 | 100,000줄 |
| Durable Objects 읽기 | 5,000,000줄 |

모두 UTC 자정, 한국 시간으로 오전 9시에 새로 시작한다

숫자가 같아서 헷갈리기 쉬운데 Workers와 Durable Objects는 따로 센다
요청 한 건을 처리하면서 Durable Object를 네 번 부르면 이렇게 된다

```
Workers 요청             1건
Durable Objects 요청     4건

100,000 ÷ 4 = 25,000
→ 들어온 요청 25,000건이면 Durable Objects 한도에 먼저 도달
```

Workers 쪽 숫자만 보고 있으면 아직 4분의 1밖에 안 쓴 것처럼 보인다

## 한도를 넘으면 어떻게 되나

- Workers는 요청을 막게(fail closed) 해 두면 Error 1027 페이지가 나온다
- Durable Objects는 그 뒤 작업이 에러로 실패할 수 있다
- 읽기나 쓰기를 넘기면 그 계정의 SQLite 객체는 한도가 풀릴 때까지 못 켠다

Workers는 라우트별로 한도 초과 시 동작을 고를 수 있다
반대로 fail open으로 두면 Worker를 건너뛰고 요청을 통과시킨다
Worker가 인증이나 서명 검증을 맡고 있다면 그 검사도 같이 건너뛰게 되니 fail closed로 둬야 한다

## 어디서 세야 하나

카운터를 어디에 두느냐에 따라 카운터가 한도를 깎아 먹을 수 있다

```ts
// 개념을 보여주는 예시 코드

// ❌ 서명 확인 전에 카운터부터 올림
async function handleWebhook(request: Request, env: Env) {
  const ledger = getLedger(env)
  await ledger.countRequest('/webhook') // 가짜 요청도 Durable Object를 호출

  const body = await request.text()
  if (!(await verifySignature(request, body, env))) {
    return new Response('unauthorized', { status: 401 })
  }
  return ledger.process(body)
}

// ✅ 서명을 통과한 요청만 셈
async function handleWebhook(request: Request, env: Env) {
  const body = await request.text()
  if (!(await verifySignature(request, body, env))) {
    return new Response('unauthorized', { status: 401 })
  }

  const ledger = getLedger(env)
  await ledger.countRequest('/webhook')
  return ledger.process(body)
}
```

첫 번째 코드는 주소만 알면 누구나 Durable Objects 한도를 소모시킬 수 있다
두 번째 코드에서 가짜 요청은 서명 확인에서 끝난다

그래도 완전히 공짜는 아니다
가짜 요청도 Worker까지는 들어왔으니 Workers 한도는 한 건씩 깎인다
이 카운터는 전체 트래픽이 아니라 검증을 통과한 요청 수라는 점도 기억해야 한다

세는 일에도 비용이 든다
카운터를 저장할 때마다 쓰기 줄 수가 늘어나니, 요청 내용을 한 줄씩 쌓기보다 경로별 숫자 하나를 올리는 정도로 가볍게 두는 편이 낫다

## 폴링 주기는 하루 요청 수로 바꿔본다

"10초마다 새로고침"은 가벼워 보이지만 하루로 바꾸면 느낌이 다르다

| 주기 | 화면 하나를 하루 종일 켜뒀을 때 |
|---|---|
| 5초 | 17,280건 |
| 10초 | 8,640건 |
| 1분 | 1,440건 |

여기에 켜둔 화면 수를 곱하고, 요청 한 건이 Durable Object를 부르는 횟수를 또 곱해야 실제 사용량에 가까워진다

## 승인 서버에서 겪은 일

팀에서 쓰는 승인 서버에 오늘 요청 수를 돌려주는 `/usage` 경로를 만들었다
있는 경로만 센다. 아무 주소나 찔러 보는 요청 때문에 숫자가 부풀지 않게 하려고 그랬다

처음에는 카운터가 서명 확인보다 먼저 Durable Object를 부르고 있었다
위의 ❌ 코드와 같은 순서였고, 서명을 통과한 요청만 세도록 바꿨다

사용량을 화면에 띄우는 쪽에서도 문제가 나왔다
작업 현황 화면이 사용량을 보여 주려고 요청을 너무 자주 보내고 있었다
지켜보려고 만든 도구가 오히려 한도를 쓰고 있어서 이것도 고쳤다

## 경고선은 왜 한도보다 한참 아래에 뒀나

선을 두 개로 나눴다

| 선 | 하루 요청 수 | 동작 |
|---|---|---|
| 경고선 | 10,000 | 디스코드에 그날 한 번 알림 |
| 중단선 | 20,000 | 덜 급한 알림 중지, 승인 처리는 유지 |

요청 한 건이 Durable Object를 2~4번 부른다고 보고, 많은 쪽인 4번을 기준으로 25,000건 아래에 선을 둔 것이다
2~4번은 측정한 값이 아니라 추정이라서, 실제 호출 수를 재면 선도 다시 정해야 한다

중단선을 넘으면 새 PR이나 머지 같은 알림은 멈추고, 승인 요청과 버튼, 승인 무효 처리는 계속 동작한다
전부 끄지 않고 남은 한도를 승인에 쓰려는 것이다

경고선을 한도에 가깝게 두면 안 되는 이유는 하나 더 있다
알림을 보내는 것도 같은 서버라서, 한도에 닿으면 알릴 수단까지 같이 멈춘다

## 한도에 닿은 뒤 놓친 웹훅은 어떻게 하나

하루가 바뀌면 서버는 다시 움직이지만 그 사이 놓친 웹훅은 저절로 돌아오지 않는다
GitHub는 실패한 전달을 자동으로 다시 보내지 않는다

GitHub 앱 설정의 최근 전달 목록에서 직접 재전송해야 하고, 지난 3일 안의 전달만 가능하다

재전송된 웹훅은 `X-GitHub-Delivery` 값이 원래 전달과 같다
이 ID로 이미 처리한 전달인지 확인하면 여러 번 재전송해도 한 번만 처리할 수 있다
다만 처리에 실패한 전달까지 완료로 기록해두면 재전송해도 무시되니, 기록하는 시점을 조심해야 한다

## 참고 자료

- [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Durable Objects Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Redelivering webhooks](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/redelivering-webhooks)
- [Best practices for using webhooks](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks)
