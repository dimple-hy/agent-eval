import { randomUUID } from "node:crypto"
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express"
import { z } from "zod"
import { ADAPTER_TYPES, type AgentCapabilities, type AgentConfig, type TrialStatus } from "@octoagent-eval/protocol"
import { checkCapabilities } from "@octoagent-eval/adapters"
import { importTaskFromYaml, serializeTaskYaml } from "@octoagent-eval/task-schema"
import { summarizeScores } from "@octoagent-eval/scoring"
import type { EvalDB } from "./db"
import type { ArtifactStore } from "./storage"
import type { SqliteQueue } from "./queue"
import type { ExecutionWorker } from "@octoagent-eval/execution-worker"
import type { EvaluationWorker } from "@octoagent-eval/evaluation-worker"
import type { EvaluatorRegistry } from "@octoagent-eval/evaluator"
import type { ServerConfig } from "./config"
import { buildExpectedConfig } from "./ports"

export interface ApiContext {
  db: EvalDB
  store: ArtifactStore
  queue: SqliteQueue
  executionWorker: ExecutionWorker
  evaluationWorker: EvaluationWorker
  evaluators: EvaluatorRegistry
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
  name: z.string().min(1),
  type: z.enum(["single", "ab"]).default("single"),
  taskVersionIds: z.array(z.string().min(1)).min(1),
  repeatCount: z.number().int().positive().default(1),
  budget: z
    .object({
      tokens: z.number().positive().optional(),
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
  const scores = ctx.db.getScoresForTrial(trialId)
  if (scores.length === 0) return null
  const profile = ctx.db.resolveProfile(scoringProfileId)
  return summarizeScores(trialId, scores, profile, { passScore, evidenceCoverageRequired })
}

export function computeExperimentSummary(ctx: ApiContext, experimentId: string) {
  const exp = ctx.db.getExperiment(experimentId)
  if (!exp) return null
  const trials = ctx.db.listTrials({ experimentId })
  const profileId = exp.scoringProfileId
  const scored = trials
    .map((t) => ({ trial: t, summary: trialScoreOf(ctx, t.id, profileId, exp.passScore, exp.evidenceCoverageRequired) }))
    .filter((x): x is { trial: typeof trials[number]; summary: NonNullable<ReturnType<typeof trialScoreOf>> } => x.summary !== null)

  const completed = trials.filter((t) => TERMINAL.has(t.status) && t.evaluatedAt !== undefined).length
  const passCount = scored.filter((s) => s.summary.pass).length
  const scoreAvg = scored.length ? scored.reduce((a, s) => a + s.summary.score, 0) / scored.length : 0
  const coverageRate = scored.length ? scored.reduce((a, s) => a + s.summary.coverageRate, 0) / scored.length : 0

  const scoreByVariant: Record<string, { scoreAvg: number; passRate: number; coverageRate: number; trials: number }> = {}
  for (const variant of exp.variants) {
    const vScored = scored.filter((s) => s.trial.variantId === variant.id)
    const vTrials = trials.filter((t) => t.variantId === variant.id)
    scoreByVariant[variant.id] = {
      scoreAvg: vScored.length ? vScored.reduce((a, s) => a + s.summary.score, 0) / vScored.length : 0,
      passRate: vScored.length ? vScored.filter((s) => s.summary.pass).length / vScored.length : 0,
      coverageRate: vScored.length ? vScored.reduce((a, s) => a + s.summary.coverageRate, 0) / vScored.length : 0,
      trials: vTrials.length,
    }
  }

  return {
    trialCount: trials.length,
    scoredCount: scored.length,
    completedCount: completed,
    passCount,
    passRate: completed > 0 ? passCount / completed : 0,
    coverageRate,
    scoreAvg,
    scoreByVariant,
  }
}

export function createApiRouter(ctx: ApiContext): Router {
  const router = Router()
  const { db, store, queue } = ctx

  /* ----------------------------- Tasks ----------------------------- */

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
        for (const a of r.attachments ?? []) store.writeAsset(a.asset.sha256, a.content)
        db.insertTaskVersion(task, task.attachments, task.evaluators, taskSetDef.id)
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
      if (moduleFilter) tasks = tasks.filter((t) => t.module === moduleFilter)
      if (taskSetId) tasks = tasks.filter((t) => t.taskSetId === taskSetId)
      res.json({ tasks, total: tasks.length })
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
      const parsed = importTaskFromYaml(yamlText, {
        taskSetId: latest.taskSetId ?? "imported",
        assetRoot: ctx.config.benchmarksDir,
      })
      if (!parsed.task) return badRequest(res, (parsed.errors ?? ["解析失败"]).join("; "))
      if (parsed.task.id !== id) return badRequest(res, `YAML 中的 id(${parsed.task.id}) 与路径(${id})不一致`)
      const newVersion = latest.version + 1
      parsed.task.version = newVersion
      for (const a of parsed.attachments ?? []) store.writeAsset(a.asset.sha256, a.content)
      db.insertTaskVersion(parsed.task, parsed.task.attachments, parsed.task.evaluators, latest.taskSetId ?? "imported")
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

  /* --------------------------- Experiments --------------------------- */

  router.post(
    "/experiments",
    asyncHandler(async (req, res) => {
      const parsed = experimentSchema.safeParse(req.body)
      if (!parsed.success) return badRequest(res, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
      const body = parsed.data
      if (body.type === "single" && body.variants.length !== 1) return badRequest(res, "single 实验必须且只能有 1 个变体")
      if (body.type === "ab" && body.variants.length < 2) return badRequest(res, "ab 实验至少需要 2 个变体")

      for (const tid of body.taskVersionIds) {
        if (db.getTaskVersions(tid).length === 0) return badRequest(res, `任务不存在: ${tid}`)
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

      const id = randomUUID()
      db.insertExperiment({
        id,
        name: body.name,
        type: body.type,
        taskVersionIds: body.taskVersionIds,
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

  router.post(
    "/experiments/:id/start",
    asyncHandler(async (req, res) => {
      const exp = db.getExperiment(pid(req))
      if (!exp) return notFound(res, `实验不存在: ${pid(req)}`)
      if (exp.status === "running") return badRequest(res, "实验已在运行")
      if (exp.status === "completed") return badRequest(res, "实验已完成")
      const existing = db.listTrials({ experimentId: exp.id })
      if (existing.length > 0) return badRequest(res, "实验已生成 trials,请新建实验")

      let trialCount = 0
      for (const taskVersionId of exp.taskVersionIds) {
        const versions = db.getTaskVersions(taskVersionId)
        if (versions.length === 0) return badRequest(res, `任务不存在: ${taskVersionId}`)
        const task = versions[0]!
        for (const variant of exp.variants) {
          for (let r = 0; r < exp.repeatCount; r += 1) {
            const trialId = randomUUID()
            const agent = variant.agentConfigSnapshot as unknown as AgentConfig
            db.insertTrial({
              id: trialId,
              experimentId: exp.id,
              variantId: variant.id,
              taskVersionId: task.id,
              taskVersion: task.version,
              expectedConfig: buildExpectedConfig(agent, variant.variables),
            })
            await queue.enqueue("execute", { trialId })
            trialCount += 1
          }
        }
      }
      db.setExperimentStatus(exp.id, "running")
      res.json({ experimentId: exp.id, trialCount })
    }),
  )

  router.post(
    "/experiments/:id/stop",
    asyncHandler(async (req, res) => {
      const exp = db.getExperiment(pid(req))
      if (!exp) return notFound(res, `实验不存在: ${pid(req)}`)
      const trials = db.listTrials({ experimentId: exp.id })
      let aborted = 0
      for (const t of trials) {
        if (TERMINAL.has(t.status)) continue
        const active = ctx.executionWorker.abort(t.id)
        if (!active) {
          db.updateTrial(t.id, { status: "aborted", finishedAt: Date.now() })
          await queue.cancelForPayload("trialId", t.id, "experiment stopped")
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
      const profile = db.resolveProfile(exp.scoringProfileId)
      const trials = db.listTrials({ experimentId: exp.id }).map((t) => ({
        ...t,
        score: trialScoreOf(ctx, t.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired),
        traceCount: db.getTraceEvents(t.id).length,
        artifactCount: db.getArtifacts(t.id).length,
      }))
      res.json({
        experiment: exp,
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
      await ctx.evaluationWorker.runTrial(trial.id)
      const exp = db.getExperiment(trial.experimentId)
      const score = exp ? trialScoreOf(ctx, trial.id, exp.scoringProfileId, exp.passScore, exp.evidenceCoverageRequired) : null
      res.json({ reevaluated: true, score })
    }),
  )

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
