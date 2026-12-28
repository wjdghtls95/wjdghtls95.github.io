---
title: "이 웹훅, 진짜 GitHub가 보낸 걸까"
description: "GitHub의 HMAC과 Discord의 Ed25519 서명을 확인하는 코드. 본문을 파싱하기 전에 검증해야 하는 이유까지"
date: "2026-12-27"
tags: ["보안", "외부연동"]
qa_done: true
rewritten: true
---

웹훅을 받는 주소는 인터넷에 열려 있다
주소만 알면 누구나 "PR이 열렸다", "승인 버튼이 눌렸다"는 요청을 만들어 보낼 수 있다

그래서 서버는 요청 내용을 보기 전에 진짜 GitHub나 Discord가 보낸 건지부터 확인해야 한다
그 확인이 서명 검증이다

## 웹훅은 왜 서명이 필요한가

웹훅은 어떤 서비스에서 사건이 생겼을 때 내 서버 주소로 HTTP 요청을 보내주는 방식이다
내가 API를 호출할 때와 방향이 반대라서, 신원을 증명하는 쪽도 반대가 된다

```
보낸 곳
  → 본문 + 서명 전송
  → 내 서버가 서명 확인
      → 틀리면 거절
      → 맞으면 처리
```

서명이 맞으면 두 가지를 알 수 있다

- 열쇠를 가진 쪽이 보낸 요청
- 전송 중에 내용이 바뀌지 않은 요청

## GitHub와 Discord는 방식이 어떻게 다른가

| | GitHub | Discord 상호작용 |
|---|---|---|
| 방식 | HMAC-SHA256 | Ed25519 |
| 서명하는 열쇠 | 공유 비밀값 | Discord의 개인키 |
| 서버가 가진 것 | 같은 비밀값 | 공개키 |
| 서명 대상 | 본문 | 타임스탬프 + 본문 |
| 헤더 | `X-Hub-Signature-256` | `X-Signature-Ed25519`, `X-Signature-Timestamp` |

가장 큰 차이는 서버에 있는 값이 샜을 때 드러난다

HMAC은 서명과 검증에 같은 비밀값을 쓴다
서버에서 이 값이 새면 가져간 사람도 GitHub인 것처럼 서명을 만들 수 있다

Ed25519는 서명하는 열쇠와 검증하는 열쇠가 다르다
서버에는 공개키만 있어서, 새어 나가도 그걸로 서명을 만들 수는 없다
대신 공개키가 다른 값으로 바뀌면 엉뚱한 서명을 통과시키게 되니 설정값 자체는 지켜야 한다

## GitHub 서명은 어떻게 검증하나

아래 코드는 Web Crypto API로 쓴 예시다

```ts
const encoder = new TextEncoder()

function hexToBytes(hex: string) {
  if (!/^([0-9a-f]{2})+$/i.test(hex)) return null
  return Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16))
}

async function verifyGitHub(rawBody: string, header: string | null, secret: string) {
  if (!header?.startsWith('sha256=')) return false

  const signature = hexToBytes(header.slice('sha256='.length))
  if (!signature) return false

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(rawBody))
}
```

직접 해시를 만들어 `===`로 비교하는 코드도 돌아가기는 한다
문자열 비교는 다른 글자가 나오는 순간 끝날 수 있어서, 걸린 시간이 서명을 추측할 단서가 된다
GitHub 문서도 일반 `==` 비교를 쓰지 말고 상수 시간 비교를 쓰라고 안내한다

## Discord 서명은 뭐가 추가되나

Discord는 타임스탬프와 본문을 이어붙인 값에 서명한다

```ts
const MAX_AGE_SECONDS = 300

async function verifyDiscord(
  rawBody: string,
  signatureHex: string | null,
  timestamp: string | null,
  publicKeyHex: string,
) {
  if (!signatureHex || !timestamp) return false

  // 숫자가 아닌 값이 오면 NaN이 되어 여기서 걸러짐
  const age = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!(age <= MAX_AGE_SECONDS)) return false

  const signature = hexToBytes(signatureHex)
  const publicKey = hexToBytes(publicKeyHex)
  if (!signature || !publicKey) return false

  const key = await crypto.subtle.importKey(
    'raw',
    publicKey,
    { name: 'Ed25519' },
    false,
    ['verify'],
  )
  return crypto.subtle.verify(
    { name: 'Ed25519' },
    key,
    signature,
    encoder.encode(timestamp + rawBody),
  )
}
```

