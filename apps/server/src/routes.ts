import {taskProvenanceErrors} from './task-provenance'
import { taskErrors } from "./routes-benchmarks"
import { experimentBudgetState } from "./budget"
import { copyExperiment, policyErrors, taskStatus } from "./experiment-policy"
import { runPreflight } from "./preflight"
import { latestReport, sampleSummary } from "./reports"
import { randomUUID, createHash } from "node:crypto"
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express"
import { z } from "zod"
import { ADAPTER_TYPES, type AgentCapabilities, type AgentConfig, type TrialStatus } from "@octoagent-eval/protocol"
import { checkCapabilities } from "@octoagent-eval/adapters"
import { parseTaskYaml, importTaskFromYaml, serializeTaskYaml, rawAttachmentPaths, parseTaskDefinition, dumpTaskDefinition } from "@octoagent-eval/task-schema"
import { judgeTask } from "./judgment"
import type { CriterionEvaluation, ScoringProfile } from "@octoagent-eval/protocol"
import { computeTrialScore, summarizeScores } from "@octoagent-eval/scoring"
import type { EvalDB } from "./db"
import type { ArtifactStore } from "./storage"
import type { SqliteQueue } from "./queue"
import type { ExecutionWorker } from "@octoagent-eval/execution-worker"
import type { EvaluationWorker } from "@octoagent-eval/evaluation-worker"
import type { EvaluatorRegistry, JudgeCalibrationApproval } from "@octoagent-eval/evaluator"
import type { ServerConfig } from "./config"
import { buildExpectedConfig } from "./ports"
import { regressionReason } from "./paired"

export interface ApiContext {
  db: EvalDB
  store: ArtifactStore
  queue: SqliteQueue
  executionWorker: ExecutionWorker
  evaluationWorker: EvaluationWorker
  evaluators: EvaluatorRegistry
  judgeId?:string
  judgeCalibration?:JudgeCalibrationApproval
  judgeCalibrationIssue?:string
  config: ServerConfig
  startedAt: number
}

const TERMINAL: ReadonlySet<string> = new Set(["done", "failed", "aborted", "budget-exceeded"])

function asyncHandler(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    fn(req, res).catch(next)
  }
}

function badRequest(res: Response, message: string): void {
  res.status(400).json({ error: { code: "bad_request", message } })
}

function notFound(res: Response, message: string): void {
  res.status(404).json({ error: { code: "not_found", message } })
}

/** 读取路径参数 id(Express 4 + strict 下 params 可空) */
function pid(req: Request): string {
  const id = req.params.id
  if (!id) throw new Error("缺少路径参数 id")
  return id
}

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return s || `set-${Date.now()}`
}

const capabilitiesSchema = z.object({
  agent: z.string().optional(),
  module: z.enum(["design", "studio", "insight", "make", "harness", "external"]).default("external"),
  multiTurn: z.boolean().default(true),
  fileInput: z.boolean().default(true),
  imageInput: z.boolean().default(false),
  streamingEvents: z.boolean().default(true),
  contextMetrics: z.boolean().default(true),
  configInjection: z.boolean().default(true),
  faultInjection: z.boolean().default(false),
  crossSession: z.boolean().default(false),
})

const importSchema = z.object({
  taskSet: z
    .object({
      id: z.string().optional(),
      name: z.string().min(1),
      category: z.string().default("custom"),
      description: z.string().default(""),
    })
    .optional(),
  tasks: z.array(z.object({ yaml: z.string().min(1), sourcePath: z.string().optional() })).min(1),
})

const agentSchema = z.object({
  name: z.string().min(1),
  kind: z.string().default("agent"),
  adapter: z.enum(ADAPTER_TYPES),
  modelProviderId: z.string().optional(),
  modelId: z.string().optional(),
  harness: z.record(z.unknown()).default({}),
  skill: z.record(z.unknown()).default({}),
  capabilities: capabilitiesSchema,
})

const agentUpdateSchema = agentSchema.partial()

const experimentSchema = z.object({
  mode: z.enum(["debug", "formal"]).default("debug"),
  taskVersions: z.record(z.number().int().positive()).optional(),
  name: z.string().min(1),
  type: z.enum(["single", "ab"]).default("single"),
  taskVersionIds: z.array(z.string().min(1)).min(1),
  taskSetVersionId: z.string().optional(),
  repeatCount: z.number().int().positive().default(1),
  budget: z
    .object({
      tokens: z.number().positive().optional(),
      unlimitedTokens: z.boolean().optional(),
      totalTokens: z.number().positive().optional(),
      totalDurationSeconds: z.number().positive().optional(),
      tokenCostPerMillion: z.number().positive().optional(),
      maxCost: z.number().positive().optional(),
      maxDurationSeconds: z.number().positive().optional(),
    })
    .default({}),
  scoringProfileId: z.string().default("default-v1"),
  passScore: z.number().min(0).max(100).default(70),
  evidenceCoverageRequired: z.boolean().default(true),
  variants: z
    .array(
      z.object({
        label: z.string().min(1),
        agentConfigId: z.string().min(1),
        variables: z.record(z.unknown()).default({}),
      }),
    )
    .min(1),
})

function trialScoreOf(ctx: ApiContext, trialId: string, scoringProfileId: string, passScore: number, evidenceCoverageRequired: boolean) {
  const report = latestReport(ctx.db, trialId)
  if (report) return {...report.summary, score: report.score, formal: report.formal,
    coverageRate: report.coverage, pass: report.verdict === "passed", verdict: report.verdict}
  const scores = ctx.db.getScoresForTrial(trialId)
  if (scores.length === 0) return null
  const trial = ctx.db.getTrial(trialId)
  const exp = trial && ctx.db.getExperiment(trial.experimentId)
  const profile = exp ? ctx.db.experimentProfile(exp) : ctx.db.resolveProfile(scoringProfileId)
  return summarizeScores(trialId, scores, profile, { passScore, evidenceCoverageRequired })
}

