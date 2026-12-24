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
