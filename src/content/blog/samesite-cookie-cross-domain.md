---
title: "로컬에서는 되던 로그인이 배포하면 풀리는 이유"
description: "Vercel과 Railway는 도메인이 다르다. 그래서 쿠키가 안 실린다. SameSite로 고치는 방법"
date: "2026-08-26"
tags: ["인증", "보안"]
qa_done: true
phase: "auth"
rewritten: true
project: "jarvis"
---

로컬에서는 멀쩡하던 로그인이 배포하면 깨지는 경우가 있다

개발자 도구로 확인해보면 응답에 `Set-Cookie`는 찍히는데 다음 요청에 쿠키가 안 실려있다

프론트엔드(Vercel)와 서버(Railway)가 서로 다른 도메인에 있어서 생기는 문제다

## 왜 필요한가

- `SameSite` 기본값은 브라우저마다 다르고, Chrome과 Edge는 안 적으면 `Lax`로 처리
- 직접 적지 않으면 브라우저 기본값을 따라감
- 프론트와 서버가 다른 도메인이면 쿠키가 요청에 포함되지 않아 인증이 깨짐
- 로컬(localhost)과 프로덕션(크로스 도메인)에서 요구사항이 다름
- 그래서 환경마다 값을 다르게 줘야 함

## 어떻게 동작하나

`SameSite`는 다른 사이트로 보내는 요청에 쿠키를 실을지 정하는 속성이다

값에 따라 동작이 다르다

| 값 | 다른 사이트에서 `fetch` | 다른 사이트에서 폼 POST | 링크를 눌러 이동 | 비고 |
|---|---|---|---|---|
| `Strict` | ❌ | ❌ | ❌ | 가장 엄격함 |
| `Lax` | ❌ | ❌ | ✅ | Chrome, Edge 기본값 |
| `None` | ✅ | ✅ | ✅ | `Secure`가 꼭 있어야 함 |

`Lax`는 GET이면 다 보내는 게 아니다. 주소창이 바뀌는 이동일 때만 보내고 `fetch`로 부르면 GET이어도 안 보낸다

`SameSite=None`을 쓰려면 조건이 붙는다

- `Secure` 속성 필수 동반
- `Secure` 없으면 브라우저가 쿠키 설정 자체를 거부
- `Secure`는 HTTPS에서만 쿠키 전송

로컬 개발(`http://localhost`)은 HTTPS가 아니라서 `Secure: false`로 완화해야 한다

같은 사이트 여부는 스킴 + eTLD+1 기준으로 판단한다

- `vercel.app` vs `railway.app` → 다른 사이트, 크로스 사이트
- `app.jarvis.com` vs `api.jarvis.com` → 같은 eTLD+1(`jarvis.com`), 서브도메인은 같은 사이트

## JARVIS에서 실제로 어떻게 썼나

Railway(서버)와 Vercel(웹)은 완전히 다른 도메인이라 모든 요청이 크로스 사이트 요청이다

환경별로 분기해서 처리했다

```typescript
// apps/server/src/auth/auth.service.ts
buildRefreshCookieOptions() {
  const isProd = this.appConfig.nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? ('none' as const) : ('lax' as const),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}
```

- 프로덕션은 `none` + `Secure: true`, Vercel에서 Railway로 크로스 도메인 쿠키 전송 허용
- 로컬은 `lax` + `Secure: false`, localhost는 같은 사이트 취급이라 HTTPS 불필요

이렇게 해도 Safari에서는 로그인이 풀릴 수 있다. Safari는 `SameSite=None`이어도 다른 사이트의 쿠키를 기본으로 막는다

확실한 방법은 `app.jarvis.com`과 `api.jarvis.com`처럼 웹과 서버를 같은 도메인 아래에 두는 것이다

## 삽질한 것

`clearCookie` 옵션을 set과 다르게 주면 로그아웃이 안 먹는다

```typescript
// ❌ set 시와 다른 옵션으로 clearCookie → SameSite=None이 빠져서 브라우저가 무시, 삭제 안 됨
res.clearCookie(REFRESH_TOKEN_COOKIE, { httpOnly: true, path: '/' });

// ✅ set 시와 동일한 sameSite/secure 옵션 맞춰야 함
res.clearCookie(REFRESH_TOKEN_COOKIE, this.authService.buildClearCookieOptions());
```

`clearCookie`는 쿠키를 지우라는 명령이 아니라, 이미 만료된 쿠키를 `Set-Cookie`로 다시 보내는 것이다

브라우저는 `name + domain + path`가 같으면 같은 쿠키로 보고 덮어쓴다. `sameSite`는 여기에 안 들어간다

그런데 다른 사이트에서 온 응답은 `SameSite=None; Secure`가 없으면 브라우저가 `Set-Cookie` 자체를 버린다. 그래서 만료된 쿠키가 적용되지 않고 원래 쿠키가 남는다

set과 clear가 같은 옵션 빌더를 공유하도록 만들어야 이 문제를 피할 수 있다