export function computeExperimentSummary(ctx: ApiContext, experimentId: string) {
  const exp = ctx.db.getExperiment(experimentId)
  if (!exp) return null
  const trials = ctx.db.listTrials({ experimentId, limit: -1 })
  const profileId = exp.scoringProfileId
  const scored = trials
    .map((t) => ({ trial: t, summary: trialScoreOf(ctx, t.id, profileId, exp.passScore, exp.evidenceCoverageRequired) }))
    .filter((x): x is { trial: typeof trials[number]; summary: NonNullable<ReturnType<typeof trialScoreOf>> } => x.summary !== null)

  const completed = trials.filter((t) => TERMINAL.has(t.status) && t.evaluatedAt !== undefined).length
  const formal = sampleSummary(trials.map(t => latestReport(ctx.db, t.id)), trials.length)
  const passCount = formal.passed
  const scoreAvg = formal.scoreAvg
  const coverageRate = formal.coverageRate

  const scoreByVariant: Record<string, { scoreAvg: number | null; passRate: number; coverageRate: number; trials: number }> = {}
  for (const variant of exp.variants) {
    const group = sampleSummary(trials.filter(t => t.variantId === variant.id).map(t => latestReport(ctx.db, t.id)), trials.filter(t => t.variantId === variant.id).length)
    const vScored = scored.filter((s) => s.trial.variantId === variant.id)
    const vTrials = trials.filter((t) => t.variantId === variant.id)
    scoreByVariant[variant.id] = {
      scoreAvg: group.scoreAvg,
      passRate: group.passRate ?? 0,
      coverageRate: vScored.length ? vScored.reduce((a, s) => a + s.summary.coverageRate, 0) / vScored.length : 0,
      trials: vTrials.length,
    }
  }

  return {
    trialCount: trials.length,
    scoredCount: scored.length,
    completedCount: completed,
    passCount,
    passRate: formal.passRate ?? 0,
    decisionCoverage: formal.decisionCoverage,
    judgedCount: formal.judged,
    coverageRate,
    scoreAvg,
    scoreByVariant,
  }
}

