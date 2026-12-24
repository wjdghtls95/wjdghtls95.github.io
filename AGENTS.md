## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## 태그 규칙

허용 목록의 원본은 `src/content.config.ts` 의 enum 이다. 목록에 없는 태그를 쓰면 빌드가 깨진다.

- 글 하나에 1~3개. 첫 번째가 그 글의 대표 태그
- 글의 주제인 개념에만 붙인다. 예시 코드에 잠깐 나온 기술에는 붙이지 않는다
- 프로젝트에 속한 글은 `project` 값과 별개로 개념 태그를 함께 단다
- 맞는 태그가 없으면 가까운 태그로 대신하지 말고, enum 과 이 표에 새 태그를 추가한다

| 태그 | 사용 기준 |
|------|----------|
| `TypeScript` | 언어 기능, 타입 시스템 |
| `NestJS` | NestJS 구조, 요청 생명주기, 트랜잭션 데코레이터 |
| `AI` | LLM, RAG, Embedding, Claude API |
| `CS` | 컴퓨터 구조, 운영체제, 네트워크 기초 |
| `데이터베이스` | PostgreSQL, Redis, Qdrant, ORM, 트랜잭션, 키 전략 |
| `인증` | JWT, OAuth, 세션, 쿠키 |
| `보안` | 토큰 탈취 대응, 쿠키 정책, 프롬프트 주입 방어 |
| `BullMQ` | 백그라운드 잡, 큐 |
| `아키텍처` | 도메인 설계, 에러 처리 구조, Outbox, 동시성 설계 |
| `인프라` | Docker, 배포, Railway, Vercel, Cloudflare |
| `외부연동` | Discord, FCM 등 외부 서비스 API |
| `Python` | FastAPI, Pydantic, asyncio |
| `프론트엔드` | Next.js, React, 브라우저 쪽 처리 |
| `Project` | 프로젝트 개발기, 프로젝트 이야기 |
