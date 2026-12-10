import { randomUUID } from "node:crypto"
import type { Job, JobStatus, JobType, Queue } from "@octoagent-eval/protocol"
import type { EvalDB } from "./db"

interface JobRow {
  id: string
  type: JobType
  payload_json: string
  status: JobStatus
  attempts: number
  max_attempts: number
  created_at: number
  updated_at: number
  run_at: number
  error_json: string | null
}

function mapJob(r: JobRow): Job {
  return {
    id: r.id,
    type: r.type,
    payload: JSON.parse(r.payload_json) as Record<string, unknown>,
    status: r.status,
    attempts: r.attempts,
    maxAttempts: r.max_attempts,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    runAt: r.run_at,
    error: r.error_json ? JSON.parse(r.error_json)?.message : undefined,
  }
}

/** SQLite 进程内队列(接口隔离,可换 BullMQ) */
export class SqliteQueue implements Queue {
  constructor(private readonly db: EvalDB) {}

  async enqueue(type: JobType, payload: Record<string, unknown>, opts?: { maxAttempts?: number; delayMs?: number }): Promise<Job> {
    const id = randomUUID()
    const now = Date.now()
    this.db.db
      .query(
        `INSERT INTO jobs (id, type, payload_json, status, attempts, max_attempts, created_at, updated_at, run_at, error_json)
         VALUES (?, ?, ?, 'pending', 0, ?, ?, ?, ?, NULL)`,
      )
      .run(id, type, JSON.stringify(payload), opts?.maxAttempts ?? 3, now, now, now + (opts?.delayMs ?? 0))
    return this.getJob(id)!
  }

  private getJob(id: string): Job | null {
    const row = this.db.db.query("SELECT * FROM jobs WHERE id = ?").get(id) as JobRow | null
    return row ? mapJob(row) : null
  }

  async claim(type?: JobType): Promise<Job | null> {
    return this.db.tx(() => {
      const row = this.db.db
        .query(
          `SELECT * FROM jobs
           WHERE status = 'pending' AND (type = ? OR ? IS NULL) AND run_at <= ?
           ORDER BY created_at ASC LIMIT 1`,
        )
        .get(type ?? null, type ?? null, Date.now()) as JobRow | null
      if (!row) return null
      this.db.db
        .query("UPDATE jobs SET status = 'active', updated_at = ?, attempts = attempts + 1 WHERE id = ?")
        .run(Date.now(), row.id)
      return mapJob({ ...row, status: "active", attempts: row.attempts + 1 })
    })
  }

  async complete(id: string): Promise<void> {
    this.db.db.query("UPDATE jobs SET status = 'done', updated_at = ? WHERE id = ?").run(Date.now(), id)
  }

  async fail(id: string, error: unknown): Promise<void> {
    this.db.db
      .query("UPDATE jobs SET status = 'failed', updated_at = ?, error_json = ? WHERE id = ?")
      .run(Date.now(), JSON.stringify({ message: String(error) }), id)
  }

  async cancelForPayload(key: string, value: string, reason?: string): Promise<number> {
    const rows = this.db.db.query("SELECT id, payload_json FROM jobs WHERE status = 'pending'").all() as Array<{ id: string; payload_json: string }>
    let cancelled = 0
    for (const r of rows) {
      const payload = JSON.parse(r.payload_json) as Record<string, unknown>
      if (payload[key] === value) {
        this.db.db
          .query("UPDATE jobs SET status = 'failed', updated_at = ?, error_json = ? WHERE id = ?")
          .run(Date.now(), JSON.stringify({ message: reason ?? "cancelled" }), r.id)
        cancelled += 1
      }
    }
    return cancelled
  }

  async cancel(id: string, reason?: string): Promise<boolean> {
    const row = this.db.db.query("SELECT status FROM jobs WHERE id = ?").get(id) as { status: JobStatus } | null
    if (!row || row.status !== "pending") return false
    this.db.db
      .query("UPDATE jobs SET status = 'failed', updated_at = ?, error_json = ? WHERE id = ?")
      .run(Date.now(), JSON.stringify({ message: reason ?? "cancelled" }), id)
    return true
  }

  async stats(): Promise<{ pending: number; active: number; done: number; failed: number }> {
    const rows = this.db.db.query("SELECT status, COUNT(*) as n FROM jobs GROUP BY status").all() as Array<{ status: JobStatus; n: number }>
    const out = { pending: 0, active: 0, done: 0, failed: 0 }
    for (const r of rows) out[r.status] = Number(r.n)
    return out
  }
}
