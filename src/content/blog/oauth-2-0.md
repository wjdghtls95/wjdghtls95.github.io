---
title: "Google 로그인 버튼을 누르면 일어나는 일"
description: "JARVIS는 비밀번호를 받지 않는다. Google이 준 코드를 토큰으로 바꾸는 OAuth 2.0 흐름"
date: "2026-08-25"
tags: ["인증", "NestJS"]
qa_done: true
rewritten: true
phase: "auth"
project: "jarvis"
---

JARVIS가 유저의 Google 비밀번호를 직접 받을 수는 없다

비밀번호가 유출되면 JARVIS만이 아니라 Google 계정이 통째로 위험해진다

그렇다고 직접 회원가입을 구현하면 비밀번호 저장, 이메일 인증, 비밀번호 찾기까지 다 만들어야 한다

OAuth 2.0을 쓰면 둘 다 안 해도 된다

로그인은 Google이 확인하고, JARVIS는 그 결과만 받는다

비밀번호는 JARVIS 서버를 거치지 않는다

## 이름부터

- Authorization Code: 로그인하고 나면 Google이 주는 일회용 코드. 이걸 토큰으로 바꾼다
- scope: 어떤 권한을 달라고 할지 (`email`, `profile`, `calendar`)
- Sensitive Scope: Google 심사를 받아야 쓸 수 있는 권한. 캘린더가 여기 들어간다
- `accessType: 'offline'`: Refresh Token도 달라는 뜻. 사용자가 없을 때도 캘린더를 보려면 필요하다
- `prompt: 'consent'`: 로그인할 때마다 동의 화면을 띄운다. 그래야 Refresh Token이 매번 온다

## 버튼을 누르면

전체 흐름은 이렇다

1. 유저가 `/auth/google`에 접근하면 JARVIS가 scope, client_id, redirect_uri를 담아 Google로 리다이렉트
2. Google이 로그인 + 권한 동의 화면을 보여주고, 유저가 동의
3. Google이 `/auth/google/callback?code=AUTH_CODE`로 JARVIS를 다시 호출
4. JARVIS가 이 code와 client_secret으로 Google에 토큰을 요청 (Passport가 자동 처리)
5. Google이 access_token, refresh_token, profile을 반환
6. JARVIS가 profile로 유저를 찾거나 생성하고, 자체 JWT 토큰 페어를 발급
7. 브라우저는 발급받은 Access Token으로 `/auth/me`를 호출해 로그인을 완료

## JARVIS 코드로 보기

### scope는 Strategy에, accessType은 Guard에 넣는다

Passport 공식 예제는 scope에 `email`, `profile`만 넣는다

```typescript
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor() {
    super({
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: 'http://localhost:3000/auth/google/callback',
      scope: ['email', 'profile'],
    });
  }

  async validate(accessToken: string, refreshToken: string, profile: any, done: VerifyCallback) {
    done(null, profile);
  }
}
```

JARVIS는 Google Calendar 연동이 필요해서 scope를 더 넣고 Guard에도 옵션을 준다

```typescript
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private readonly authService: AuthService, config: ConfigType<typeof googleConfig>) {
    super({
      clientID: config.clientId,
      clientSecret: config.clientSecret,
      callbackURL: config.callbackUrl,
      scope: ['email', 'profile', 'https://www.googleapis.com/auth/calendar'],
    });
  }

  async validate(accessToken: string, refreshToken: string, profile: any, done: VerifyCallback) {
    const email = profile.emails?.[0]?.value;
    if (!email) throw new DomainException(DOMAIN_ERRORS.AUTH_GOOGLE_FAILED);

    const user = await this.authService.findOrCreateUserFromGoogle({
      providerId: profile.id,
      email,
      name: profile.displayName,
      accessToken,
      refreshToken,
    });
    done(null, user);
  }
}
```

`accessType`과 `prompt`는 Guard에서 넘긴다

```typescript
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  getAuthenticateOptions() {
    return {
      accessType: 'offline', // Refresh Token 포함
      prompt: 'consent',     // 매번 동의 화면, RT 항상 받음
    };
  }
}
```

JARVIS 코드에는 아직 이 둘이 Strategy의 `super({...})` 안에 `as any`로 들어 있다. 에러는 안 나는데 Google로 가는 주소를 찍어 보면 `access_type`과 `prompt`가 빠져 있다. 위처럼 Guard로 옮겨야 한다

`passport-google-oauth20`은 이 값을 생성자가 아니라 `authenticate()`를 부를 때 받은 옵션에서만 읽는다

`prompt: 'consent'`가 없으면 재로그인 시 Refresh Token이 빠진다

### callback에서 토큰을 URL fragment로 넘긴다

```typescript
@Get('google/callback')
@UseGuards(GoogleAuthGuard)
async handleGoogleCallback(@Req() req: Request, @Res() res: Response) {
  const user = req.user as User; // GoogleStrategy.validate()의 반환값
  const tokens = await this.authService.generateTokenPair(user.id);

  // Refresh Token → httpOnly 쿠키
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, this.authService.buildRefreshCookieOptions());

  // Access Token → URL fragment — 서버 로그에 남지 않음
  res.redirect(`${this.appConfig.webUrl}/auth/callback#token=${tokens.accessToken}`);
}
```

Access Token을 쿼리스트링이 아니라 URL fragment(`#token=...`)로 보내는 이유가 있다

fragment는 브라우저가 서버로 전송하지 않는다

서버 접근 로그 어디에도 토큰이 남지 않고, Next.js `/auth/callback` 페이지가 `window.location.hash`로 직접 추출한다

### 브라우저가 토큰을 꺼낸다

```typescript
export default function CallbackPage() {
  const router = useRouter()
  const setUser = useAuthStore((s) => s.setUser)

  useEffect(() => {
    const hash = window.location.hash.slice(1) // '#token=...' → 'token=...'
    const token = new URLSearchParams(hash).get('token')

    if (!token) {
      router.replace('/login')
      return
    }

    apiFetch<MeResponse>('/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        setAccessToken(token)
        setUser(res.data)

        const isOnboarded = localStorage.getItem('jarvis_onboarded')
        router.replace(isOnboarded ? '/home' : '/onboarding')
      })
      .catch(() => {
        clearAccessToken()
        router.replace('/login')
      })
  }, [router, setUser])
}
```

### 캘린더 scope는 심사를 받아야 한다

| scope | 종류 | Google 심사 |
|-------|------|------------|
| `email`, `profile` | Basic | 불필요 |
| `https://www.googleapis.com/auth/calendar` | Sensitive | 공개 배포 전 심사 필요 (영업일 3~5일) |

JARVIS는 공개 배포 전에 이 Sensitive Scope 심사를 따로 신청해야 한다

## 조심할 것

- `accessType: 'offline'`과 `prompt: 'consent'`는 같이 쓴다. `accessType`이 없으면 Refresh Token이 안 오고, `prompt`가 없으면 처음 로그인할 때만 온다
- 타입 에러를 `as any`로 넘기기 전에 그 값이 정말 쓰이는지 본다
- 이메일이 안 올 수도 있으니 `profile.emails?.[0]?.value`로 읽는다
- 콜백 주소는 Google Cloud Console의 `Authorized redirect URIs`에 적은 것과 똑같아야 한다. 다르면 `redirect_uri_mismatch` 에러가 난다
- 로컬 개발환경의 `http://localhost` 콜백 URL도 Google Console에 별도로 등록해야 동작한다

