---
title: "오래 걸리는 작업은 BullMQ로 빼기"
description: "메모리 추출이나 푸시 발송을 요청 안에서 다 하면 응답이 느려진다. JARVIS에서 큐로 뺀 방법"
date: "2026-09-04"
tags: ["BullMQ", "NestJS"]
qa_done: true
rewritten: true
project: "jarvis"
phase: "alert"
---

## 요청 안에서 다 하면 생기는 일

AI 메모리 추출, FCM 발송, 브리핑 생성은 다 오래 걸린다

이걸 HTTP 요청 안에서 처리하면 사용자는 끝날 때까지 기다려야 하고, 타임아웃이 날 수도 있다

`setTimeout`으로 미뤄둘 수도 있지만 프로세스가 재시작되면 예약해둔 작업이 그대로 날아간다

BullMQ는 Redis 기반 잡 큐다

서버를 껐다 켜도 잡이 남아 있고, 재시도나 예약 실행, 반복 실행도 된다

먼저 이름부터 적어 둔다

- Queue: 할 일(잡)을 쌓아 두는 곳. Redis에 저장된다
- Worker: 잡을 꺼내서 처리하는 쪽. `@Processor(큐 이름)`을 붙여 만든다
- `process(job)`: 잡을 하나 꺼낼 때마다 실행되는 메서드
- `delay`: 몇 밀리초 뒤에 실행할지
- `repeat`: 언제 반복할지. cron 표현식과 시간대를 적는다
- `backoff`: 실패하면 얼마나 쉬었다가 다시 할지. `exponential`로 두면 쉬는 시간이 두 배씩 늘어난다
- `jobId`: 잡의 ID. 같은 ID가 이미 있으면 새로 안 들어간다

## 잡 하나가 지나가는 상태

잡 하나는 이런 상태를 거친다

- `queue.add()`로 넣으면 waiting에서 기다린다
- Worker가 꺼내 가면 active가 된다
- `process()`가 끝나면 completed, 예외가 나면 failed가 된다
- `attempts`가 남아 있으면 기다렸다가 다시 한다. `attempts`를 안 적으면 한 번 실패하고 끝난다
- `delay`를 준 잡은 그 시간이 될 때까지 delayed에 있다가 waiting으로 넘어간다

### 잡을 처리하는 코드

공식 예제는 이렇게 생겼다

```typescript
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Job } from 'bullmq'

@Processor('audio')
export class AudioConsumer extends WorkerHost {
  async process(job: Job<any>): Promise<void> {
    // 잡 처리 로직
  }
}
```

JARVIS에서는 메모리 추출 큐를 이 구조로 짰다

```typescript
// memory-extract.processor.ts
@Processor(MEMORY_EXTRACT_QUEUE)
export class MemoryExtractProcessor extends WorkerHost {
  constructor(
    private readonly messageRepository: MessageRepository,
    private readonly memoryRepository: MemoryRepository,
    private readonly inferenceClient: InferenceClient,
    @InjectQueue(MEMORY_INDEX_QUEUE) private readonly memoryIndexQueue: Queue,
  ) { super() }

  @Transactional()
  async process(job: Job<MemoryExtractJobData>): Promise<void> {
    const { userId, conversationId, messageIds } = job.data

    if (messageIds.length === 0) return

    const messages = await this.messageRepository.findManyByIds(messageIds)
    const extracted = await this.inferenceClient.extractMemories({ userId, messages })

    if (extracted.length === 0) return

    const saved = await Promise.all(
      extracted.map((m) => this.memoryRepository.create({ userId, content: m.content, category: m.category, conversationId }))
    )

    // 인덱싱 큐에 추가 (Qdrant 임베딩)
    await this.memoryIndexQueue.addBulk(
      saved.map((m) => ({ name: MEMORY_INDEX_JOB, data: { memoryId: m.id, userId } }))
    )
  }
}
```

메시지 처리가 끝나면 이렇게 큐에 잡을 넣는다

```typescript
// message.service.ts — 채팅 완료 후 메모리 추출 큐에 추가
await this.memoryQueue.add('extract', {
  userId: user.id,
  conversationId,
  messageIds: [userMessage.id, assistantMessage.id],
} satisfies MemoryExtractJobData)
```

### 나중에 실행하기

할 일 리마인더처럼 몇 분 뒤에 실행할 작업은 `delay`를 쓴다

```typescript
// task.service.ts — 할 일 리마인더: N분 후 실행
const delay = reminderAt.getTime() - Date.now()

await this.taskRemindQueue.add(
  TASK_REMIND_JOB,
  { taskId: task.id },
  {
    delay,                             // 밀리초, 이 시간 후 active로 전환
    jobId: task.id,                    // 같은 할 일의 중복 잡 방지
  }
)
```

