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
