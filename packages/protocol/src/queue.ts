export type JobType = "execute" | "evaluate"

export type JobStatus = "pending" | "active" | "done" | "failed"

export interface Job {
  id: string
  type: JobType
  payload: Record<string, unknown>
  status: JobStatus
  attempts: number
  maxAttempts: number
  createdAt: number
  updatedAt: number
  runAt: number
  error?: string
}

/**
 * 进程内任务队列接口(隔离定义,MVP 用 SQLite 实现,
 * 后续可无缝替换为 BullMQ + Redis / 分布式队列)。
 */
export interface Queue {
  enqueue(type: JobType, payload: Record<string, unknown>, opts?: { maxAttempts?: number; delayMs?: number }): Promise<Job>
  /** 抢占一个到期的 pending 任务(原子) */
  claim(type?: JobType): Promise<Job | null>
  complete(id: string): Promise<void>
  fail(id: string, error: unknown): Promise<void>
  /** 任务级中止:若任务仍在 pending/active,标记 failed(中止) */
  cancel(id: string, reason?: string): Promise<boolean>
  stats(): Promise<{ pending: number; active: number; done: number; failed: number }>
}
