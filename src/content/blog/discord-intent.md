---
title: "Discord 봇, 웹후크, 슬래시 명령, Intent"
description: "Discord에 글을 쓰고 읽고 버튼을 받는 세 가지 방법의 차이와 Intent, 멘션, 3초 제한에서 걸리는 지점"
date: "2026-12-24"
tags: ["데이터베이스"]
qa_done: true
rewritten: true
---

Discord에 글을 쓰는 것과 읽는 것은 서로 다른 문제다
웹후크 주소 하나면 글은 쓸 수 있지만, 채널에 올라온 글을 읽거나 버튼 클릭을 받으려면 다른 방법이 필요하다

## 세 가지 방법은 무엇이 다른가

| 방법 | 쓰기 | 채널 읽기 | 버튼과 명령 | 준비할 것 |
|---|---|---|---|---|
| 웹후크 | 가능 | 불가 | 불가 | 웹후크 주소 |
| 봇 토큰 | 가능 | 가능, 본문은 Intent 필요 | 버튼을 붙여 전송 가능 | 봇을 서버에 초대 |
| 상호작용(Interactions) | 응답으로 가능 | 해당 없음 | 클릭과 명령을 수신 | 3초 안에 응답, HTTP로 받으면 서명 검증 |

여기서 웹후크는 채널 설정에서 직접 만든 일반 웹후크를 말한다
앱이 소유한 웹후크라면 버튼도 보낼 수 있다

웹후크는 주소만 알면 누구나 글을 쓸 수 있다
주소 안에 토큰이 들어 있으니 비밀번호처럼 다뤄야 한다

## 글은 왔는데 왜 내용이 비어 있나

봇이 메시지를 받았는데 `content`가 빈 문자열이면 Message Content Intent를 먼저 확인한다

이 권한이 꺼져 있으면 메시지가 있다는 사실은 알 수 있어도 본문은 비어서 온다
에러가 나지 않아서 코드 버그로 착각하기 쉽다

- 본문, 임베드, 첨부 파일, 컴포넌트가 모두 빈 값
- 실시간 이벤트뿐 아니라 REST API로 조회할 때도 동일
- 봇이 직접 보낸 글, 봇에게 온 DM, 봇을 멘션한 글은 예외

예외가 있어서 더 헷갈린다
봇을 멘션하며 테스트하면 잘 읽히는데, 일반 글만 비어 있을 수 있다

켜는 곳은 개발자 포털의 봇 설정 페이지다
서버 100개 미만인 앱이라면 앱 플래그를 API로 수정해서 켤 수도 있다

```ts
// 개념을 보여주는 예시 코드
const GATEWAY_MESSAGE_CONTENT_LIMITED = 1 << 19

const headers = {
  Authorization: `Bot ${token}`,
  'Content-Type': 'application/json',
}
const url = 'https://discord.com/api/v10/applications/@me'

// ❌ 기존 플래그를 무시하고 덮어쓰기
await fetch(url, {
  method: 'PATCH',
  headers,
  body: JSON.stringify({ flags: GATEWAY_MESSAGE_CONTENT_LIMITED }),
})

// ✅ 현재 값을 읽고 필요한 비트만 추가
const app = await fetch(url, { headers }).then((res) => res.json())
await fetch(url, {
  method: 'PATCH',
  headers,
  body: JSON.stringify({ flags: app.flags | GATEWAY_MESSAGE_CONTENT_LIMITED }),
})
```

## 멘션을 썼는데 왜 알림이 안 울리나

본문에 `<@사용자ID>`가 있어도 `allowed_mentions`에서 허용하지 않으면 텍스트만 보이고 알림은 가지 않는다

반대로 아무 설정 없이 보내면 일반 메시지와 채널 웹후크는 본문의 멘션을 전부 해석한다
외부에서 받은 글을 그대로 옮기는 봇이라면 그 안의 `@everyone`까지 울릴 수 있다

```ts
// ❌ 본문에 든 모든 멘션을 해석
const risky = { content: `<@${reviewerId}> ${externalText}` }

// ✅ 알림을 받을 사람만 지정
const safe = {
  content: `<@${reviewerId}> ${externalText}`,
  allowed_mentions: { users: [reviewerId] },
}
```

`users`에 ID를 넣는 것만으로는 부족하고, 본문에도 그 사람의 멘션이 있어야 한다
`parse: ["users"]`와 `users` 목록을 같이 넣으면 검증 에러가 난다

## 버튼 응답은 왜 3초 안에 해야 하나

버튼 클릭이나 슬래시 명령은 이벤트를 받은 뒤 3초 안에 첫 응답을 보내야 한다
AI 호출처럼 언제 끝날지 모르는 작업을 기다렸다가 응답하면 이 시간을 넘기기 쉽다

먼저 접수했다고 답하고, 작업이 끝나면 그 응답을 수정하면 된다

```ts
// Cloudflare Workers 기준 예시, 서명 검증은 끝났다고 가정

// ❌ 작업이 끝날 때까지 응답을 미룸
const answer = await generateAnswer(question)
return Response.json({ type: 4, data: { content: answer } })

// ✅ 먼저 응답하고 나중에 수정
ctx.waitUntil(
  generateAnswer(question).then((content) =>
    fetch(
      `https://discord.com/api/v10/webhooks/${appId}/${interaction.token}/messages/@original`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      },
    ),
  ),
)
return Response.json({ type: 5 })
```

`type: 5`는 "나중에 답하겠다"는 응답이고, 사용자에게는 로딩 상태로 보인다
버튼이 붙은 기존 메시지를 고칠 거라면 로딩 표시가 없는 `type: 6`이 맞다

수정에 쓰는 상호작용 토큰은 15분 동안만 유효하다
그보다 오래 걸리는 작업은 봇 토큰으로 새 메시지를 보내는 식으로 따로 처리해야 한다

예시에는 뺐지만 작업이 실패했을 때도 메시지를 수정해줘야 한다
안 그러면 사용자는 로딩 표시만 보게 된다

## 협업 자동화 프로젝트에서 적용한 것

한 가지 방법으로 통일하지 않고 역할별로 나눠 썼다

- 쓰기는 멘션을 포함한 웹후크
- 읽기는 봇 토큰으로 채널 조회
- 버튼과 `/질문` 명령은 상호작용

봇이 올리는 글에는 확인할 팀원의 멘션을 허용해서 알림이 울리게 했다
Message Content Intent는 앱 플래그를 API로 수정해서 켰다

메시지 길이도 문제가 됐다
Discord 메시지 본문은 2,000자가 한도인데, 승인 요청 글이 가장 길 때 2,470자까지 나온 사례가 있었다
그래서 요약을 최대 8줄로 제한했다

줄 수 제한은 글자 수를 직접 보장하지 않는다
한 줄이 길어지면 다시 넘칠 수 있으니, 전송 직전에 글자 수를 한 번 더 확인하는 편이 안전하다

## 참고 자료

- [Webhook Resource](https://docs.discord.com/developers/resources/webhook)
- [Receiving and Responding](https://docs.discord.com/developers/interactions/receiving-and-responding)
- [You Might Not Need a Privileged Intent](https://docs.discord.com/developers/gateway/you-might-not-need-a-privileged-intent)
- [Message Resource](https://docs.discord.com/developers/resources/message)
- [Application Resource](https://docs.discord.com/developers/resources/application)
