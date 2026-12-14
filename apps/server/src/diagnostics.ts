import { Router } from "express"
import { randomUUID, createHash } from "node:crypto"
import { parseTaskYaml } from "@octoagent-eval/task-schema"
import type { ApiContext } from "./routes"
import { runPreflight } from "./preflight"
import { buildExpectedConfig } from "./ports"
import { latestReport } from "./reports"

export class AcceptanceError extends Error {
  constructor(public readonly status: number, message: string, public readonly preflight?: Awaited<ReturnType<typeof runPreflight>>) {super(message)}
}

export function createDiagnosticsRouter(ctx: ApiContext) {
  const router = Router()
  const {db, store, queue} = ctx
  db.db.exec("CREATE TABLE IF NOT EXISTS diagnostic_runs (experiment_id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, created_at INTEGER NOT NULL)")
  router.post("/diagnostics", async (req, res, next) => {
    try {
      const agent = typeof req.body?.agentConfigId === "string" && db.getAgentConfig(req.body.agentConfigId)
      const task = typeof req.body?.taskId === "string" && db.getTaskVersions(req.body.taskId)[0]
      if (!agent || !task) {res.status(400).json({error:{message:"请选择 Agent 和任务"}});return}
      res.json(await runPreflight(ctx, {mode:"debug",taskVersionIds:[task.id],variants:[{label:agent.name,agentConfigId:agent.id}]}))
    } catch(error) {next(error)}
  })
  router.post("/diagnostics/octoagent/acceptance", async (req, res, next) => {
    try {
      if (req.body?.unlimitedTokens !== undefined && typeof req.body.unlimitedTokens !== "boolean") {
        res.status(400).json({error:{message:"unlimitedTokens必须为boolean"}}); return
      }
      res.status(201).json(await startOctoagentAcceptance(ctx,String(req.body?.agentConfigId ?? ""), {unlimitedTokens: req.body?.unlimitedTokens === true}))
    } catch(error) {
      if(error instanceof AcceptanceError) {res.status(error.status).json({error:{message:error.message},...error.preflight});return}
      next(error)
    }
  })
  router.get("/diagnostics/acceptance", (_req,res) => {
    const runs = db.db.query("SELECT * FROM diagnostic_runs ORDER BY created_at DESC LIMIT 20").all() as {experiment_id:string;agent_id:string;created_at:number}[]
    res.json({items:runs.map(run => acceptanceResult(ctx,run.experiment_id))})
  })
  return router
}

export async function startOctoagentAcceptance(ctx:ApiContext,agentConfigId:string, options: {unlimitedTokens?: boolean} = {}) {
      const {db,store,queue}=ctx
      const agent = db.getAgentConfig(agentConfigId)
      if (!agent || agent.adapter !== "octoagent" || !agent.capabilities.fileInput || !ctx.config.octoagent.baseURL) {
        throw new AcceptanceError(400,"请选择真实 OctoAgent，并配置 OCTOAGENT_BASE_URL")
      }
      // 不将期望 nonce 发到提示词里，以验证输入读取、工作目录与文件采集。
      const nonce = randomUUID()
      const bytes = Buffer.from(JSON.stringify({nonce}))
      const sha256 = createHash("sha256").update(bytes).digest("hex")
      const version = (db.getTaskVersions("SYS-OCTO-ACCEPT")[0]?.version ?? 0) + 1
      const task = parseTaskYaml(`id: SYS-OCTO-ACCEPT
version: ${version}
name: OctoAgent 真实接入验收
module: external
difficulty: L1
input:
  prompt: '读取当前工作目录 probe-input.json，将其中 nonce 原样写到新文件 eval-probe.json，格式为 {"nonce":"读取到的值"}。完成后结束。'
execution:
  mode: api
  timeout_seconds: 120
  max_infra_retries: 0
  interaction: single-turn
budget:
  tokens: 10000
  target_duration_seconds: 120
expected:
  required_outputs: [eval-probe.json]
evaluators:
  - key: nonce
    evaluator_id: json-assert
    metric_id: Q02
    is_required: true
    params:
      path: eval-probe.json
      assert: "nonce == '${nonce}'"
scoring:
  profile: default-v1
`).task!
      task.attachments = [{path:"probe-input.json",sha256,size:bytes.length}]
      const preflight = await runPreflight(ctx, {mode:"debug",taskVersionIds:[],variants:[{label:agent.name,agentConfigId:agent.id}]})
      if (!preflight.ok) throw new AcceptanceError(409,"接入检查失败",preflight)
      const experimentId = randomUUID(), variantId = randomUUID(), trialId = randomUUID()
      db.tx(() => {
        store.writeAsset(sha256, bytes)
        db.upsertTaskSet({id:"diagnostics",name:"系统接入验收",category:"diagnostics",description:"独立接入验收，不计入正式能力任务"})
        db.insertTaskVersion(task,task.attachments,task.evaluators,"diagnostics")
        db.insertExperiment({id:experimentId,name:"接入验收 · " + agent.name,type:"single",mode:"debug",taskVersionIds:[task.id],
          taskVersions:{[task.id]:version},repeatCount:1,budget:{maxDurationSeconds:120, ...(options.unlimitedTokens ? {unlimitedTokens: true} : {})},scoringProfileId:"default-v1",passScore:70,evidenceCoverageRequired:true,
          variants:[{id:variantId,label:agent.name,agentConfigId:agent.id,agentConfigSnapshot:agent.configSnapshot,variables:{}}]})
        db.insertTrial({id:trialId,experimentId,variantId,taskVersionId:task.id,taskVersion:version,repeatIndex:1,expectedConfig:buildExpectedConfig(agent,{})})
        queue.enqueueSync("execute",{trialId})
        db.setExperimentStatus(experimentId,"running")
        db.db.query("INSERT INTO diagnostic_runs VALUES (?,?,?)").run(experimentId,agent.id,Date.now())
      })
      return {experimentId,trialId,message:"已提交真实任务，将调用所选模型；结果以执行证据为准"}
}

export function acceptanceResult(ctx:ApiContext,experimentId:string) {
  const run=ctx.db.db.query("SELECT * FROM diagnostic_runs WHERE experiment_id=?").get(experimentId) as {experiment_id:string;agent_id:string;created_at:number}|null
  if(!run) return null
  const trial=ctx.db.listTrials({experimentId,limit:-1})[0]
  const report=trial && latestReport(ctx.db,trial.id)
  const trace=trial ? ctx.db.getTraceEvents(trial.id) : []
  const artifacts=trial ? ctx.db.getArtifacts(trial.id) : []
  return {...run,trialId:trial?.id,status:trial?.status,verdict:report?.verdict ?? "pending",
    stages:{session:trace.some(e=>e.type === "session.start"),completion:trial?.status === "done",
      artifacts:artifacts.some(a=>a.path.endsWith("eval-probe.json")),config:trial?.configCheck ?? "pending"},
    accepted:report?.verdict === "passed" && report.formal}
}
