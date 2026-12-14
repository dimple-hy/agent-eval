import { AsyncLocalStorage } from "node:async_hooks"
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
  private readonly activeJob = new AsyncLocalStorage<Job>()
  private readonly leaseMs = 60_000

  constructor(private readonly db: EvalDB) {}

  write<T>(fn: () => T): T {
    return this.db.tx(() => {
      const job = this.activeJob.getStore()
      if (job && !this.db.db.query(
        "SELECT id FROM jobs WHERE id = ? AND status = 'active' AND attempts = ? AND updated_at > ?",
      ).get(job.id, job.attempts, Date.now() - this.leaseMs)) throw new Error("作业租约已过期")
      return fn()
    })
  }

  async runClaimed(job: Job, fn: () => Promise<void>): Promise<void> {
    const heartbeat = setInterval(() => {
      this.db.db.query("UPDATE jobs SET updated_at = ? WHERE id = ? AND attempts = ? AND status = 'active' AND updated_at > ?")
        .run(Date.now(), job.id, job.attempts, Date.now() - this.leaseMs)
    }, this.leaseMs / 3)
    try {
      await this.activeJob.run(job, async () => {
        await fn()
        this.write(() => this.db.db.query("UPDATE jobs SET status = 'done', updated_at = ? WHERE id = ?").run(Date.now(), job.id))
      })
    } catch (err) {
      this.db.db.query("UPDATE jobs SET status = 'failed', error_json = ? WHERE id = ? AND attempts = ? AND status = 'active' AND updated_at > ?")
        .run(JSON.stringify({message: String(err)}), job.id, job.attempts, Date.now() - this.leaseMs)
      throw err
    } finally {
      clearInterval(heartbeat)
    }
  }

  recoverExpired(): void {
    this.db.tx(() => {
      const expired = this.db.db.query("SELECT * FROM jobs WHERE status = 'active' AND updated_at <= ?").all(Date.now() - this.leaseMs) as JobRow[]
      for (const row of expired) {
        const trialId = String(mapJob(row).payload.trialId)
        const trial = this.db.getTrial(trialId)
        if (!trial) {
          this.db.db.query("UPDATE jobs SET status = 'failed' WHERE id = ?").run(row.id)
          continue
        }
        if (row.type === "evaluate" && row.attempts >= row.max_attempts) {
          this.db.db.query("UPDATE jobs SET status='failed',error_json=? WHERE id=?").run(JSON.stringify({message:"评价进程多次失联"}),row.id)
          this.db.db.query("INSERT INTO evaluation_runs VALUES (?,?,?,?)").run(randomUUID(),trialId,Date.now(),JSON.stringify({
            verdict:"unverified",score:null,coverage:0,formal:false,records:[],error:"评价进程多次失联",policyHash:"evaluation-error",
            summary:{trialId,score:0,formal:false,coverageRate:0,pass:false,passScore:70,byMetric:[]}}))
          this.db.markEvaluated(trialId,Date.now())
          continue
        }
        if (row.type === "evaluate" || ((trial.status === "created" || trial.status === "queued") && row.attempts < row.max_attempts)) {
          this.db.db.query("UPDATE jobs SET status = 'pending', run_at = ? WHERE id = ?").run(Date.now(), row.id)
          continue
        }
        if (trial.status === "running" || trial.status === "collecting") {
          const attempt = trial.infraRetryCount + 1
          const patch = {status: "failed" as const, attempt, finishedAt: Date.now(), agentError: {kind: "infra_error", message: "执行进程失联，远端会话状态未知"}}
          // Record even legacy executions that crashed before durable attempt-start records existed.
          const previous = this.db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=? AND attempt_no=?")
            .get(trialId, attempt) as {snapshot_json: string} | null
          const snapshot = {...(previous ? JSON.parse(previous.snapshot_json) : {}), attempt, startedAt: trial.startedAt,
            workspaceDir: trial.workspaceDir, finishedAt: patch.finishedAt, result: patch,
            trace: this.db.getTraceEvents(trialId), artifacts: this.db.getArtifacts(trialId)}
          this.db.db.query("INSERT INTO trial_attempts VALUES (?, ?, ?) ON CONFLICT(trial_id,attempt_no) DO UPDATE SET snapshot_json=excluded.snapshot_json")
            .run(trialId, attempt, JSON.stringify(snapshot))
          this.db.updateTrial(trialId, patch)
        } else if (trial.status === "created" || trial.status === "queued") {
          this.db.updateTrial(trialId, {status: "failed", finishedAt: Date.now(), agentError: {kind: "infra_error", message: "执行作业在开始前多次失联，已达到重试上限"}})
        }
        this.db.db.query("UPDATE jobs SET status = 'failed' WHERE id = ?").run(row.id)
        const queued = this.db.db.query("SELECT id FROM jobs WHERE type='evaluate' AND json_extract(payload_json, '$.trialId')=? AND status IN ('pending','active')").get(trialId)
        if (!trial.evaluatedAt && !queued) this.enqueueSync("evaluate", {trialId})
      }
      this.db.db.query(`UPDATE experiments SET status='completed' WHERE status='running'
        AND EXISTS(SELECT 1 FROM trials t WHERE t.experiment_id=experiments.id)
        AND NOT EXISTS(SELECT 1 FROM trials t WHERE t.experiment_id=experiments.id AND
          (t.evaluated_at IS NULL OR t.status NOT IN ('done','failed','aborted','budget-exceeded')))` ).run()
    })
  }

  async enqueue(type: JobType, payload: Record<string, unknown>, opts?: { maxAttempts?: number; delayMs?: number }): Promise<Job> {
    return this.enqueueSync(type, payload, opts)
  }

  enqueueSync(type: JobType, payload: Record<string, unknown>, opts?: { maxAttempts?: number; delayMs?: number }): Job {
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
