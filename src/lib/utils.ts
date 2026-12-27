import { TAG_TREE, type TagTreeItem } from "@consts";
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

export type TagNode = {
  name: string;
  tag?: string;
  about?: string;
  children: TagNode[];
  // 이 태그가 직접 붙은 글 (최신순)
  posts: CollectionEntry<"blog">[];
  // 아래 단계까지 합친 글 수. 태그가 여러 개인 글도 한 번만 센다
  total: number;
};

// TAG_TREE 에 글을 채운다. 글이 하나도 없는 가지는 뺀다
export function buildTagTree(posts: CollectionEntry<"blog">[]): TagNode[] {
  const sorted = [...posts].sort(
    (a, b) => b.data.date.valueOf() - a.data.date.valueOf(),
  );
  // Project 는 개념이 아니라서 트리에 넣지 않는다
  const placed = new Set(["Project"]);

  const build = (item: TagTreeItem): TagNode & { ids: Set<string> } => {
    if (item.tag) placed.add(item.tag);
    const own = sorted.filter((p) => p.data.tags?.some((t) => t === item.tag));
    const children = (item.children ?? []).map(build).filter((c) => c.total > 0);
    const ids = new Set([
      ...own.map((p) => p.id),
      ...children.flatMap((c) => [...c.ids]),
    ]);
    return { ...item, children, posts: own, ids, total: ids.size };
  };

  const tree = TAG_TREE.map(build).filter((node) => node.total > 0);
  const rest = [...new Set(sorted.flatMap((p) => p.data.tags ?? []))].filter(
    (tag) => !placed.has(tag),
  );
  if (rest.length > 0) {
    tree.push(
      build({ name: "그 밖에", children: rest.map((tag) => ({ name: tag, tag })) }),
    );
  }
  return tree;
}
