import type { Metadata, Site, Socials } from "@types";

export const SITE: Site = {
  TITLE: "Dev Archive",
  DESCRIPTION: "백엔드 개발자가 서비스를 만들면서 부딪힌 문제와 정리한 개념을 남기는 기록",
  EMAIL: "wjdghtls11@gmail.com",
  NUM_POSTS_ON_HOMEPAGE: 5,
  NUM_PROJECTS_ON_HOMEPAGE: 4,
};

export const HOME: Metadata = {
  TITLE: "필요한 걸 직접 만드는 백엔드 개발자",
  DESCRIPTION: "백엔드 개발자가 서비스를 만들면서 부딪힌 문제와 정리한 개념을 남기는 기록",
};

// 홈 소개에 거는 대표 글. id 는 src/content/blog 의 파일 이름
export const HIGHLIGHTS = [
  {
    id: "durable-object",
    problem: "승인 버튼을 두 사람이 동시에 누를 때",
    solution:
      "요청을 객체 하나로 모아, 대기 중인지 확인하고 승인하는 일을 한 자리에서 끝냅니다.",
  },
  {
    id: "jarvis-memory-tier",
    problem: "AI가 정작 중요한 기억을 빠뜨릴 때",
    solution:
      "기억을 3단계로 나눠, 핵심 정보는 검색 순위와 상관없이 항상 전달되게 했습니다.",
  },
  {
    id: "rate-limiting",
    problem: "서버가 멈춘 순간, 사용자가 영구 차단될 수 있을 때",
    solution:
      "Redis 명령 사이의 틈을 테스트로 먼저 찾고, 만료 시간이 빠질 수 없는 순서로 바꿨습니다.",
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
