import { randomUUID } from "node:crypto"
import { networkInterfaces } from "node:os"
import { loadConfig } from "./config"
import { createRuntime } from "./runtime"

const config = loadConfig()
const runtime = createRuntime(config)
const { app, ctx, queue, executionWorker, evaluationWorker, db } = runtime

const busy = new Set<string>()

async function dispatch(type: "execute" | "evaluate") {
  if (busy.has(type)) return
  busy.add(type)
  let job: Awaited<ReturnType<typeof queue.claim>> = null
  try {
    job = await queue.claim(type)
    if (!job) return
    const trialId = String(job.payload.trialId)
    await queue.runClaimed(job, async () => {
      if (type === "execute") await executionWorker.runTrial(trialId)
      else if (!db.getTrial(trialId)?.evaluatedAt) await evaluationWorker.runTrial(trialId)
    })
  } catch (error) {
    if (job) {
      const current=db.db.query("SELECT status,attempts FROM jobs WHERE id=?").get(job.id) as {status:string;attempts:number}
      if (current.status === "failed" && current.attempts === job.attempts) {
        const trialId=String(job.payload.trialId)
        if (type === "execute") {
          const trial=db.getTrial(trialId)
          if (trial && !trial.evaluatedAt) {
            db.tx(() => {
              db.updateTrial(trialId,{status:"failed",finishedAt:Date.now(),agentError:{kind:"infra_error",message:String(error)}})
              queue.enqueueSync("evaluate",{trialId})
            })
          }
        } else {
          db.tx(() => {
            const trial=db.getTrial(trialId)
            if (trial) {
              db.db.query("INSERT INTO evaluation_runs VALUES (?,?,?,?)").run(randomUUID(),trialId,Date.now(),JSON.stringify({
                verdict:"unverified",score:null,coverage:0,formal:false,records:[],error:String(error),executionStatus:trial.status,configCheck:trial.configCheck,
                policyHash:"evaluation-error",summary:{trialId,score:0,formal:false,coverageRate:0,pass:false,passScore:70,byMetric:[]}}))
              db.markEvaluated(trialId,Date.now())
            }
          })
          const trial=db.getTrial(trialId)
          if (trial) {
            const trials=db.listTrials({experimentId:trial.experimentId,limit:-1})
            if(trials.every(t=>t.evaluatedAt && ["done","failed","aborted","budget-exceeded"].includes(t.status))) db.setExperimentStatus(trial.experimentId,"completed")
          }
        }
      }
    }
    console.error("[scheduler] 作业失败",error)
  } finally {
    busy.delete(type)
  }
}

let lastRecovery = 0
async function tick(): Promise<void> {
  if (Date.now() - lastRecovery >= 10000) {
    queue.recoverExpired()
    lastRecovery = Date.now()
  }
  await Promise.all([dispatch("execute"), dispatch("evaluate")])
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
server.on("error", error => {
  console.error("[server] 启动失败",error)
  clearInterval(scheduler)
  db.close()
  process.exitCode=1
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