`jobId`에 `:`을 넣을 때는 조심해야 한다. BullMQ 5는 `task-remind:123`처럼 넣으면 `Custom Id cannot contain :` 에러를 던진다 (예전 형식 때문에 세 토막인 것만 통과한다)

### 매일 반복하기

서버가 켜질 때 `onModuleInit`에서 한 번 등록해 둔다

```typescript
// BriefingScheduleProcessor — OnModuleInit에서 cron 등록
async onModuleInit(): Promise<void> {
  await this.briefingScheduleQueue.add(
    'daily-schedule',
    {},
    {
      repeat: { pattern: '0 0 * * *', tz: 'UTC' },  // 매일 UTC 00:00
      jobId: 'briefing-daily-cron',
    },
  )
}

async process(_job: Job): Promise<void> {
  const settings = await this.briefingRepository.findAll()
  const now = new Date()

  for (const setting of settings) {
    const delay = triggerAt.getTime() - now.getTime()
    const dateKey = localDateKey(tz)

    // 오늘 날짜 기반 jobId, 하루에 한 번만 실행
    await this.briefingDispatchQueue.add(
      'dispatch',
      { userId: setting.userId },
      { delay, jobId: `briefing-dispatch:${setting.userId}:${dateKey}` },
    )
  }
}
```

### 리마인더 시간을 바꾸면

예약해 둔 잡을 지우고 새로 넣는다. `jobId`를 할 일 ID로 해 뒀기 때문에 바로 찾아서 지울 수 있다

```typescript
// task.service.ts
const removed = await this.taskRemindQueue.remove(taskId).catch((err: unknown) => {
  this.logger.warn(`failed to remove reminder job for task ${taskId}`, err)
  return 0
})

if (removed === 0) {
  this.logger.warn(`reminder job ${taskId} was active or not found`)
}
```

이미 실행 중인 잡은 지울 수 없다. 그때는 `0`이 돌아오니 로그라도 남겨야 나중에 알 수 있다

## 푸시 알림도 큐로 보낸다

할 일 알림을 보내는 코드도 모양이 같다

```typescript
// task-remind.processor.ts
@Processor(TASK_REMIND_QUEUE)
export class TaskRemindProcessor extends WorkerHost {
  async process(job: Job<{ taskId: string }>): Promise<void> {
    const { taskId } = job.data
    const task = await this.taskRepository.findById(taskId)

    // 잡 실행 시점에 태스크 상태 재확인, 이미 완료됐으면 skip
    if (!task || task.status !== TaskStatus.PENDING) {
      this.logger.warn(`skipping remind for missing/non-pending task ${taskId}`)
      return  // 에러 없이 완료 처리
    }

    const devices = await this.deviceRepository.findActiveByUserId(task.userId)

    for (const device of devices) {
      try {
        await this.firebaseService.send(device.token, device.platform, {
          title: '할 일 알림',
          body: task.title,
          silent: task.silent,
        })
      } catch (err) {
        this.logger.error(`FCM send failed for device ${device.token}`, err)
      }
    }
  }
}
```

## 지운 줄 알았는데 안 지워졌다

`Queue.remove(id)`와 `Job.remove()`는 둘 다 잡을 지우는데, 실행 중이라 못 지웠을 때 다르게 움직인다

- `Queue.remove(id)`: 에러 없이 `0`을 돌려준다. 지웠으면 `1`이다
- `Job.remove()`: 예외를 던진다

❌
```typescript
await queue.remove(id)
```

✅
```typescript
const removed = await queue.remove(id)
if (removed === 0) {
  logger.warn(`failed to remove job ${id}, likely active`)
}
```

`Queue.remove()`는 돌려준 값을 안 보면 못 지웠다는 걸 모르고 지나간다

JARVIS에도 이 값을 안 보는 코드가 있었다. 이걸 고치다가 [WarnService](/blog/warn-service-pattern)를 만들었다

그 밖에 조심할 것들

- 큐 이름과 잡 이름을 문자열로 여기저기 쓰면 나중에 바꿀 때 빠뜨린다. 상수로 빼 둔다
- 같은 이름, 같은 주기로 다시 등록하는 건 괜찮은데 주기를 바꿔서 배포하면 예전 cron이 안 지워지고 둘 다 돈다. 새로 짠다면 `upsertJobScheduler()`를 쓴다, ID가 같으면 새 주기로 바꿔 준다
- 알림 시간이 이미 지났으면 `delay`가 음수가 된다. 넣기 전에 지난 시간인지 확인한다
- 예외를 던지면 `attempts`가 남은 만큼 다시 한다. 다시 할 필요가 없으면 그냥 `return`한다
- `@Transactional()`은 HTTP 요청이 아닌 Worker에서도 그대로 쓸 수 있다
