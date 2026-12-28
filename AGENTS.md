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
- 맞는 태그가 없으면 가까운 태그로 대신하지 말고, enum 과 이 표, `src/consts.ts` 의 `TAG_TREE` 에 새 태그를 추가한다

| 태그 | 사용 기준 |
|------|----------|
| `TypeScript` | 언어 기능, 타입 시스템 |
| `NestJS` | NestJS 구조, 요청 생명주기, 트랜잭션 데코레이터 |
| `AI` | 아래 셋에 안 맞는 AI 글 |
| `Claude API` | 스트리밍, Tool Use, 프롬프트 캐싱 |
| `RAG` | 임베딩, 기억 저장과 검색 |
| `LLM` | 토큰 같은 기초, 벤치마크, 평가 |
| `CS` | 컴퓨터 구조, 운영체제, 네트워크 기초 |
| `데이터베이스` | 특정 DB에 매이지 않는 글. 키 전략, 인덱스 |
| `PostgreSQL` | PostgreSQL 트랜잭션, 쿼리 |
| `Redis` | 캐시, 카운터, TTL |
| `Qdrant` | 벡터 검색, 유사도, 기억 저장 |
| `Prisma` | Prisma 스키마, 쿼리, 트랜잭션 연결 |
| `인증` | JWT, OAuth, 세션, 쿠키 |
| `보안` | 토큰 탈취 대응, 쿠키 정책, 프롬프트 주입 방어 |
| `BullMQ` | 백그라운드 잡, 큐 |
| `아키텍처` | 도메인 설계, 에러 처리 구조, Outbox, 동시성 설계 |
| `인프라` | Docker, 배포, Railway, Vercel, Cloudflare |
| `외부연동` | Discord, FCM 등 외부 서비스 API |
| `Python` | FastAPI, Pydantic, asyncio |
| `프론트엔드` | Next.js, React, 브라우저 쪽 처리 |
| `Project` | 프로젝트 개발기, 프로젝트 이야기 |

## 제목과 소개글 규칙

글의 `title`, `description`, 본문 소제목(`##`)에 모두 적용한다.

- `—`나 `-`로 "기술 이름 — 설명"처럼 잇지 않는다
- "완전 정복", "실전 가이드", "~의 미학", "제대로 이해하기", "~하는 법 정리" 같은 말을 쓰지 않는다
- 제목은 막혔던 상황이나 궁금했던 것을 평소 말로 쓴다. 예: `DB에는 저장됐는데 큐에는 안 들어갔다면`
- 검색할 때 쓰는 기술 이름은 제목이나 소개글 중 한 곳에 꼭 넣는다
- 목록에 있는 최근 글과 같은 문장 모양을 반복하지 않는다 (`~하는 이유`, `~할까`가 연달아 나오지 않게)
- 소개글은 제목을 되풀이하지 않고, 읽으면 뭘 알게 되는지 한두 문장으로 쓴다
- 제목에 큰따옴표(`"`)를 쓰지 않는다. 필요하면 `“ ”`를 쓴다 (게시 스크립트가 제목을 읽다가 깨진다)
- 본문 첫 줄에 제목을 `#`으로 다시 쓰지 않는다
- 겪지 않은 일을 겪은 것처럼 쓰지 않는다

## 본문 말투 규칙

정호가 말로 설명하듯이 쓴다. 고칠 때도 이 기준을 따른다

- 글 본문은 `~다`로 끝낸다. 사이트 화면 문구(홈, 태그, 안내)는 `~습니다`로 끝낸다. 한곳에서 둘을 섞지 않고 `~요`는 쓰지 않는다
- 문장은 짧게 끊는다. 한 문장에 하나만 말한다
- 쉬운 말로 바꿀 수 있으면 바꾼다. 예: `원자적으로 처리한다` → `한 번에 처리한다`, `에러를 삼킨다` → `에러를 숨긴다`, `시그니처` → `함수가 받는 값`
- 영어 용어를 하이픈으로 이어 쓰지 않는다. 예: `Human-in-the-loop` → `중간에 사람이 확인하기`. 검색에 필요하면 영어를 한 번만 적는다
- `왜 필요한가`, `어떻게 동작하나`, `삽질한 것` 같은 소제목을 글마다 똑같이 쓰지 않는다. 그 글의 내용을 소제목으로 쓴다
- `~하는 구조다`, `~하는 방식이다`, `~를 보장한다`로 끝내는 문장을 줄인다
- 코드에 없는 것은 예시라고 적고, 아직 안 고친 것은 안 고쳤다고 적는다
