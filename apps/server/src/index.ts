import { join } from "node:path"
import { networkInterfaces } from "node:os"
import { loadConfig } from "./config"
import { createRuntime } from "./runtime"

const config = loadConfig()
const runtime = createRuntime(config)
const { app, ctx, queue, executionWorker, evaluationWorker, db } = runtime

async function tick(): Promise<void> {
  const execJob = await queue.claim("execute")
  if (execJob) {
    const trialId = execJob.payload.trialId as string
    try {
      await executionWorker.runTrial(trialId)
      await queue.complete(execJob.id)
    } catch (err) {
      console.error(`[scheduler] execute ${trialId} 失败:`, err)
      await queue.fail(execJob.id, err)
    }
  }
  const evalJob = await queue.claim("evaluate")
  if (evalJob) {
    const trialId = evalJob.payload.trialId as string
    try {
      await evaluationWorker.runTrial(trialId)
      await queue.complete(evalJob.id)
    } catch (err) {
      console.error(`[scheduler] evaluate ${trialId} 失败:`, err)
      await queue.fail(evalJob.id, err)
    }
  }
}

const server = app.listen(config.port, () => {
  console.log(`[octoagent-eval] server listening on http://localhost:${config.port}`)
  const nets = networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] ?? []) {
      if (ni.family === "IPv4" && !ni.internal) {
        console.log(`[octoagent-eval] LAN 访问: http://${ni.address}:${config.port}`)
      }
    }
  }
  console.log(`[octoagent-eval] data dir: ${config.dataDir}`)
})

const scheduler = setInterval(() => {
  tick().catch((err) => console.error("[scheduler] tick 失败:", err))
}, 120)

async function shutdown(signal: string): Promise<void> {
  console.log(`[octoagent-eval] 收到 ${signal},正在退出……`)
  clearInterval(scheduler)
  server.close()
  await queue.stats().catch(() => {})
  db.close()
  process.exit(0)
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))

export { runtime, app, ctx }
