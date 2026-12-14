import { latestReport } from "./reports"
import { pairedStatistics } from "./reports"
import { compareTrials, type Judgment } from "./paired"
import { Router } from "express"
import {
  ADAPTER_TYPES,
  DIMENSIONS,
  DIMENSION_NAMES,
  METRICS,
  PLATFORM_VERSION,
  type Dimension,
  type Score,
} from "@octoagent-eval/protocol"
import { computeTrialScore, dimensionWeight, summarizeScores } from "@octoagent-eval/scoring"
import type { ApiContext } from "./routes"

export function createMetaRouter(ctx: ApiContext): Router {
  const router = Router()
  const { db } = ctx

  router.get("/health", async (_req, res) => {
    res.json({
      ok: true,
      version: PLATFORM_VERSION,
      uptime: Date.now() - ctx.startedAt,
      db: "ok",
      workers: {
        activeExecutions: ctx.executionWorker.activeCount(),
        queue: await ctx.queue.stats(),
      },
    })
  })

  router.get("/meta", (_req, res) => {
    res.json({
      version: PLATFORM_VERSION,
      modules: ["design", "studio", "insight", "make", "harness", "external"],
      evaluators: ctx.evaluators.list(),
      metrics: METRICS,
      dimensions: DIMENSIONS.map((d: Dimension) => ({ id: d, name: DIMENSION_NAMES[d], weight: dimensionWeight(d) })),
      scoringProfiles: db.listScoringProfiles().map((p) => ({ id: p.id, name: p.name, version: p.version })),
      adapters: ADAPTER_TYPES,
      adaptersConfigured: {
        octoagent: Boolean(ctx.config.octoagent.baseURL),
        httpBridge: Boolean(ctx.config.httpBridge.baseURL),
      },
      taskSets: db.listTaskSets(),
    })
  })

  router.get("/selfcheck", async (_req, res) => {
    res.json(await computeSelfcheck(ctx))
  })

  router.get("/analysis/experiments/:id/compare", (req, res) => {
    const id = req.params.id
    if (!id) {
      res.status(404).json({ error: { code: "not_found", message: "缺少实验 id" } })
      return
    }
    const exp = db.getExperiment(id)
    if (!exp) {
      res.status(404).json({ error: { code: "not_found", message: `实验不存在: ${id}` } })
      return
    }
    const profile = db.experimentProfile(exp)
    const trials = db.listTrials({ experimentId: exp.id, limit: -1 })
    const rows = db.db.query(`SELECT r.trial_id AS id,
      json_extract(r.report_json, '$.verdict') AS verdict,
      json_extract(r.report_json, '$.policyHash') AS policyHash,
      json_extract(r.report_json, '$.score') AS score,
      json_extract(r.report_json, '$.formal') AS formal
      FROM evaluation_runs r JOIN trials t ON t.id = r.trial_id
      WHERE t.experiment_id = ? AND r.rowid = (SELECT MAX(last.rowid) FROM evaluation_runs last WHERE last.trial_id = t.id)`).all(exp.id) as Array<Judgment & {id: string}>
    const judgments = new Map<string, Judgment>(rows.map(row => [row.id, row]))
    const pairs = compareTrials(exp, trials, judgments)
    const scoredTrials = trials
      .map((t) => ({ trial: t, scores: db.getScoresForTrial(t.id) }))
      .filter((x) => x.scores.length > 0)

    const variants = exp.variants.map((v) => {
      const planned = trials.filter(t => t.variantId === v.id)
      const judged = planned.map(t => judgments.get(t.id)).filter((j): j is Judgment => !!j && j.verdict !== "unverified")
      const passed = judged.filter(j => j.verdict === "passed").length
      const vScored = scoredTrials.filter((s) => s.trial.variantId === v.id)
      const trialSummaries = vScored.map((s) =>
        summarizeScores(s.trial.id, s.scores, profile, {
          passScore: exp.passScore,
          evidenceCoverageRequired: exp.evidenceCoverageRequired,
        }),
      )

      const scoreByMetric: Record<
        string,
        { avg: number; min: number; max: number; count: number; weight: number; dimension: Dimension }
      > = {}
      for (const m of METRICS) {
        const ratings = vScored
          .map((s) => s.scores.find((x) => x.metricId === m.id))
          .filter((x): x is Score => x !== undefined && x.coverageState === "scored")
        scoreByMetric[m.id] = ratings.length
          ? {
              avg: ratings.reduce((a, x) => a + x.rating, 0) / ratings.length,
              min: Math.min(...ratings.map((x) => x.rating)),
              max: Math.max(...ratings.map((x) => x.rating)),
              count: ratings.length,
              weight: profile.weights[m.id] ?? m.weight,
              dimension: m.dimension,
            }
          : { avg: 0, min: 0, max: 0, count: 0, weight: profile.weights[m.id] ?? m.weight, dimension: m.dimension }
      }

      const scoreByDimension: Record<string, { avg: number; weight: number; count: number }> = {}
      for (const d of DIMENSIONS) {
        const dimMetrics = METRICS.filter((m) => m.dimension === d)
        const scored = dimMetrics
          .map((m) => scoreByMetric[m.id])
          .filter((s): s is NonNullable<typeof s> => s !== undefined && s.count > 0)
        scoreByDimension[d] = scored.length
          ? {
              avg: scored.reduce((a, s) => a + s.avg, 0) / scored.length,
              weight: dimensionWeight(d),
              count: scored.length,
            }
          : { avg: 0, weight: dimensionWeight(d), count: 0 }
      }

      const scores = planned.map(t => judgments.get(t.id)).filter((j): j is Judgment => !!j && j.formal && j.score !== null).map(j => j.score!)
      const sorted = [...scores].sort((a, b) => a - b)
      const scoreAvg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
      const scoreMedian = sorted.length
        ? sorted.length % 2
          ? sorted[(sorted.length - 1) / 2]!
          : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2
        : null
      const distribution = Array.from({ length: 10 }, () => 0)
      for (const s of scores) {
        const bin = Math.min(9, Math.floor(s / 10))
        distribution[bin]! += 1
      }

      return {
        id: v.id,
        formalResults: {planned: planned.length, judged: judged.length, passed, passRate: judged.length ? passed / judged.length : null},
        label: v.label,
        agentConfigName: (v.agentConfigSnapshot as { name?: string }).name ?? v.agentConfigId,
        trials: trials.filter(t => t.variantId === v.id).length,
        completed: vScored.filter((s) => TERMINAL_HAS(s.trial.status) && s.trial.evaluatedAt !== undefined).length,
        passCount: passed,
        passRate: judged.length ? passed / judged.length : 0,
        coverageRate: planned.length
          ? planned.reduce((sum,t) => sum + (latestReport(db,t.id)?.coverage ?? 0),0) / planned.length
          : 0,
        scoreAvg,
        scoreMedian,
        scoreByMetric,
        scoreByDimension,
        scoreDistribution: distribution,
      }
    })

    res.json({
      experimentId: exp.id,
      experimentName: exp.name,
      pairs,
      statistics: pairedStatistics(pairs),
      profileId: profile.id,
      passScore: exp.passScore,
      evidenceCoverageRequired: exp.evidenceCoverageRequired,
      dimensionMeta: DIMENSIONS.map((d) => ({ id: d, name: DIMENSION_NAMES[d], weight: dimensionWeight(d) })),
      metricMeta: METRICS.map((m) => ({ id: m.id, name: m.name, dimension: m.dimension, weight: m.weight })),
      variants,
    })
  })

  return router
}

