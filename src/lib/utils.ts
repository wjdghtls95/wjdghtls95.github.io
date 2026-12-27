import { TAG_GROUPS } from "@consts";
import type { CollectionEntry } from "astro:content";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date) {
  return Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function readingTime(html: string) {
  const textOnly = html.replace(/<[^>]+>/g, "");
  const wordCount = textOnly.split(/\s+/).length;
  const readingTimeMinutes = (wordCount / 200 + 1).toFixed();
  return `${readingTimeMinutes}분 읽기`;
}

// 프로젝트 정렬: 진행 중 → 그 외 → 잠시 멈춤, 같은 상태끼리는 최신순
export function compareProjects(
  a: { data: { status?: string; date: Date } },
  b: { data: { status?: string; date: Date } },
) {
  const rank = (status?: string) =>
    status === "in-progress" ? 0 : status === "paused" ? 2 : 1;
  return (
    rank(a.data.status) - rank(b.data.status) ||
    b.data.date.valueOf() - a.data.date.valueOf()
  );
}

// TAG_GROUPS 에 글 수와 처음 읽을 글을 채운다. 글이 없는 태그와 묶음은 뺀다
export function groupTags(posts: CollectionEntry<"blog">[]) {
  const counts = new Map<string, number>();
  for (const tag of posts.flatMap((post) => post.data.tags ?? [])) {
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const groups = TAG_GROUPS.map(({ name, start, tags }) => ({
    name,
    start: posts.find((post) => post.id === start),
    tags: tags
      .map((tag) => ({ ...tag, count: counts.get(tag.id) ?? 0 }))
      .filter((tag) => tag.count > 0),
  })).filter((group) => group.tags.length > 0);

  // Project 는 개념이 아니라서 묶음에 넣지 않는다
  const known = new Set(["Project", ...TAG_GROUPS.flatMap((g) => g.tags.map((t) => t.id))]);
  const rest = [...counts]
    .filter(([id]) => !known.has(id))
    .map(([id, count]) => ({ id, count, about: "" }));
  if (rest.length > 0) groups.push({ name: "그 밖에", start: undefined, tags: rest });
  return groups;
}
