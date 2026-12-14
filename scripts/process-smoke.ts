import assert from "node:assert/strict"
import { createServer } from "node:net"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { parseArgs } from "node:util"
import { Database } from "bun:sqlite"

// Actual child processes and HTTP; Demo execution is intentional and never reported as remote evidence.
const {values} = parseArgs({options: {output: {type: "string"}}})
const root = resolve(import.meta.dir, "..")
const output = resolve(values.output ?? join(root, "data/process-acceptance", new Date().toISOString().replace(/[:.]/g, "-")))
mkdirSync(output, {recursive: true})
const dataDir = mkdtempSync(join(tmpdir(), "agent-eval-process-"))
const port = await new Promise<number>((resolve, reject) => {
  const probe = createServer()
  probe.once("error", reject)
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address()
    if (!address || typeof address === "string") return reject(new Error("No TCP port"))
    probe.close(() => resolve(address.port))
  })
})
const base = `http://127.0.0.1:${port}`
const children: ReturnType<typeof Bun.spawn>[] = []
const events: unknown[] = []
const summary = {source: "real-process-demo-adapter", startedAt: new Date().toISOString(), dataDir, base, status: "running", events}
function start() {
  const child = Bun.spawn([process.execPath, "run", "apps/server/src/index.ts"], {
    cwd: root,
    env: {...process.env, PORT: String(port), EVAL_DATA_DIR: dataDir, AUTO_SEED_DEMO_AGENT: "true", AUTO_SEED_TASKS: "true",
      OCTOAGENT_BASE_URL: "", HTTP_BRIDGE_BASE_URL: "", AI_JUDGE_BASE_URL: "", AI_JUDGE_API_KEY: "", AI_JUDGE_MODEL: "", AI_JUDGE_STUB_MODE: "skip"},
    stdout: Bun.file(join(output, `server-${children.length}.log`)), stderr: "pipe",
  })
  children.push(child)
  events.push({action: "start", pid: child.pid, at: Date.now()})
  return child
}
async function waitFor<T>(label: string, read: () => Promise<T | undefined>, timeout = 15000): Promise<T> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await read()
    if (result !== undefined) return result
    await Bun.sleep(100)
  }
  throw new Error("Timed out: " + label)
}
async function api(path: string, body?: unknown) {
  const response = await fetch(base + "/api" + path, {signal: AbortSignal.timeout(5000),
    ...(body === undefined ? {} : {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)})})
  assert(response.ok, `${path}: HTTP ${response.status}`)
  return response.json() as Promise<any>
}
async function ready() {
  await waitFor("server readiness", async () => {
    try {return (await api("/health")).ok ? true : undefined} catch {return undefined}
  })
}
async function stop(child: ReturnType<typeof Bun.spawn>, signal: "SIGKILL" | "SIGTERM") {
  child.kill(signal)
  await child.exited
  events.push({action: signal, pid: child.pid, at: Date.now()})
}
function persisted(trialId: string) {
  const db = new Database(join(dataDir, "eval.db"), {readonly: true})
  try {
    return {
      attempts: (db.query("SELECT count(*) n FROM trial_attempts WHERE trial_id=?").get(trialId) as {n:number}).n,
      evaluations: (db.query("SELECT count(*) n FROM evaluation_runs WHERE trial_id=?").get(trialId) as {n:number}).n,
      jobs: db.query("SELECT type,status,attempts FROM jobs WHERE json_extract(payload_json,'$.trialId')=? ORDER BY created_at").all(trialId),
    }
  } finally {db.close()}
}
try {
  let server = start()
  await ready()
  const duplicate = start()
  assert.notEqual(await duplicate.exited, 0, "Duplicate port must fail")
  await ready()
  events.push({case: "duplicate-start", status: "passed"})
  const agents = (await api("/agents")).agents as Array<{id:string;adapter:string;name:string}>
  const normal = agents.find(a => a.adapter === "demo" && a.name === "Demo Agent·正常")!
  const timeout = agents.find(a => a.adapter === "demo" && a.name === "Demo Agent·超时")!
  assert(normal && timeout)
  async function experiment(agentId: string, name: string) {
    const result = await api("/experiments", {name, taskVersionIds: ["DESIGN-L2-002"], repeatCount: 1,
      variants: [{label: "A", agentConfigId: agentId}]})
    return result.experiment.id as string
  }
  async function trial(experimentId: string) {
    return (await api(`/experiments/${experimentId}`)).trials[0]
  }
  async function settled(experimentId: string, timeoutMs = 15000) {
    return waitFor("evaluated trial", async () => {
      const row = await trial(experimentId)
      return row?.evaluatedAt ? row : undefined
    }, timeoutMs)
  }
  const completed = await experiment(normal.id, "process-restart-completed")
  await api(`/experiments/${completed}/start`, {})
  const original = await settled(completed)
  assert.equal(original.status, "done")
  const before = persisted(original.id)
  await stop(server, "SIGTERM")
  server = start()
  await ready()
  assert.deepEqual(persisted(original.id), before, "Restart must retain history")
  assert.equal((await trial(completed)).status, "done")
  events.push({case: "completed-restart", status: "passed", trialId: original.id, ...before})

  const cancelled = await experiment(timeout.id, "process-cancel")
  await api(`/experiments/${cancelled}/start`, {})
  await waitFor("running cancellation", async () => (await trial(cancelled))?.status === "running" ? true : undefined)
  await api(`/experiments/${cancelled}/stop`, {})
  const aborted = await settled(cancelled)
  assert.equal(aborted.status, "aborted")
  assert.equal((await api(`/experiments/${cancelled}`)).experiment.status, "stopped")
  assert.equal(persisted(aborted.id).evaluations, 1)
  events.push({case: "running-cancel", status: "passed", trialId: aborted.id, ...persisted(aborted.id)})

  const crashed = await experiment(timeout.id, "process-kill-running")
  await api(`/experiments/${crashed}/start`, {})
  await waitFor("running crash", async () => (await trial(crashed))?.status === "running" ? true : undefined)
  await stop(server, "SIGKILL")
  server = start()
  await ready()
  console.log("Waiting for real 60-second lease expiry after SIGKILL; no database clock injection.")
  const recovered = await settled(crashed, 85000)
  assert.equal(recovered.status, "failed")
  assert.match(recovered.agentError?.message ?? "", /远端会话状态未知/)
  const state = persisted(recovered.id)
  assert.equal(state.attempts, 1, "Running session must not be executed again")
  assert.equal(state.evaluations, 1)
  const detail = await api(`/trials/${recovered.id}`)
  assert(detail.traceEvents.some((event: {type:string}) => event.type === "session.start"), "Crash must preserve session trace")
  assert.equal(detail.attempts[0].usage, undefined, "Unknown crash usage must remain unknown")
  assert.equal((await api(`/experiments/${crashed}`)).experiment.status, "completed")
  events.push({case: "sigkill-lease-recovery", status: "passed", trialId: recovered.id, ...state})
  summary.status = "passed"
} catch (error) {
  summary.status = "failed"
  events.push({error: String(error)})
  process.exitCode = 1
} finally {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) await stop(child, "SIGTERM")
    const stderr = await new Response(child.stderr instanceof ReadableStream ? child.stderr : null).text()
    writeFileSync(join(output, `server-${children.indexOf(child)}.stderr.log`), stderr)
  }
  writeFileSync(join(output, "summary.json"), JSON.stringify({...summary, finishedAt: new Date().toISOString(), cleanup: "All owned server processes stopped; isolated data retained for evidence."}, null, 2))
  console.log(`Process acceptance: ${summary.status}\nEvidence: ${join(output, "summary.json")}`)
}
