import { randomUUID } from "node:crypto"
import type {
  Evaluation,
  EvaluationPorts,
  CriterionEvaluation,
  EvaluationResult,
  Evidence,
  Observation,
} from "@octoagent-eval/protocol"
import { computeTrialScore } from "@octoagent-eval/scoring"
import type { EvaluatorRegistry } from "@octoagent-eval/evaluator"

export interface EvaluationWorkerOptions {
  ports: EvaluationPorts
  evaluators: EvaluatorRegistry
  /** rubric 路径解析(默认 rubrics/ 目录) */
  loadRubric?: (ref: string) => string | null
  logger?: (msg: string, meta?: unknown) => void
}

export interface EvaluationWorker {
  runTrial(trialId: string): Promise<void>
}

export function createEvaluationWorker(opts: EvaluationWorkerOptions): EvaluationWorker {
  const log = opts.logger ?? (() => {})

  const running = new Map<string, Promise<void>>()

  async function runTrial(trialId: string): Promise<void> {
    const current = running.get(trialId)
    if (current) return current
    const pending = evaluateTrial(trialId)
    running.set(trialId, pending)
    try { await pending } finally { running.delete(trialId) }
  }

  async function evaluateTrial(trialId: string): Promise<void> {
    const bundle = await opts.ports.loadEvaluationBundle(trialId)
    if (!bundle) {
      log("evaluation: trial 不存在,跳过", { trialId })
      return
    }
    log("evaluation: 开始", { trialId, criteria: bundle.task.evaluators.length })

    const records: CriterionEvaluation[] = []

    const allObservations: Observation[] = []
    const skippedMetrics: string[] = []
    const criteria = bundle.task.evaluators
    const readArtifact = (path: string) => opts.ports.readArtifact(trialId, path)

    for (const criterion of criteria) {
      const evaluation: Evaluation = {
        id: randomUUID(),
        trialId,
        evaluatorId: criterion.evaluatorId,
        evaluatorVersion: "unknown",
        status: "running",
        startedAt: Date.now(),
      }
      const evaluator = opts.evaluators.tryGet(criterion.evaluatorId)
      if (!evaluator) {
        evaluation.status = "skipped"
        evaluation.finishedAt = Date.now()
        evaluation.error = `未知评价器: ${criterion.evaluatorId}`
        if (criterion.metricId) skippedMetrics.push(criterion.metricId)
        records.push({ key: criterion.key, required: criterion.isRequired,
          evaluation,
          observations: [],
          evidence: [
            {
              id: randomUUID(),
              evaluationId: evaluation.id,
              observationId: evaluation.id,
              type: "reason",
              ref: "registry-miss",
              content: { message: evaluation.error },
            },
          ],
        })
        continue
      }
      evaluation.evaluatorVersion = evaluator.version

      try {
        const result: EvaluationResult = await evaluator.evaluate({
          trial: bundle.trial,
          task: bundle.task,
          criterion,
          artifacts: bundle.artifacts,
          trace: bundle.trace,
          observedTokens: bundle.observedTokens,
          sessionExport: undefined,
          readArtifact,
          saveEvidence: (name, bytes, mime) => opts.ports.saveEvidence(trialId, name, bytes, mime),
        })

        const observations: Observation[] = result.observations.map((o) => ({
          id: randomUUID(),
          evaluationId: evaluation.id,
          trialId,
          metricId: o.metricId || criterion.metricId || "Q02",
          rawValue: o.rawValue,
          unit: o.unit,
          weight: criterion.weight,
          scale: o.scale,
        }))
        const firstObsId = observations[0]?.id ?? evaluation.id
        const evidence: Evidence[] = result.evidence.map((e) => ({
          id: randomUUID(),
          evaluationId: evaluation.id,
          observationId: firstObsId,
          type: e.type,
          ref: e.ref,
          content: e.content,
        }))

        evaluation.status = result.status
        evaluation.finishedAt = Date.now()
        records.push({ key: criterion.key, required: criterion.isRequired, evaluation, observations, evidence })
        allObservations.push(...observations)
        if (result.status === "skipped" && criterion.metricId) skippedMetrics.push(criterion.metricId)
      } catch (err) {
        evaluation.status = "skipped"
        evaluation.finishedAt = Date.now()
        evaluation.error = String(err)
        if (criterion.metricId) skippedMetrics.push(criterion.metricId)
        records.push({ key: criterion.key, required: criterion.isRequired,
          evaluation,
          observations: [],
          evidence: [
            {
              id: randomUUID(),
              evaluationId: evaluation.id,
              observationId: evaluation.id,
              type: "reason",
              ref: "evaluator-error",
              content: { message: String(err) },
            },
          ],
        })
      }
    }

    const summary = computeTrialScore(trialId, allObservations, bundle.profile, {
      passScore: bundle.passScore,
      evidenceCoverageRequired: bundle.evidenceCoverageRequired,
      skippedMetrics,
      scorerVersion: `${bundle.profile.id}@${bundle.profile.version}`,
    })

    await opts.ports.publishEvaluation(trialId, records, summary)
    await opts.ports.onTrialSettled(trialId)
    log("evaluation: 完成", {
      trialId,
      referenceScore: summary.score.toFixed(1),
      referenceCoverage: (summary.coverageRate * 100).toFixed(0),
      published: true,
    })
  }

  return { runTrial }
}
