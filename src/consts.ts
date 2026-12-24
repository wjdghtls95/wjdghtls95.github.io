import type { Metadata, Site, Socials } from "@types";

export const SITE: Site = {
  TITLE: "Dev Archive",
  DESCRIPTION: "백엔드 개발자가 서비스를 만들면서 부딪힌 문제와 정리한 개념을 남기는 기록",
  EMAIL: "wjdghtls11@gmail.com",
  NUM_POSTS_ON_HOMEPAGE: 5,
  NUM_PROJECTS_ON_HOMEPAGE: 3,
};

export const HOME: Metadata = {
  TITLE: "만들면서 배운 것을 기록합니다",
  DESCRIPTION: "백엔드 개발자가 서비스를 만들면서 부딪힌 문제와 정리한 개념을 남기는 기록",
};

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
