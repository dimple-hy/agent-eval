import { expect, test } from "bun:test"
import { createRuntime } from "../../apps/server/src/runtime"
import { experimentBudgetState } from "../../apps/server/src/budget"
import { createTestEnv, drainQueue, type TestEnv } from "../helpers"

async function start(env: TestEnv, variables: Record<string, unknown> = {}) {
  const agent = env.runtime.db.listAgentConfigs().find(a => a.adapter === "demo" && a.name === "Demo Agent·正常")!
  const response = await env.request.post("/api/experiments").send({
    name: "recovery", type: "single", taskVersionIds: ["DESIGN-L2-002"], repeatCount: 1,
    variants: [{label: "A", agentConfigId: agent.id, variables}],
  })
  expect(response.status).toBe(201)
  const experimentId = response.body.experiment.id as string
  expect((await env.request.post(`/api/experiments/${experimentId}/start`)).status).toBe(200)
  const trial = env.runtime.db.listTrials({experimentId, limit: -1})[0]!
  return {experimentId, trialId: trial.id}
}

test("磁盘队列重建运行时后恢复待执行任务，只执行一次并完成评价", async () => {
  const env = createTestEnv()
  try {
    const {trialId, experimentId} = await start(env)
    const config = env.runtime.config
    env.runtime.close()
    env.runtime = createRuntime(config, {seed: false})
    await drainQueue(env.runtime)
    const trial = env.runtime.db.getTrial(trialId)!
    expect(trial.status).toBe("done")
    expect(trial.evaluatedAt).toBeDefined()
    expect(env.runtime.db.getExperiment(experimentId)?.status).toBe("completed")
    expect(env.runtime.db.db.query("SELECT count(*) n FROM trial_attempts WHERE trial_id=?").get(trialId)).toEqual({n: 1})
    expect(await env.runtime.queue.stats()).toEqual({pending: 0, active: 0, done: 2, failed: 0})
  } finally {env.runtime.close(); env.cleanup()}
})

test("停止未执行实验仍评价取消试次，重复停止不重复安排评价", async () => {
  const env = createTestEnv()
  try {
    const {trialId, experimentId} = await start(env)
    expect((await env.request.post(`/api/experiments/${experimentId}/stop`)).status).toBe(200)
    expect((await env.request.post(`/api/experiments/${experimentId}/stop`)).status).toBe(200)
    await drainQueue(env.runtime)
    expect(env.runtime.db.getTrial(trialId)?.status).toBe("aborted")
    expect(env.runtime.db.getTrial(trialId)?.evaluatedAt).toBeDefined()
    expect(env.runtime.db.getExperiment(experimentId)?.status).toBe("stopped")
    expect(env.runtime.db.db.query("SELECT count(*) n FROM evaluation_runs WHERE trial_id=?").get(trialId)).toEqual({n: 1})
    expect(env.runtime.db.db.query("SELECT count(*) n FROM trial_attempts WHERE trial_id=?").get(trialId)).toEqual({n: 0})
  } finally {env.cleanup()}
})

test("运行中取消向适配器传播信号并归档轨迹，随后完成评价", async () => {
  const env = createTestEnv()
  let pending: Promise<void> | undefined
  try {
    const {trialId} = await start(env, {demo: {delayMs: 10000}})
    const {queue, executionWorker, db} = env.runtime
    const job = (await queue.claim("execute"))!
    pending = queue.runClaimed(job, () => executionWorker.runTrial(trialId))
    for (let i = 0; i < 100 && db.getTrial(trialId)?.status !== "running"; i++) await Bun.sleep(1)
    expect(executionWorker.isActive(trialId)).toBe(true)
    const started = db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=?").get(trialId) as {snapshot_json: string} | null
    expect(started).not.toBeNull()
    expect(JSON.parse(started!.snapshot_json).result.status).toBe("running")
    expect(db.getTraceEvents(trialId).some(event => event.type === "session.start")).toBe(true)
    const aborted = await env.request.post(`/api/trials/${trialId}/abort`)
    expect(aborted.status).toBe(200)
    expect(aborted.body.aborting).toBe(true)
    await pending
    await drainQueue(env.runtime)
    expect(db.getTrial(trialId)?.status).toBe("aborted")
    expect(db.getTrial(trialId)?.evaluatedAt).toBeDefined()
    expect(db.getTraceEvents(trialId).some(event => event.type === "session.end")).toBe(true)
    expect(db.getTraceEvents(trialId).filter(event => event.type === "session.start")).toHaveLength(1)
    expect(executionWorker.activeCount()).toBe(0)
  } finally {
    for (const row of env.runtime.db.listTrials({limit: -1})) env.runtime.executionWorker.abort(row.id)
    if(pending) await pending
    env.cleanup()
  }
})

