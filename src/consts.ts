import type { Metadata, Site, Socials } from "@types";

export const SITE: Site = {
  TITLE: "Dev Archive",
  DESCRIPTION: "백엔드 개발자가 만들다 막힌 것, 공부한 것을 적어 두는 블로그",
  EMAIL: "wjdghtls11@gmail.com",
  NUM_POSTS_ON_HOMEPAGE: 5,
  NUM_PROJECTS_ON_HOMEPAGE: 4,
};

export const HOME: Metadata = {
  TITLE: "필요한 걸 직접 만드는 백엔드 개발자",
  DESCRIPTION: "백엔드 개발자가 만들다 막힌 것, 공부한 것을 적어 두는 블로그",
};

// 홈 소개에 거는 대표 글. id 는 src/content/blog 의 파일 이름
export const HIGHLIGHTS = [
  {
    id: "durable-object",
    problem: "승인 버튼을 두 사람이 동시에 누르면?",
    solution:
      "요청을 Durable Object 하나로 모아서 두 번 승인되지 않게 하는 방법입니다.",
  },
  {
    id: "jarvis-memory-tier",
    problem: "AI가 내 이름을 까먹는다",
    solution:
      "기억이 쌓이니 중요한 정보가 검색에서 밀렸습니다. 그래서 기억을 세 단계로 나눴습니다.",
  },
  {
    id: "rate-limiting",
    problem: "서버가 하필 그때 죽으면 사용자가 영영 차단된다",
    solution:
      "Redis 명령 두 개 사이에서 생기는 문제입니다. 테스트로 찾고 순서를 바꿔서 막았습니다.",
  },
];

// 태그를 관심사별로 묶은 것. 홈과 /tags 가 같이 쓴다
// start 는 그 묶음에서 처음 읽을 글 (src/content/blog 의 파일 이름)
// 태그를 새로 만들면 여기에도 넣는다. 빠뜨리면 "그 밖에"로 나온다
export const TAG_GROUPS = [
  {
    name: "서버 만들기",
    start: "nestjs-request-lifecycle",
    tags: [
      { id: "NestJS", about: "모듈 나누기, 요청이 지나가는 순서, 트랜잭션" },
      { id: "아키텍처", about: "도메인 나누기, 에러 처리, 동시에 들어온 요청" },
      { id: "BullMQ", about: "오래 걸리는 작업을 큐로 빼기" },
      { id: "Python", about: "FastAPI와 Pydantic으로 만든 AI 서버" },
    ],
  },
  {
    name: "저장하고 배포하기",
    start: "outbox-pattern",
    tags: [
      { id: "데이터베이스", about: "PostgreSQL, Redis, Qdrant, Prisma" },
      { id: "인프라", about: "Docker, Railway, Vercel, Cloudflare" },
    ],
  },
  {
    name: "AI 붙이기",
    start: "claude-api-tool-use",
    tags: [{ id: "AI", about: "Claude API, 기억 검색, LLM 평가" }],
  },
  {
    name: "로그인과 연동",
    start: "oauth-2-0",
    tags: [
      { id: "인증", about: "JWT, Google 로그인, 쿠키" },
      { id: "보안", about: "토큰 탈취, 서명 확인, 프롬프트 주입" },
      { id: "외부연동", about: "Discord, GitHub, FCM 푸시" },
    ],
  },
  {
    name: "언어와 기초",
    start: "typescript-satisfies",
    tags: [
      { id: "TypeScript", about: "제네릭, 유틸리티 타입, satisfies" },
      { id: "프론트엔드", about: "브라우저에서 스트림 받기" },
      { id: "CS", about: "컴퓨터 구조, 운영체제, 네트워크" },
    ],
  },
];

export const BLOG: Metadata = {
  TITLE: "글",
  DESCRIPTION: "만들고 배우면서 쓴 글",
};

export const PROJECTS: Metadata = {
  TITLE: "프로젝트",
  DESCRIPTION: "만들고 있는 것들",
};

// Author shown in structured data. Uses the public GitHub handle, not a real name.
export const AUTHOR = {
  NAME: "wjdghtls95",
  URL: "https://github.com/wjdghtls95",
};

export const SOCIALS: Socials = [
  {
    NAME: "GitHub",
    HREF: "https://github.com/wjdghtls95",
  },
];