export function createApiRouter(ctx: ApiContext): Router {
  const router = Router()
  const { db, store, queue } = ctx

  /* ----------------------------- Tasks ----------------------------- */

  router.post("/tasks/definition", (req,res) => {
    try {
      if (typeof req.body?.yaml === "string") res.json({definition:parseTaskDefinition(req.body.yaml)})
      else res.json({yaml:dumpTaskDefinition(req.body?.definition)})
    } catch {res.status(400).json({error:{message:"任务定义格式无效，请检查必填字段和评价规则"}})}
  })

  router.post(
    "/tasks/import",
    asyncHandler(async (req, res) => {
      const parsed = importSchema.safeParse(req.body)
      if (!parsed.success) return badRequest(res, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
      const body = parsed.data
      const taskSetDef = body.taskSet
        ? {
            id: body.taskSet.id ?? slug(body.taskSet.name),
            name: body.taskSet.name,
            category: body.taskSet.category,
            description: body.taskSet.description,
          }
        : { id: "imported", name: "导入任务集", category: "custom", description: "通过 API 导入" }
      db.upsertTaskSet(taskSetDef)

      const skipped: Array<{ id: string; version: number; reason: string }> = []
      const errors: Array<{ sourcePath?: string; message: string }> = []
      let imported = 0
      for (const item of body.tasks) {
        const r = importTaskFromYaml(item.yaml, { taskSetId: taskSetDef.id, assetRoot: ctx.config.benchmarksDir })
        if (!r.task) {
          errors.push({ sourcePath: item.sourcePath, message: (r.errors ?? ["未知错误"]).join("; ") })
          continue
        }
        const task = r.task
        if (db.taskVersionExists(task.id, task.version)) {
          skipped.push({ id: task.id, version: task.version, reason: "版本已存在(不可变)" })
          continue
        }
        const provenanceErrors=taskProvenanceErrors(db,task,{taskSetId:taskSetDef.id})
        if(provenanceErrors.length){errors.push({sourcePath:item.sourcePath,message:provenanceErrors.join('; ')});continue}
        for (const a of r.attachments ?? []) store.writeAsset(a.asset.sha256, a.content)
        db.insertTaskVersion(task, task.attachments, task.evaluators, taskSetDef.id)
        const previousMetadata=db.db.query('SELECT source_id,original_id,family FROM task_metadata WHERE task_id=? ORDER BY version DESC LIMIT 1').get(task.id) as {source_id:string|null;original_id:string|null;family:string}|null
        if(task.coverage||previousMetadata)db.db.query("INSERT INTO task_metadata(task_id,version,source_id,original_id,family,status) VALUES (?,?,?,?,?,'draft')").run(task.id,task.version,task.coverage?.sourceId??previousMetadata?.source_id??null,previousMetadata?.original_id??task.id,task.coverage?.family??previousMetadata!.family)
        imported += 1
      }
      res.json({ imported, skipped, errors })
    }),
  )

  router.get(
    "/tasks",
    asyncHandler(async (req, res) => {
      const moduleFilter = typeof req.query.module === "string" ? req.query.module : undefined
      const taskSetId = typeof req.query.taskSetId === "string" ? req.query.taskSetId : undefined
      let tasks = db.listTaskVersions()
      if (req.query.allVersions === "true") tasks = tasks.flatMap(task => db.getTaskVersions(task.id))
      if (req.query.includeDiagnostics !== "true") tasks = tasks.filter(task=>task.taskSetId !== "diagnostics")
      if (moduleFilter) tasks = tasks.filter((t) => t.module === moduleFilter)
      if (taskSetId) tasks = tasks.filter((t) => t.taskSetId === taskSetId)
      const enriched = tasks.map(task => ({...task, status: taskStatus(ctx, task.id, task.version)}))
      res.json({ tasks: enriched, total: enriched.length })
    }),
  )

  router.get(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const versions = db.getTaskVersions(pid(req))
      if (versions.length === 0) return notFound(res, `任务不存在: ${pid(req)}`)
      res.json({ id: pid(req), versions })
    }),
  )

  router.get(
    "/tasks/:id/yaml",
    asyncHandler(async (req, res) => {
      const id = pid(req)
      const versions = db.getTaskVersions(id)
      if (versions.length === 0) return notFound(res, `任务不存在: ${id}`)
      const wantVersion = req.query.version ? Number(req.query.version) : undefined
      const task = wantVersion
        ? versions.find((v) => v.version === wantVersion)
        : versions.reduce((a, b) => (a.version >= b.version ? a : b))
      if (!task) return notFound(res, `任务版本不存在: ${id} v${wantVersion}`)
      res.json({ id, version: task.version, yaml: serializeTaskYaml(task) })
    }),
  )

  router.put(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const id = pid(req)
      const versions = db.getTaskVersions(id)
      if (versions.length === 0) return notFound(res, `任务不存在: ${id}`)
      const latest = versions.reduce((a, b) => (a.version >= b.version ? a : b))
      const yamlText = typeof req.body?.yaml === "string" ? req.body.yaml : ""
      if (!yamlText.trim()) return badRequest(res, "缺少 yaml 字段")
      const assetSchema=z.array(z.object({path:z.string().min(1),base64:z.string()})).max(100)
      const uploaded=assetSchema.safeParse(req.body?.assets ?? [])
      if(!uploaded.success) return badRequest(res,"附件格式无效")
      const definition=parseTaskYaml(yamlText)
      if(!definition.task) return badRequest(res,(definition.errors ?? []).join("；"))
      const paths=rawAttachmentPaths(yamlText)
      if(paths.some(path=>path.startsWith("/") || path.includes("\\") || path.split("/").includes(".."))) return badRequest(res,"附件路径无效")
      if(uploaded.data.some(asset=>!paths.includes(asset.path)) || new Set(uploaded.data.map(a=>a.path)).size!==uploaded.data.length) return badRequest(res,"上传附件须与定义路径一一对应")
      const blobs=uploaded.data.map(asset=>{
        const bytes=Buffer.from(asset.base64,"base64")
        return {path:asset.path,bytes,sha256:createHash("sha256").update(bytes).digest("hex"),size:bytes.length}
      })
      const local=importTaskFromYaml(yamlText,{taskSetId:latest.taskSetId ?? "imported",assetRoot:ctx.config.benchmarksDir})
      const resolved=paths.map(path=>blobs.find(a=>a.path===path) ?? latest.attachments.find(a=>a.path===path) ?? local.task?.attachments.find(a=>a.path===path))
      if(resolved.some(asset=>!asset || (!blobs.some(blob=>blob.path===asset.path) && !store.readAsset(asset.sha256) && !local.attachments?.some(a=>a.asset.sha256===asset.sha256)))) return badRequest(res,"附件不存在，请上传新附件或保留原附件路径")
      const parsed={task:{...definition.task,attachments:resolved.map(asset=>({path:asset!.path,sha256:asset!.sha256,size:asset!.size}))},attachments:local.attachments ?? []}
      if (parsed.task.id !== id) return badRequest(res, `YAML 中的 id(${parsed.task.id}) 与路径(${id})不一致`)
      const ruleErrors=[...taskErrors(ctx,parsed.task),...taskProvenanceErrors(db,parsed.task,{taskSetId:latest.taskSetId??'imported'})]
      if(ruleErrors.length) return badRequest(res,ruleErrors.join("；"))
      const newVersion = latest.version + 1
      parsed.task.version = newVersion
      for(const blob of blobs) store.writeAsset(blob.sha256,blob.bytes)
      for (const a of parsed.attachments ?? []) store.writeAsset(a.asset.sha256, a.content)
      db.insertTaskVersion(parsed.task, parsed.task.attachments, parsed.task.evaluators, latest.taskSetId ?? "imported")
      if(parsed.task.coverage){
        const previousMetadata=db.db.query('SELECT original_id FROM task_metadata WHERE task_id=? AND version=?').get(id,latest.version) as {original_id:string|null}|null
        db.db.query("INSERT INTO task_metadata(task_id,version,source_id,original_id,family,status) VALUES (?,?,?,?,?,'draft')").run(id,newVersion,parsed.task.coverage.sourceId,previousMetadata?.original_id??id,parsed.task.coverage.family)
      }else db.db.query(`INSERT INTO task_metadata(task_id,version,source_id,original_id,family,status)
        SELECT task_id,?,source_id,original_id,family,'draft' FROM task_metadata WHERE task_id=? AND version=?`).run(newVersion,id,latest.version)
      res.status(201).json({ task: parsed.task, version: newVersion })
    }),
  )

  router.get(
    "/tasksets",
    asyncHandler(async (_req, res) => {
      res.json({ taskSets: db.listTaskSets() })
    }),
  )

  /* ----------------------------- Agents ----------------------------- */

  router.post(
    "/agents",
    asyncHandler(async (req, res) => {
      const parsed = agentSchema.safeParse(req.body)
      if (!parsed.success) return badRequest(res, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
      const body = parsed.data
      const capabilities: AgentCapabilities = { ...body.capabilities, agent: body.capabilities.agent ?? body.name }
      const id = randomUUID()
      const agent: AgentConfig = {
        id,
        name: body.name,
        kind: body.kind,
        adapter: body.adapter,
        modelProviderId: body.modelProviderId,
        modelId: body.modelId,
        harness: body.harness,
        skill: body.skill,
        capabilities,
        configSnapshot: {},
        version: 1,
        createdAt: Date.now(),
      }
      agent.configSnapshot = structuredClone(agent) as unknown as Record<string, unknown>
      db.insertAgentConfig(agent)
      res.status(201).json({ agent })
    }),
  )

  router.get(
    "/agents",
    asyncHandler(async (_req, res) => {
      res.json({ agents: db.listAgentConfigs() })
    }),
  )

  router.get(
    "/agents/:id",
    asyncHandler(async (req, res) => {
      const agent = db.getAgentConfig(pid(req))
      if (!agent) return notFound(res, `Agent 不存在: ${pid(req)}`)
      res.json({ agent })
    }),
  )

  router.get(
    "/agents/:id/capabilities",
    asyncHandler(async (req, res) => {
      const agent = db.getAgentConfig(pid(req))
      if (!agent) return notFound(res, `Agent 不存在: ${pid(req)}`)
      const taskId = typeof req.query.taskId === "string" ? req.query.taskId : undefined
      if (!taskId) return res.json({ capabilities: agent.capabilities, check: { ok: true } })
      const versions = db.getTaskVersions(taskId)
      if (versions.length === 0) return notFound(res, `任务不存在: ${taskId}`)
      res.json({ capabilities: agent.capabilities, check: checkCapabilities(agent.capabilities, versions[0]!) })
    }),
  )

  router.patch(
    "/agents/:id",
    asyncHandler(async (req, res) => {
      const id = pid(req)
      const existing = db.getAgentConfig(id)
      if (!existing) return notFound(res, `Agent 不存在: ${id}`)
      const parsed = agentUpdateSchema.safeParse(req.body)
      if (!parsed.success) return badRequest(res, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
      const body = parsed.data
      const capabilities: AgentCapabilities = body.capabilities
        ? { ...body.capabilities, agent: body.capabilities.agent ?? body.name ?? existing.name }
        : existing.capabilities
      const updated = db.updateAgentConfig(id, {
        name: body.name ?? existing.name,
        kind: body.kind ?? existing.kind,
        adapter: body.adapter ?? existing.adapter,
        modelProviderId: body.modelProviderId ?? existing.modelProviderId,
        modelId: body.modelId ?? existing.modelId,
        harness: body.harness ?? existing.harness,
        skill: body.skill ?? existing.skill,
        capabilities,
      })
      res.json({ agent: updated })
    }),
  )

  router.delete(
    "/agents/:id",
    asyncHandler(async (req, res) => {
      const id = pid(req)
      const agent = db.getAgentConfig(id)
      if (!agent) return notFound(res, `Agent 不存在: ${id}`)
      const referencedVariants = db.countAgentReferences(id)
      const force = req.query.force === "true" || req.query.force === "1"
      if (referencedVariants > 0 && !force) {
        return res.status(409).json({
          error: {
            code: "agent_in_use",
            message: `Agent「${agent.name}」已被 ${referencedVariants} 个实验变体引用，删除会破坏历史关联。确认删除请加 ?force=true（实验内已保存配置快照，历史结果不受影响）`,
          },
        })
      }
      db.deleteAgentConfig(id)
      res.json({ deleted: true, id, referencedVariants })
    }),
  )

  router.post("/tasks/validate", (req, res) => {
    if (typeof req.body?.yaml !== "string") return badRequest(res, "请提供任务 YAML")
    const parsed = parseTaskYaml(req.body.yaml)
    if (!parsed.task) { res.json(parsed); return }
    const keys = new Set<string>()
    const errors: string[] = []
    for (const rule of parsed.task.evaluators) {
      if (keys.has(rule.key)) errors.push("重复验收项 " + rule.key)
      if (!ctx.evaluators.tryGet(rule.evaluatorId)) errors.push("未知评价器 " + rule.evaluatorId)
      keys.add(rule.key)
    }
    res.json({...parsed, ok: !errors.length, errors})
  })
  router.post("/tasksets/:id/versions", (req, res) => {
    const tasks = db.listTaskVersions().filter(task => task.taskSetId === pid(req))
    if (!tasks.length) return badRequest(res, "任务集为空")
    const id = randomUUID()
    const versions = Object.fromEntries(tasks.map(t => [t.id, t.version]))
    db.db.query(`INSERT INTO task_set_versions SELECT ?, ?, COALESCE(MAX(version), 0) + 1, ?
      FROM task_set_versions WHERE task_set_id = ?`).run(id, pid(req), JSON.stringify(versions), pid(req))
    res.status(201).json({id, versions})
  })
  router.post("/experiments/preflight", asyncHandler(async (req, res) => {
    const parsed = experimentSchema.safeParse(req.body)
    if (!parsed.success) return badRequest(res, "实验草案无效")
    res.json(await runPreflight(ctx, parsed.data))
  }))
  /* --------------------------- Experiments --------------------------- */

  router.post(
    "/experiments",
    asyncHandler(async (req, res) => {
      const parsed = experimentSchema.safeParse(req.body)
      if (!parsed.success) return badRequest(res, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
      const body = parsed.data
      if (body.budget.maxCost && !body.budget.tokenCostPerMillion) return badRequest(res,"金额预算需配置每百万 Token 估算单价")
      if (body.type === "single" && body.variants.length !== 1) return badRequest(res, "single 实验必须且只能有 1 个变体")
      if (body.type === "ab" && body.variants.length < 2) return badRequest(res, "ab 实验至少需要 2 个变体")

      if (new Set(body.taskVersionIds).size !== body.taskVersionIds.length) return badRequest(res, "任务重复")
      for (const tid of body.taskVersionIds) {
        if (db.getTaskVersions(tid).length === 0) return badRequest(res, `任务不存在: ${tid}`)
      }
      for (const variant of body.variants) {
        const agent = db.getAgentConfig(variant.agentConfigId)
        if (!agent) return badRequest(res, "Agent 不存在 " + variant.agentConfigId)
        if (agent.adapter === "octoagent" && !ctx.config.octoagent.baseURL) return badRequest(res, "请在根目录 .env 配置 OCTOAGENT_BASE_URL 并重启后端")
      }
      const variants = body.variants.map((v) => {
        const agent = db.getAgentConfig(v.agentConfigId)
        if (!agent) throw new Error(`Agent 不存在: ${v.agentConfigId}`)
        return {
          id: randomUUID(),
          label: v.label,
          agentConfigId: v.agentConfigId,
          agentConfigSnapshot: agent.configSnapshot as Record<string, unknown>,
          variables: v.variables,
        }
      })

      let taskVersions: Record<string, number> | undefined = body.taskVersions
      if (body.taskSetVersionId) {
        const row = db.db.query("SELECT snapshot_json FROM task_set_versions WHERE id=?").get(body.taskSetVersionId) as {snapshot_json: string} | null
        if (!row) return badRequest(res, "任务集版本不存在")
        taskVersions = JSON.parse(row.snapshot_json) as Record<string, number>
        if (body.taskVersionIds.some(id => !Object.hasOwn(taskVersions!, id))) return badRequest(res, "任务不属于该快照")
      }
      taskVersions ??= Object.fromEntries(body.taskVersionIds.map(id => [id, db.getTaskVersions(id)[0]!.version]))
      const selectedTasks = body.taskVersionIds.map(id => db.getTaskVersion(id, taskVersions![id]!))
      if (selectedTasks.some(task => !task)) return badRequest(res, "所选任务版本不存在")
      const issues = policyErrors(ctx, selectedTasks as NonNullable<typeof selectedTasks[number]>[],
        variants.map(v => v.agentConfigSnapshot as unknown as AgentConfig), body.mode)
      if (issues.length) return badRequest(res, issues.join("；"))
      const id = randomUUID()
      db.insertExperiment({
        id,
        name: body.name,
        mode: body.mode,
        type: body.type,
        taskVersionIds: body.taskVersionIds,
        taskVersions,
        repeatCount: body.repeatCount,
        budget: body.budget,
        scoringProfileId: body.scoringProfileId,
        passScore: body.passScore,
        evidenceCoverageRequired: body.evidenceCoverageRequired,
        variants,
      })
      res.status(201).json({ experiment: db.getExperiment(id) })
    }),
  )

  router.post("/experiments/:id/clone", (req, res) => {
    const body = z.object({strategy: z.enum(["snapshot", "latest"]), name: z.string().trim().min(1).optional()}).safeParse(req.body)
    const source = db.getExperiment(pid(req))
    if (!source) return notFound(res, "实验不存在")
    if (!body.success) return badRequest(res, "请选择 snapshot 或 latest 复制策略")
    try {
      const experiment = copyExperiment(ctx, source, randomUUID(), {...body.data, name: body.data.name ?? source.name + "（副本）"})
      res.status(201).json({experiment})
    } catch (error) { return badRequest(res, String(error)) }
  })

  router.post(
    "/experiments/:id/start",
    asyncHandler(async (req, res) => {
      const exp = db.getExperiment(pid(req))
      if (!exp) return notFound(res, `实验不存在: ${pid(req)}`)
      const selectedTasks = exp.taskVersionIds.map(id => db.getTaskVersion(id, exp.taskVersions?.[id] ?? 0))
      if (selectedTasks.some(t => !t)) return badRequest(res, "实验缺少有效任务版本快照，请重新创建")
      const issues = policyErrors(ctx, selectedTasks as NonNullable<typeof selectedTasks[number]>[],
        exp.variants.map(v => v.agentConfigSnapshot as unknown as AgentConfig), exp.mode ?? "debug")
      if (issues.length) return badRequest(res, issues.join("；"))
      if (exp.mode === "formal" && exp.status === "created") {
        const preflight = await runPreflight(ctx, {mode: "formal", taskVersionIds: exp.taskVersionIds,
          taskVersions: exp.taskVersions, budget:exp.budget, variants: exp.variants})
        if (!preflight.ok) return badRequest(res, preflight.checks.filter(c => c.status === "failed").map(c => c.message).join("；"))
      }
      const trialCount = db.tx(() => {
        const current = db.getExperiment(exp.id)!
        if (current.status !== "created") return db.listTrials({ experimentId: exp.id, limit: -1 }).length
        let count = 0
        for (const taskId of exp.taskVersionIds) {
          const version = exp.taskVersions?.[taskId]
          const task = version ? db.getTaskVersion(taskId, version) : db.getTaskVersions(taskId)[0]
          if (!task) throw new Error(`任务版本不存在: ${taskId}`)
          for (let repeatIndex = 1; repeatIndex <= exp.repeatCount; repeatIndex++) {
            const variants = repeatIndex % 2 ? exp.variants : [...exp.variants].reverse()
            for (const variant of variants) {
              const trialId = randomUUID()
              db.insertTrial({
                id: trialId, experimentId: exp.id, variantId: variant.id,
                taskVersionId: task.id, taskVersion: task.version, repeatIndex,
                expectedConfig: buildExpectedConfig(variant.agentConfigSnapshot as unknown as AgentConfig, variant.variables),
              })
              queue.enqueueSync("execute", { trialId })
              count++
            }
          }
        }
        db.setExperimentStatus(exp.id, "running")
        return count
      })
      res.json({ experimentId: exp.id, trialCount })
    }),
  )

  router.post(
    "/experiments/:id/stop",
    asyncHandler(async (req, res) => {
      const exp = db.getExperiment(pid(req))
      if (!exp) return notFound(res, `实验不存在: ${pid(req)}`)
      const trials = db.listTrials({ experimentId: exp.id, limit: -1 })
      let aborted = 0
      for (const t of trials) {
        if (TERMINAL.has(t.status)) continue
        const active = ctx.executionWorker.abort(t.id)
        if (!active) {
          db.updateTrial(t.id, { status: "aborted", finishedAt: Date.now() })
          await queue.cancelForPayload("trialId", t.id, "experiment stopped")
          await queue.enqueue("evaluate", { trialId: t.id })
          aborted += 1
        }
      }
      db.setExperimentStatus(exp.id, "stopped")
      res.json({ stopped: true, abortedPending: aborted })
    }),
  )

  router.get(
    "/experiments",
    asyncHandler(async (_req, res) => {
      const experiments = db.listExperiments().map((e) => ({ ...e, summary: computeExperimentSummary(ctx, e.id) }))
      res.json({ experiments, total: experiments.length })
    }),
  )

  router.get(
    "/experiments/:id",
    asyncHandler(async (req, res) => {
      const exp = db.getExperiment(pid(req))
      if (!exp) return notFound(res, `实验不存在: ${pid(req)}`)
      const profile = db.experimentProfile(exp)
      const trials = db.listTrials({ experimentId: exp.id, limit: -1 }).map((t) => ({
        ...t,
        score: trialScoreOf(ctx, t.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired),
        traceCount: db.getTraceEvents(t.id).length,
        artifactCount: db.getArtifacts(t.id).length,
      }))
      res.json({
        experiment: {...exp,budgetState:experimentBudgetState(db,exp)},
        profile,
        trials,
        summary: computeExperimentSummary(ctx, exp.id),
      })
    }),
  )

  /* ----------------------------- Trials ----------------------------- */

  router.get(
    "/trials",
    asyncHandler(async (req, res) => {
      const experimentId = typeof req.query.experimentId === "string" ? req.query.experimentId : undefined
      const status = typeof req.query.status === "string" ? (req.query.status as TrialStatus) : undefined
      const variantId = typeof req.query.variantId === "string" ? req.query.variantId : undefined
      const limit = Number(req.query.limit ?? 100)
      const offset = Number(req.query.offset ?? 0)
      const trials = db.listTrials({ experimentId, status, variantId, limit, offset }).map((t) => {
        const exp = db.getExperiment(t.experimentId)
        return {
          ...t,
          score: exp ? trialScoreOf(ctx, t.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired) : null,
          traceCount: db.getTraceEvents(t.id).length,
          artifactCount: db.getArtifacts(t.id).length,
        }
      })
      res.json({ trials, total: trials.length })
    }),
  )

  router.get(
    "/trials/:id",
    asyncHandler(async (req, res) => {
      const trial = db.getTrial(pid(req))
      if (!trial) return notFound(res, `Trial 不存在: ${pid(req)}`)
      const exp = db.getExperiment(trial.experimentId)
      const task = db.getTaskVersion(trial.taskVersionId, trial.taskVersion)
      const score = exp ? trialScoreOf(ctx, trial.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired) : null
      const evaluations = db.listEvaluations({ trialId: trial.id }).map((e) => ({
        ...e,
        observationCount: db.getObservationsForEvaluation(e.id).length,
        evidenceCount: db.getEvidenceForEvaluation(e.id).length,
      }))
      res.json({
        trial,
        task,
        attempts: db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=? ORDER BY attempt_no").all(trial.id).map(row => JSON.parse((row as {snapshot_json: string}).snapshot_json)),
        evaluationRuns: db.db.query(
          "SELECT id, created_at AS createdAt, json_extract(report_json, '$.verdict') AS verdict FROM evaluation_runs WHERE trial_id = ? ORDER BY rowid DESC",
        ).all(trial.id),
        traceEvents: db.getTraceEvents(trial.id),
        artifacts: db.getArtifacts(trial.id),
        evaluations,
        evidence: db.getEvidenceForTrial(trial.id),
        scores: db.getScoresForTrial(trial.id),
        score,
      })
    }),
  )

  router.post(
    "/trials/:id/abort",
    asyncHandler(async (req, res) => {
      const trial = db.getTrial(pid(req))
      if (!trial) return notFound(res, `Trial 不存在: ${pid(req)}`)
      if (TERMINAL.has(trial.status)) return badRequest(res, `Trial 已结束: ${trial.status}`)
      const active = ctx.executionWorker.abort(trial.id)
      if (active) return res.json({ aborting: true })
      db.updateTrial(trial.id, { status: "aborted", finishedAt: Date.now() })
      await queue.cancelForPayload("trialId", trial.id, "user abort")
      await queue.enqueue("evaluate", { trialId: trial.id })
      res.json({ aborted: true })
    }),
  )

  router.post(
    "/trials/:id/reevaluate",
    asyncHandler(async (req, res) => {
      const trial = db.getTrial(pid(req))
      if (!trial) return notFound(res, `Trial 不存在: ${pid(req)}`)
      if (!TERMINAL.has(trial.status)) return badRequest(res, "执行结束后可以复评")
      if (req.body?.mode === "recompute") {
        const source = db.db.query("SELECT id, report_json FROM evaluation_runs WHERE trial_id = ? AND (? IS NULL OR id = ?) ORDER BY rowid DESC LIMIT 1")
          .get(trial.id, req.body.sourceId ?? null, req.body.sourceId ?? null) as {id: string; report_json: string} | null
        if (!source) return notFound(res, "没有可重算的评价版本")
        const report = JSON.parse(source.report_json) as {records: CriterionEvaluation[]; profile: ScoringProfile; summary: {passScore: number}}
        const task = db.getTaskVersion(trial.taskVersionId, trial.taskVersion)!
        const skippedMetrics = task.evaluators.filter(rule => report.records.some(r => r.key === rule.key && r.evaluation.status === "skipped")).flatMap(rule => rule.metricId ? [rule.metricId] : [])
        const summary = computeTrialScore(trial.id, report.records.flatMap(r => r.observations), report.profile, {passScore: report.summary.passScore, skippedMetrics})
        const judgment = judgeTask(trial, task, report.profile, summary, report.records)
        const id = randomUUID()
        db.db.query("INSERT INTO evaluation_runs VALUES (?, ?, ?, ?)").run(id, trial.id, Date.now(),
          JSON.stringify({...report, ...judgment, summary, parentId: source.id, mode: "recompute", review: undefined}))
        res.status(201).json({id, judgment})
        return
      }
      await ctx.evaluationWorker.runTrial(trial.id)
      const exp = db.getExperiment(trial.experimentId)
      const score = exp ? trialScoreOf(ctx, trial.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired) : null
      res.json({ reevaluated: true, score })
    }),
  )

  router.get("/trials/:id/evidence/:hash", (req, res) => {
    const item = store.readEvidence(pid(req), String(req.params.hash))
    if (!item) return notFound(res, "证据不存在")
    res.type(item.mime).send(Buffer.from(item.bytes))
  })

  router.get("/evaluation-runs/:id", (req, res) => {
    const row = db.db.query("SELECT report_json FROM evaluation_runs WHERE id = ?").get(pid(req)) as { report_json: string } | null
    if (!row) return notFound(res, "评价版本不存在")
    res.json(JSON.parse(row.report_json))
  })

  router.post("/evaluation-runs/:id/reviews", (req, res) => {
    const body = z.object({
      verdict: z.enum(["passed", "failed", "unverified"]),
      reviewer: z.string().trim().min(1), reason: z.string().trim().min(1),
      evidenceId: z.string().min(1),
      overrides: z.array(z.string()).default([]),
    }).safeParse(req.body)
    if (!body.success) return badRequest(res, "请填写复核人、结论、依据和证据 ID")
    db.tx(() => {
      const source = db.db.query("SELECT trial_id, report_json FROM evaluation_runs WHERE id = ?").get(pid(req)) as {trial_id: string; report_json: string} | null
      if (!source) return notFound(res, "评价版本不存在")
      const current = db.db.query("SELECT id FROM evaluation_runs WHERE trial_id = ? ORDER BY rowid DESC LIMIT 1").get(source.trial_id) as {id: string}
      if (current.id !== pid(req)) {
        res.status(409).json({error: {code: "stale_review", message: "已有新评价，请刷新后复核"}})
        return
      }
      const report = JSON.parse(source.report_json)
      if (body.data.verdict === "passed") {
        const hardFailures = report.records.filter((r: CriterionEvaluation) => r.required && r.evaluation.status === "failed").map((r: CriterionEvaluation) => r.key)
        if (report.configCheck !== "ok" || report.executionStatus !== "done" || report.coverage < 1 || hardFailures.some((key: string) => !body.data.overrides.includes(key))) {
          return badRequest(res, "通过复核需要完整证据、匹配配置及逐项说明硬性失败覆盖项")
        }
      }
      const validEvidence = report.records.some((record: {evidence: {id: string}[]}) => record.evidence.some(e => e.id === body.data.evidenceId))
      if (!validEvidence) return badRequest(res, "证据不属于本次评价")
      const id = randomUUID()
      const updated = {...report, parentId: current.id, review: body.data, verdict: body.data.verdict}
      db.db.query("INSERT INTO evaluation_runs VALUES (?, ?, ?, ?)").run(id, source.trial_id, Date.now(), JSON.stringify(updated))
      res.status(201).json({id})
    })
  })

  router.post("/baselines", (req, res) => {
    const exp = typeof req.body?.experimentId === "string" ? db.getExperiment(req.body.experimentId) : null
    if (!exp || exp.status !== "completed") return badRequest(res, "请选择已完成的实验")
    const variant = exp.variants.find(v => v.id === req.body.variantId)
    if (!variant) return badRequest(res, "变体不存在")
    const trials = db.listTrials({experimentId: exp.id, variantId: variant.id, limit: -1})
    const samples = trials.map(t => ({
      trialId: t.id, task: t.taskVersionId, version: t.taskVersion, repeat: t.repeatIndex,
      run: db.db.query("SELECT id FROM evaluation_runs WHERE trial_id = ? ORDER BY rowid DESC LIMIT 1").get(t.id),
    }))
    if (!samples.length || samples.some(s => !s.run || !s.repeat)) return badRequest(res, "缺少可冻结的评价版本或重复序号")
    const id = randomUUID()
    db.db.query("INSERT INTO baselines VALUES (?, ?, ?, ?, ?, ?)").run(id, exp.id, variant.id, exp.name + " · " + variant.label, Date.now(), JSON.stringify({variant, samples}))
    res.status(201).json({id})
  })
  router.get("/baselines", (_req, res) => {
    res.json({items: db.db.query("SELECT id, name, experiment_id, variant_id, created_at FROM baselines ORDER BY rowid DESC").all()})
  })
  router.get("/baselines/:id", (req, res) => {
    const row = db.db.query("SELECT snapshot_json FROM baselines WHERE id = ?").get(pid(req)) as {snapshot_json: string} | null
    if (!row) return notFound(res, "基线不存在")
    res.json(JSON.parse(row.snapshot_json))
  })
  router.get("/baselines/:id/compare/:variantId", (req, res) => {
    const baseline = db.db.query("SELECT experiment_id,snapshot_json FROM baselines WHERE id=?").get(pid(req)) as {experiment_id: string; snapshot_json: string} | null
    const candidate = db.db.query("SELECT experiment_id FROM experiment_variants WHERE id=?").get(String(req.params.variantId)) as {experiment_id: string} | null
    if (!baseline || !candidate) return notFound(res, "基线或候选变体不存在")
    const a = db.getExperiment(baseline.experiment_id)!, b = db.getExperiment(candidate.experiment_id)!
    const compatible = JSON.stringify(db.experimentProfile(a).weights) === JSON.stringify(db.experimentProfile(b).weights) && a.passScore === b.passScore
    if (!compatible) return badRequest(res, "评分档或阈值不同")
    const frozen = JSON.parse(baseline.snapshot_json) as {samples: Array<{task: string; version: number; repeat: number; trialId: string; run: {id: string}}> }
    const trials = db.listTrials({experimentId: b.id, variantId: String(req.params.variantId), limit: -1})
    const byKey = new Map(trials.map(t => [JSON.stringify([t.taskVersionId,t.taskVersion,t.repeatIndex]), t]))
    const report = db.db.query("SELECT json_extract(report_json,'$.verdict') AS verdict, json_extract(report_json,'$.score') AS score, json_extract(report_json,'$.formal') AS formal, json_extract(report_json, '$.policyHash') AS policyHash FROM evaluation_runs WHERE id=?")
    type Result = {verdict: string; score: number | null; formal: number; policyHash: string}
    const pairs = frozen.samples.map(sample => {
      const trial = byKey.get(JSON.stringify([sample.task,sample.version,sample.repeat]))
      const run = trial && db.db.query("SELECT id FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1").get(trial.id) as {id: string} | undefined
      const left = report.get(sample.run.id) as Result
      const right = run ? report.get(run.id) as Result : null
      return {...sample, candidateTrial: trial?.id, candidateRun: run?.id, baselineVerdict: left.verdict,
        candidateVerdict: right?.verdict ?? "pending", delta: left.formal && right?.formal && left.policyHash === right.policyHash && left.score != null && right.score != null &&
          left.verdict !== "unverified" && right.verdict !== "unverified" ? right.score - left.score : null}
    })
    res.json({baselineId: pid(req), candidateVariantId: req.params.variantId, pairs, planned: frozen.samples.length,
      paired: pairs.filter(p => p.delta != null).length, candidateCount: trials.length})
  })

  router.post("/regressions", (req, res) => {
    const args = z.object({baselineId: z.string(), candidateId: z.string(), reason: z.string().trim().min(1), issueRef: z.string().default("")}).safeParse(req.body)
    if (!args.success) return badRequest(res, "请填写试次和退化原因")
    const {baselineId, candidateId, reason, issueRef} = args.data
    const base = db.getTrial(baselineId), candidate = db.getTrial(candidateId)
    if (!base || !candidate || base.experimentId !== candidate.experimentId || base.variantId === candidate.variantId ||
      base.taskVersionId !== candidate.taskVersionId || base.taskVersion !== candidate.taskVersion ||
      !base.repeatIndex || base.repeatIndex !== candidate.repeatIndex) return badRequest(res, "试次无法配对")
    const latest = db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id = ? ORDER BY rowid DESC LIMIT 1")
    const a = latest.get(base.id) as {id: string;report_json:string} | null, b = latest.get(candidate.id) as {id: string;report_json:string} | null
    if (!a || !b) return badRequest(res, "缺少评价版本")
    if(!regressionReason(JSON.parse(a.report_json),JSON.parse(b.report_json))) return badRequest(res,"仅可确认同评分策略的可信通过→失败或正式分数下降；待核实、策略不同及非退化结果不可确认")
    const row = db.db.query(`INSERT INTO regressions VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)
      ON CONFLICT(baseline_run, candidate_run) DO UPDATE SET reason=excluded.reason, issue_ref=excluded.issue_ref, updated_at=excluded.updated_at RETURNING id`)
      .get(randomUUID(), a.id, b.id, base.taskVersionId, base.taskVersion, reason, issueRef, Date.now())
    res.json(row)
  })
  router.post("/regressions/:id/retest", (req, res) => {
    const body = z.object({agentConfigId: z.string().optional(), expectedUpdatedAt: z.number()}).safeParse(req.body)
    if (!body.success) return badRequest(res, "请提供当前记录版本")
    const row = db.db.query("SELECT * FROM regressions WHERE id=?").get(pid(req)) as {candidate_run: string;task_id: string;task_version: number;updated_at: number;status: string} | null
    if (!row) return notFound(res, "回归问题不存在")
    if (row.updated_at !== body.data.expectedUpdatedAt) {res.status(409).json({error:{message:"记录已更新，请刷新"}});return}
    if (!["in_progress","pending_verification"].includes(row.status)) return badRequest(res,"请先将问题设为处理中")
    const run = db.db.query("SELECT trial_id FROM evaluation_runs WHERE id=?").get(row.candidate_run) as {trial_id:string} | null
    const trial = run && db.getTrial(run.trial_id)
    const source = trial && db.getExperiment(trial.experimentId)
    if (!source || !trial) return badRequest(res, "候选实验不存在")
    try {
      const experiment = db.tx(() => {
        const selected = source.variants.find(v => v.id === trial.variantId)!
        const result = copyExperiment(ctx, {...source, variants:[selected]}, randomUUID(), {strategy:"snapshot",
          name:"复验 · " + source.name, taskId:row.task_id, agentConfigId:body.data.agentConfigId})
        db.db.query("INSERT INTO regression_experiments VALUES (?,?,?)").run(pid(req),result.id,Date.now())
        const updatedAt=Math.max(Date.now(),row.updated_at+1)
        db.db.query("UPDATE regressions SET status='pending_verification',updated_at=? WHERE id=?").run(updatedAt,pid(req))
        db.db.query("INSERT INTO regression_history VALUES (?,?,?,?,?,?,?)").run(randomUUID(),pid(req),"pending_verification","system","创建关联复验实验",result.id,updatedAt)
        return result
      })
      res.status(201).json({experiment})
    } catch(error) {return badRequest(res,String(error))}
  })
  router.patch("/regressions/:id", (req, res) => {
    const body = z.object({expectedUpdatedAt: z.number(), status: z.enum(["confirmed", "in_progress", "pending_verification", "closed"]), actor: z.string().trim().min(1), reason: z.string().trim().min(1), experimentId: z.string().optional(), issueRef: z.string().optional()}).safeParse(req.body)
    if (!body.success) return badRequest(res, "需要状态、处理人、理由和当前记录版本")
    db.tx(() => {
      const row = db.db.query("SELECT * FROM regressions WHERE id=?").get(pid(req)) as {status: string;updated_at: number;task_id: string;task_version: number;issue_ref: string} | null
      if (!row) return notFound(res, "退化记录不存在")
      if (row.updated_at !== body.data.expectedUpdatedAt) {res.status(409).json({error: {message: "记录已更新，请刷新"}}); return}
      const allowed: Record<string, string[]> = {confirmed:["in_progress"],in_progress:["pending_verification","confirmed"],pending_verification:["closed","in_progress"],closed:["in_progress"]}
      if (!allowed[row.status]?.includes(body.data.status)) return badRequest(res, "状态流转无效")
      if (body.data.status === "closed") {
        const linked = body.data.experimentId && db.db.query("SELECT experiment_id FROM regression_experiments WHERE regression_id=? AND experiment_id=?").get(pid(req),body.data.experimentId)
        if (!linked) return badRequest(res,"请选择通过本问题创建的关联复验实验")
        const exp = body.data.experimentId && db.getExperiment(body.data.experimentId)
        const trials = exp && db.listTrials({experimentId: exp.id, limit: -1}).filter(t => t.taskVersionId === row.task_id && t.taskVersion === row.task_version)
        if (!exp || exp.status !== "completed" || !trials || !trials.length || !trials.every(t => latestReport(db,t.id)?.verdict === "passed")) return badRequest(res, "关闭需要包含原任务版本且全部通过的已完成复验实验")
      }
      const updatedAt = Math.max(Date.now(),row.updated_at+1)
      db.db.query("UPDATE regressions SET status=?,issue_ref=?,updated_at=? WHERE id=?").run(body.data.status,body.data.issueRef ?? row.issue_ref,updatedAt,pid(req))
      db.db.query("INSERT INTO regression_history VALUES (?,?,?,?,?,?,?)").run(randomUUID(),pid(req),body.data.status,body.data.actor,body.data.reason,body.data.experimentId ?? null,updatedAt)
      res.json({updatedAt})
    })
  })
  router.get("/regressions/:id/history", (req,res) => {
    res.json({items: db.db.query("SELECT * FROM regression_history WHERE regression_id=? ORDER BY created_at").all(pid(req))})
  })
  router.get("/regressions/:id/draft", (req, res) => {
    const row = db.db.query("SELECT task_id, task_version FROM regressions WHERE id=?").get(pid(req)) as {task_id: string; task_version: number} | null
    const task = row && db.getTaskVersion(row.task_id, row.task_version)
    if (!task) return notFound(res, "回归任务不存在")
    const draft = {...task, id: "REG-" + pid(req), version: 1, name: "回归 · " + task.name, taskSetId: "regression"}
    res.type("application/yaml").attachment(draft.id + ".yaml").send(serializeTaskYaml(draft))
  })
  router.get("/regressions", (_req, res) => {
    res.json({items: db.db.query("SELECT * FROM regressions ORDER BY updated_at DESC").all(), links: db.db.query("SELECT * FROM regression_experiments ORDER BY created_at DESC").all()})
  })

  /* --------------------------- Evaluations --------------------------- */

  router.get(
    "/evaluations",
    asyncHandler(async (req, res) => {
      const trialId = typeof req.query.trialId === "string" ? req.query.trialId : undefined
      const status = typeof req.query.status === "string" ? req.query.status : undefined
      const limit = Number(req.query.limit ?? 100)
      const offset = Number(req.query.offset ?? 0)
      const evaluations = db.listEvaluations({ trialId, status, limit, offset }).map((e) => ({
        ...e,
        observationCount: db.getObservationsForEvaluation(e.id).length,
        evidenceCount: db.getEvidenceForEvaluation(e.id).length,
      }))
      res.json({ evaluations, total: evaluations.length })
    }),
  )

  router.get(
    "/evaluations/:id",
    asyncHandler(async (req, res) => {
      const evaluation = db.getEvaluation(pid(req))
      if (!evaluation) return notFound(res, `评价记录不存在: ${pid(req)}`)
      res.json({
        evaluation,
        observations: db.getObservationsForEvaluation(evaluation.id),
        evidence: db.getEvidenceForEvaluation(evaluation.id),
      })
    }),
  )

  /* ---------------------------- Artifacts ---------------------------- */

  router.get(
    "/artifacts/:id",
    asyncHandler(async (req, res) => {
      const artifact = db.getArtifact(pid(req))
      if (!artifact) return notFound(res, `产物不存在: ${pid(req)}`)
      res.json({ artifact })
    }),
  )

  router.get(
    "/artifacts/:id/content",
    asyncHandler(async (req, res) => {
      const artifact = db.getArtifact(pid(req))
      if (!artifact) return notFound(res, `产物不存在: ${pid(req)}`)
      const bytes = store.readArtifactBytes(artifact.trialId, artifact.sha256)
      if (!bytes) return notFound(res, "产物内容缺失")
      res.setHeader("content-type", artifact.mime || "application/octet-stream")
      res.setHeader("x-artifact-sha256", artifact.sha256)
      res.send(Buffer.from(bytes))
    }),
  )

  return router
}

export { TERMINAL }
