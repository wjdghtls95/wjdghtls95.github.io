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

// 태그를 큰 분류 아래에 넣은 트리. 홈과 /tags 가 같이 쓴다
// tag 는 src/content.config.ts 의 태그 이름. children 은 몇 단계든 넣을 수 있다
// 태그를 새로 만들면 여기에도 넣는다. 빠뜨리면 "그 밖에"로 나온다
export type TagTreeItem = {
  name: string;
  tag?: string;
  about?: string;
  children?: TagTreeItem[];
};

export const TAG_TREE: TagTreeItem[] = [
  {
    name: "언어 & 프레임워크",
    children: [
      {
        name: "TypeScript",
        tag: "TypeScript",
        children: [{ name: "NestJS", tag: "NestJS" }],
      },
      { name: "Python", tag: "Python" },
      { name: "프론트엔드", tag: "프론트엔드" },
    ],
  },
  {
    name: "서버",
    children: [
      { name: "아키텍처", tag: "아키텍처" },
      { name: "BullMQ", tag: "BullMQ" },
    ],
  },
  {
    name: "데이터베이스",
    tag: "데이터베이스",
    children: [
      { name: "PostgreSQL", tag: "PostgreSQL" },
      { name: "Redis", tag: "Redis" },
      { name: "Qdrant", tag: "Qdrant" },
      { name: "Prisma", tag: "Prisma" },
    ],
  },
  {
    name: "AI",
    tag: "AI",
    children: [
      { name: "Claude API", tag: "Claude API" },
      { name: "기억 검색 (RAG)", tag: "RAG" },
      { name: "LLM 기초 & 평가", tag: "LLM" },
    ],
  },
  {
    name: "인증 & 보안",
    about: "JWT, Google 로그인, 쿠키, 서명 확인",
    children: [
      { name: "인증", tag: "인증" },
      { name: "보안", tag: "보안" },
    ],
  },
  {
    name: "인프라 & 연동",
    about: "Docker, Railway, Cloudflare, Discord",
    children: [
      { name: "인프라", tag: "인프라" },
      { name: "외부연동", tag: "외부연동" },
    ],
  },
  { name: "CS", tag: "CS", about: "컴퓨터 구조, 운영체제, 네트워크" },
];

export const BLOG: Metadata = {
  TITLE: "글",
  DESCRIPTION: "만들고 배우면서 쓴 글",
};

export const STATUS_LABEL = {
  "in-progress": "만드는 중",
  paused: "잠시 멈춤",
  done: "완료",
  archived: "보관",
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
    NAME: "wjdghtls11@gmail.com",
    HREF: "mailto:wjdghtls11@gmail.com",
  },
  {
    NAME: "GitHub",
    HREF: "https://github.com/wjdghtls95",
  },
];