test("运行中失联保留已有轨迹，不重复执行远端，重复恢复只安排一次评价", async () => {
  const env = createTestEnv()
  try {
    const {trialId, experimentId} = await start(env)
    const {queue, db} = env.runtime
    const job = (await queue.claim("execute"))!
    db.updateTrial(trialId, {status: "running", startedAt: Date.now()})
    db.insertTraceEvents([{trialId, traceId: "crash", seq: 0, ts: Date.now(), type: "session.start", data: {sessionId: "remote-existing"}}])
    db.db.query("UPDATE jobs SET updated_at=0 WHERE id=?").run(job.id)
    queue.recoverExpired()
    queue.recoverExpired()
    expect(db.getTrial(trialId)?.status).toBe("failed")
    expect(db.getTrial(trialId)?.agentError?.message).toContain("远端会话状态未知")
    expect(db.getTraceEvents(trialId)).toHaveLength(1)
    const interrupted = db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=?").get(trialId) as {snapshot_json: string} | null
    expect(interrupted).not.toBeNull()
    expect(JSON.parse(interrupted!.snapshot_json)).toMatchObject({attempt: 1, result: {status: "failed"}})
    expect(JSON.parse(interrupted!.snapshot_json).usage).toBeUndefined()
    expect(experimentBudgetState(db, db.getExperiment(experimentId)!).unknownAttempts).toBe(1)
    expect(await queue.claim("execute")).toBeNull()
    expect((await queue.stats()).pending).toBe(1)
    await drainQueue(env.runtime)
    expect(db.getExperiment(experimentId)?.status).toBe("completed")
    expect(db.db.query("SELECT count(*) n FROM evaluation_runs WHERE trial_id=?").get(trialId)).toEqual({n: 1})
  } finally {env.cleanup()}
})

test("开始执行前反复失联达到作业上限后收敛失败，不无限重新认领", async () => {
  const env = createTestEnv()
  try {
    const {trialId} = await start(env)
    const {queue, db} = env.runtime
    const job = (await queue.claim("execute"))!
    db.db.query("UPDATE jobs SET max_attempts=1,updated_at=0 WHERE id=?").run(job.id)
    queue.recoverExpired()
    expect(await queue.claim("execute")).toBeNull()
    expect(db.getTrial(trialId)?.status).toBe("failed")
    expect((await queue.stats()).pending).toBe(1)
    await drainQueue(env.runtime)
    expect(db.getTrial(trialId)?.evaluatedAt).toBeDefined()
  } finally {env.cleanup()}
})

test("过期认领者不能回写试次或覆盖新认领者的作业终态", async () => {
  const env = createTestEnv()
  try {
    const {trialId} = await start(env)
    const {queue, db} = env.runtime
    const old = (await queue.claim("execute"))!
    db.db.query("UPDATE jobs SET updated_at=0 WHERE id=?").run(old.id)
    queue.recoverExpired()
    const current = (await queue.claim("execute"))!
    await queue.runClaimed(current, async () => {queue.write(() => db.updateTrial(trialId, {status: "done"}))})
    await expect(queue.runClaimed(old, async () => {
      queue.write(() => db.updateTrial(trialId, {status: "failed"}))
    })).rejects.toThrow("租约")
    expect(db.getTrial(trialId)?.status).toBe("done")
    expect(db.db.query("SELECT status,attempts FROM jobs WHERE id=?").get(old.id)).toEqual({status: "done", attempts: 2})
  } finally {env.cleanup()}
})

test("评价重试耗尽追加未核实记录，保留原评价并可结束实验", async () => {
  const env = createTestEnv()
  try {
    const {trialId} = await start(env)
    const {queue, db} = env.runtime
    await drainQueue(env.runtime)
    const original = db.db.query("SELECT * FROM evaluation_runs WHERE trial_id=?").get(trialId) as {report_json: string}
    const retry = queue.enqueueSync("evaluate", {trialId}, {maxAttempts: 1})
    await queue.claim("evaluate")
    db.db.query("UPDATE jobs SET updated_at=0 WHERE id=?").run(retry.id)
    queue.recoverExpired()
    queue.recoverExpired()
    const rows = db.db.query("SELECT * FROM evaluation_runs WHERE trial_id=? ORDER BY rowid").all(trialId) as Array<{report_json: string}>
    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual(original)
    const report = JSON.parse(rows[1]!.report_json)
    expect(report.verdict).toBe("unverified")
    expect(report.score).toBeNull()
    expect(report.formal).toBe(false)
    expect(await queue.claim("evaluate")).toBeNull()
  } finally {env.cleanup()}
})