const TERMINAL_HAS = (status: string): boolean => new Set(["done", "failed", "aborted", "budget-exceeded"]).has(status)

/** 平台自检:评分重算一致率 / Trace 采集完整率 / 产物采集完整率 */
export async function computeSelfcheck(ctx: ApiContext): Promise<{
  recomputeConsistencyRate: number
  recomputeChecked: number
  recomputeConsistent: number
  failedRecompute: string[]
  traceCollectionRate: number
  artifactCollectionRate: number
  totalTrials: number
  evaluatedTrials: number
}> {
  const { db } = ctx
  const trials = db.listTrials({limit: -1})
  const evaluated = trials.filter((t) => t.evaluatedAt !== undefined)
  let checked = 0
  let consistent = 0
  const failedRecompute: string[] = []

  for (const t of evaluated) {
    const exp = db.getExperiment(t.experimentId)
    const task = db.getTaskVersion(t.taskVersionId, t.taskVersion)
    if (!exp || !task) continue
    const stored = db.getScoresForTrial(t.id)
    if (stored.length === 0) continue
    const profile = db.experimentProfile(exp)
    const obs = db.getObservationsForTrial(t.id)
    const skippedMetrics = stored.filter((s) => s.coverageState === "skipped").map((s) => s.metricId)
    const recomputed = computeTrialScore(t.id, obs, profile, {
      passScore: exp.passScore,
      evidenceCoverageRequired: exp.evidenceCoverageRequired,
      skippedMetrics,
    })
    const summarized = summarizeScores(t.id, stored, profile, {
      passScore: exp.passScore,
      evidenceCoverageRequired: exp.evidenceCoverageRequired,
    })
    checked += 1
    const same =
      Math.abs(recomputed.score - summarized.score) < 1e-6 &&
      Math.abs(recomputed.coverageRate - summarized.coverageRate) < 1e-9
    if (same) consistent += 1
    else failedRecompute.push(t.id)
  }

  const traceRate = trials.length > 0 ? trials.filter((t) => db.getTraceEvents(t.id).length > 0).length / trials.length : 0
  const artifactRate = trials.length > 0 ? trials.filter((t) => db.getArtifacts(t.id).length > 0).length / trials.length : 0

  return {
    recomputeConsistencyRate: checked > 0 ? consistent / checked : 0,
    recomputeChecked: checked,
    recomputeConsistent: consistent,
    failedRecompute,
    traceCollectionRate: traceRate,
    artifactCollectionRate: artifactRate,
    totalTrials: trials.length,
    evaluatedTrials: evaluated.length,
  }
}