시간을 따로 보는 이유는 재전송 공격 때문이다
누군가 정상 요청을 통째로 가로채 나중에 다시 보내면 서명은 여전히 맞다
타임스탬프가 서명 대상에 들어 있으니 시각만 최신으로 고칠 수도 없고, 오래된 요청은 거절하면 된다

300초는 서버 쪽에서 정한 기준이다
Discord의 상호작용 문서에 적힌 값은 아니라서, 짧게 잡을수록 재전송할 틈은 줄고 시계 오차에는 민감해진다

Discord는 일부러 틀린 서명을 보내서 서버가 거절하는지 점검하기도 한다
이때 `401`로 답하지 못하면 등록해둔 상호작용 주소가 제거된다
그래서 틀린 서명을 거절하는지도 꼭 확인해야 한다

## 왜 파싱하기 전에 검증해야 하나

서명은 전송된 본문 그대로를 기준으로 계산된다
JSON으로 파싱했다가 다시 문자열로 만들면 뜻은 같아도 글자가 달라질 수 있다

```
받은 본문      {"a": 1.0, "b":"\u00e9"}
다시 만든 본문 {"a":1,"b":"é"}
```

공백 하나만 달라져도 서명은 맞지 않는다

```ts
// ❌ 파싱한 객체를 다시 문자열로 만들어 검증
const body = await request.json()
await verifyGitHub(JSON.stringify(body), signature, secret)

// ✅ 원문을 먼저 읽고, 검증을 통과한 뒤에 파싱
const rawBody = await request.text()
if (!(await verifyGitHub(rawBody, signature, secret))) {
  return new Response('invalid signature', { status: 401 })
}
const event = JSON.parse(rawBody)
```

순서를 지키면 얻는 게 하나 더 있다
누가 보냈는지 모르는 데이터를 파서와 그 뒤의 코드에 넘기지 않게 된다

프레임워크가 본문을 자동으로 파싱하는 환경이라면 원문을 따로 꺼내는 설정이 필요하다

## 서명이 맞으면 바로 처리해도 되나

서명은 보낸 곳을 확인해줄 뿐, 처음 온 요청인지는 알려주지 않는다
같은 요청이 두 번 와도 한 번만 처리되게 하는 멱등 처리는 따로 필요하다

구분할 때 쓸 수 있는 값은 서비스마다 다르다

- GitHub는 `X-GitHub-Delivery` 헤더, 재전송을 요청해도 원래와 같은 값
- Discord는 상호작용마다 붙는 `id`

다만 Discord에서 버튼을 두 번 누르면 상호작용도 두 개가 생긴다
이 경우는 `id`가 달라서 "이 승인 건이 이미 처리됐는가"를 상태로 확인해야 막힌다

GitHub 쪽은 서명에 타임스탬프가 없어서 전달 ID를 기록해두는 게 재전송을 막는 수단이 된다
이 헤더는 서명 대상인 본문 밖에 있다는 점은 알고 써야 한다
가로챈 요청의 헤더만 바꿔 보내는 것까지는 못 막으니, 중요한 동작이라면 본문에 있는 값으로도 중복을 확인하는 편이 낫다

## 협업 자동화 프로젝트에서 적용한 것

GitHub 웹훅과 Discord 버튼을 한 서버에서 받으면서 두 방식을 모두 썼다

GitHub 쪽에서는 웹훅이 401로 거절되는 문제를 만났다
원인은 코드가 아니라 비밀값이었다
서버에 넣은 값과 GitHub에 넣은 값이 서로 달랐다

HMAC은 비밀값이 한 글자만 달라도 전혀 다른 결과가 나온다
복사하다 끝에 줄바꿈이 하나 붙어도 마찬가지다
응답만 봐서는 위조된 요청과 설정 실수가 구분되지 않으니, 401이 나오면 양쪽 비밀값부터 맞춰보는 게 빠르다

서명이 틀린 요청이 거절되는 것도 시험으로 확인했고, 같은 버튼 클릭은 두 번 와도 한 번만 처리하게 했다

남은 약점은 공유 비밀값이다
새어 나가면 위조가 가능해지니, 새 값을 발급하고 양쪽을 바꾸는 절차를 미리 정해둬야 한다

## 참고 자료

- [Validating webhook deliveries](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)
- [Best practices for using webhooks](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks)
- [Discord Interactions Overview](https://docs.discord.com/developers/interactions/overview)
- [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
