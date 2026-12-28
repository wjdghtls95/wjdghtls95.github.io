import { defineCollection, z } from "astro:content";
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    draft: z.boolean().optional(),
    tags: z.array(z.enum([
      "TypeScript",
      "NestJS",
      "AI",
      "Claude API",
      "RAG",
      "LLM",
      "CS",
      "데이터베이스",
      "PostgreSQL",
      "Redis",
      "Qdrant",
      "Prisma",
      "인증",
      "보안",
      "BullMQ",
      "아키텍처",
      "인프라",
      "외부연동",
      "Python",
      "프론트엔드",
      "Project",
    ])).optional(),
    project: z.string().optional(),
    phase: z.string().optional(),
    // 이전 프로젝트에서 같은 주제를 다룬 글이 있을 때 — 그 글에서 무엇이 발전됐는지
    evolved_from: z.array(z.object({
      project: z.string(),
      post: z.string(),
      change: z.string(),
    })).optional(),
    // 이 글의 후속작(버그 수정·방식 변경 등으로 다시 쓴 글)이 있을 때
    updated_by: z.array(z.object({
      post: z.string(),
      date: z.string().optional(),
      change: z.string(),
    })).optional(),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: "./src/content/projects" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    draft: z.boolean().optional(),
    demoURL: z.string().optional(),
    repoURL: z.string().optional(),
    status: z.enum(["in-progress", "paused", "done", "archived"]).optional(),
    stack: z.array(z.string()).optional(),
    // 직접 잰 값만 적는다. label 에 무엇을 언제/어떤 조건에서 쟀는지 함께 쓴다
    results: z.array(z.object({
      value: z.string(),
      label: z.string(),
    })).optional(),
    // 실제로 돌려서 녹화한 영상. 파일은 public/projects/ 에 둔다
    demo: z.object({
      video: z.string(),
      poster: z.string(),
      width: z.number(),
      height: z.number(),
      alt: z.string(),
      caption: z.string(),
    }).optional(),
    // 작동 순서. 지금 구현되어 있는 것만 적는다
    flow: z.array(z.string()).optional(),
    phases: z.array(z.object({
      id: z.string(),
      name: z.string(),
      detail: z.string().optional(),
      status: z.enum(["done", "in-progress", "todo"]),
      date: z.string().optional(),
    })).optional(),
  }),
});

export const collections = { blog, projects };
