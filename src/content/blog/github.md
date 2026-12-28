---
title: "서버에 내 GitHub 토큰을 넣기 싫다면"
description: "GitHub 앱으로 1시간짜리 설치 토큰을 받는 순서. 개인키 형식과 권한에서 막힌 부분도 적었다"
date: "2026-12-25"
tags: ["인증", "외부연동"]
qa_done: true
rewritten: true
---

서버가 PR에 라벨을 붙이거나 댓글을 달려면 누가 하는 건지 GitHub에 알려야 한다
제일 쉬운 건 내 개인 토큰을 서버에 넣는 것이다. 근데 그러면 서버가 내 권한을 그대로 갖게 된다

GitHub 앱을 쓰면 사람 계정 대신 앱 이름으로 저장소에 접근한다

## 개인 토큰을 서버에 두면 뭐가 문제인가

| | 개인 토큰 | GitHub 앱 설치 토큰 |
|---|---|---|
| 신원 | 사람 | 앱 |
| 수명 | 길고, 만료 없이 만들 수도 있음 | 1시간 |
| 접근 범위 | 토큰 종류와 설정에 따라 다름 | 앱이 설치된 저장소와 허용된 권한 안 |
| 유출됐을 때 | 폐기하거나 만료될 때까지 유효 | 길어도 1시간 |

fine-grained 개인 토큰을 쓰면 저장소와 권한은 좁힐 수 있다
그래도 토큰이 사람 계정에 묶여 있다는 점은 그대로다

앱이라고 관리할 비밀이 사라지는 건 아니다
오래 살아 있는 비밀이 개인 토큰에서 앱의 개인키로 바뀐다
대신 개인키는 토큰을 발급받을 때만 쓰고, API 호출에는 짧게 사는 토큰이 나간다

## 토큰은 어떤 순서로 발급되나

```
개인키
  → JWT 생성 (최대 10분)
  → GitHub에 제시하고 설치 토큰 발급 (1시간)
  → 설치 토큰으로 API 호출 (라벨, 댓글, 머지 확인)
```

JWT와 설치 토큰은 증명하는 대상이 다르다

- JWT는 "나는 이 앱이다"
- 설치 토큰은 "나는 이 저장소에 설치된 앱이다"

앱 하나를 여러 계정이나 조직에 설치할 수 있어서, 어느 설치에 대한 토큰인지 `installationId`로 지정해야 한다
이 값은 웹훅 페이로드에 들어 있고, `GET /repos/{owner}/{repo}/installation`으로 조회할 수도 있다

```ts
// 개념을 보여주는 예시 코드
import { SignJWT, importPKCS8 } from 'jose'

async function createAppJwt(clientId: string, privateKeyPem: string) {
  const key = await importPKCS8(privateKeyPem, 'RS256')
  const now = Math.floor(Date.now() / 1000)

  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(clientId)
    .setIssuedAt(now - 60) // 서버 시계 오차 대비
    .setExpirationTime(now + 9 * 60) // 10분을 넘기면 거부
    .sign(key)
}
```

`iat`를 60초 과거로 잡는 건 GitHub 문서가 권장하는 방식이다
서버 시계가 조금 빠르면 GitHub 입장에서는 미래에 발급된 토큰으로 보일 수 있다

## 설치 토큰은 어떻게 좁혀서 받나

```ts
const url = `https://api.github.com/app/installations/${installationId}/access_tokens`
const headers = {
  Authorization: `Bearer ${appJwt}`,
  Accept: 'application/vnd.github+json',
}

// ❌ 본문 없이 요청하면 설치에 허용된 저장소와 권한을 전부 받음
await fetch(url, { method: 'POST', headers })

// ✅ 이번 작업에 필요한 만큼만 지정
const res = await fetch(url, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    repositories: ['my-repo'],
    permissions: { pull_requests: 'write' },
  }),
})
if (!res.ok) throw new Error(`설치 토큰 발급 실패: ${res.status}`)

const { token, expires_at } = await res.json()
```

여기서 지정한 권한은 앱에 이미 허용된 범위를 넘을 수 없다
앱 설정이 상한이고, 토큰을 받을 때는 그 안에서 더 줄일 수만 있다

토큰은 요청마다 새로 받을 필요가 없다
`expires_at`까지 캐시해두고 만료 직전에 다시 받으면 된다

캐시 저장소를 만들 때 토큰 길이를 고정하면 안 된다
GitHub가 2026년 4월부터 더 긴 형식의 설치 토큰을 단계적으로 내보내고 있어서, 40자라고 가정한 컬럼이나 정규식은 깨질 수 있다

## 개인키를 넣었는데 왜 못 읽나

GitHub에서 받은 개인키는 PKCS#1 형식이다
반면 Web Crypto API는 RSA 개인키를 PKCS#8 형식으로 받는다
Web Crypto 기반 라이브러리에 받은 파일을 그대로 넣으면 키를 읽는 단계에서 실패한다

어느 형식인지는 파일 첫 줄로 구분된다

- `-----BEGIN RSA PRIVATE KEY-----`는 PKCS#1
- `-----BEGIN PRIVATE KEY-----`는 PKCS#8

키를 새로 발급받을 필요 없이 형식만 바꾸면 된다

```bash
openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt \
  -in private-key.pem -out private-key-pkcs8.pem
```

`-nocrypt`를 썼으니 결과 파일은 암호화되지 않은 개인키다
시크릿 저장소에 넣은 뒤 로컬에 남은 파일은 지우고, 저장소에 커밋되지 않게 주의한다

## 직접 붙여 보면서 막힌 것

팀 협업을 자동화하면서 GitHub 앱을 붙였다. 저장소 하나에만 접근하게 했다
하는 일은 라벨, 댓글, 머지 확인 정도다

키 형식 문제는 설치 단계에서 실제로 만났다
받은 키가 PKCS#1이라 서버 라이브러리가 요구하는 PKCS#8로 변환해서 넣었다

댓글 작성에서도 한 번 막혔다
`gh pr comment`가 GraphQL 단계에서 403을 돌려줬고, REST API로 우회했다

```bash
# ❌ 이 환경에서는 GraphQL 403
gh pr comment 12 --body "검토 완료"

# ✅ REST로 직접 호출
gh api repos/{owner}/{repo}/issues/12/comments -f body="검토 완료"
```

경로가 `pulls`가 아니라 `issues`인 이유는 GitHub에서 모든 PR이 이슈이기도 해서다
PR 대화창에 다는 일반 댓글은 이슈 댓글 API로 작성한다

아쉬운 점도 남았다
계정으로 작성자를 구분하는 데 한계가 있어서, 댓글 본문 앞에 접두사를 붙여 구분했다
접두사는 누구나 똑같이 쓸 수 있는 글자라서 읽는 사람을 위한 표시로만 봐야 한다
이걸 보고 권한을 주면 안 된다

## 참고 자료

- [Obtaining a JSON Web Token (JWT) for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/obtaining-a-json-web-token-jwt-for-a-github-app)
- [Generating an installation access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- [GitHub credential types reference](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/github-credential-types)
- [Best practices for creating a GitHub App](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app)
- [REST API endpoints for issue comments](https://docs.github.com/en/rest/issues/comments)
- [universal-github-app-jwt](https://npmjs.com/package/universal-github-app-jwt)
