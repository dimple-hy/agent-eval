import type {
  AgentConfig,
  Artifact,
  ExecutionBundle,
  ExecutionPorts,
  EvaluationBundle,
  EvaluationPorts,
  Trial,
  TrialPatch,
  TraceEvent,
} from "@octoagent-eval/protocol"
import type { EvalDB } from "./db"
import type { ArtifactStore } from "./storage"
import type { SqliteQueue } from "./queue"

const TERMINAL = new Set(["done", "failed", "aborted", "budget-exceeded"])

export function buildExpectedConfig(agent: AgentConfig, variables: Record<string, unknown>): Record<string, unknown> {
  return {
    agent: agent.name,
    ...(agent.modelId ? { model: agent.modelId } : {}),
    harness: agent.harness,
    skill: agent.skill,
    variables,
  }
}

export interface PortsDeps {
  db: EvalDB
  store: ArtifactStore
  queue: SqliteQueue
}

export function createExecutionPorts(deps: PortsDeps): ExecutionPorts {
  const { db, store, queue } = deps

  return {
    async loadExecutionBundle(trialId): Promise<ExecutionBundle | null> {
      const trial = db.getTrial(trialId)
      if (!trial) return null
      const task = db.getTaskVersion(trial.taskVersionId, trial.taskVersion)
      if (!task) return null
      const exp = db.getExperiment(trial.experimentId)
      if (!exp) return null
      const variant = exp.variants.find((v) => v.id === trial.variantId)
      if (!variant) return null
      const agent = variant.agentConfigSnapshot as unknown as AgentConfig

      const inputManifest: Record<string, string> = {}
      const inputContents: Record<string, Uint8Array> = {}
      for (const a of task.attachments) {
        inputManifest[a.path] = a.sha256
        const bytes = store.readAsset(a.sha256)
        if (bytes) inputContents[a.path] = bytes
      }

      const timeoutSeconds = Math.min(
        task.execution.timeoutSeconds,
        exp.budget.maxDurationSeconds ?? task.execution.timeoutSeconds,
      )
      return {
        trial,
        task,
        agent,
        variables: variant.variables,
        expectedConfig: buildExpectedConfig(agent, variant.variables),
        inputManifest,
        inputContents,
        timeoutSeconds,
        maxInfraRetries: task.execution.maxInfraRetries,
        budget: { tokens: exp.budget.tokens ?? task.budget.tokens, maxDurationSeconds: exp.budget.maxDurationSeconds },
        workspaceDir: store.workspaceDir(trialId),
      }
    },

    async updateTrial(trialId: string, patch: TrialPatch): Promise<void> {
      db.updateTrial(trialId, patch)
    },

    async saveTraceEvents(trialId: string, _traceId: string, events: TraceEvent[]): Promise<void> {
      db.insertTraceEvents(events.map((e) => ({ ...e, trialId })))
    },

    async saveArtifacts(_trialId: string, blobs): Promise<void> {
      const trialId = blobs[0]?.artifact.trialId ?? ""
      store.writeArtifactBlobs(trialId, blobs)
      db.insertArtifacts(blobs.map((b) => b.artifact))
    },

    async clearTrialRuntimeData(trialId: string): Promise<void> {
      db.clearTrialRuntimeData(trialId)
      store.deleteTrialArtifacts(trialId)
    },

    async enqueueEvaluation(trialId: string): Promise<void> {
      await queue.enqueue("evaluate", { trialId })
    },

    async requeueExecution(trialId: string): Promise<void> {
      await queue.enqueue("execute", { trialId }, { delayMs: 300 })
    },

    async onTrialSettled(trialId: string): Promise<void> {
      checkExperimentCompletion(db, trialId)
    },
  }
}

export function createEvaluationPorts(deps: PortsDeps): EvaluationPorts {
  const { db, store, queue } = deps

  return {
    async loadEvaluationBundle(trialId): Promise<EvaluationBundle | null> {
      const trial = db.getTrial(trialId)
      if (!trial) return null
      const task = db.getTaskVersion(trial.taskVersionId, trial.taskVersion)
      if (!task) return null
      const exp = db.getExperiment(trial.experimentId)
      const profileId = exp?.scoringProfileId ?? task.scoring.profile
      const profile = db.resolveProfile(profileId)
      return {
        trial,
        task,
        artifacts: db.getArtifacts(trialId),
        trace: db.getTraceEvents(trialId),
        profile,
        passScore: exp?.passScore ?? task.scoring.passScore,
        evidenceCoverageRequired: exp?.evidenceCoverageRequired ?? task.scoring.evidenceCoverageRequired,
        experimentId: trial.experimentId,
      }
    },

    async readArtifact(trialId: string, path: string): Promise<Uint8Array | null> {
      const norm = (p: string) => p.replace(/^\.?\//, "").replace(/^workspace\//, "")
      const target = norm(path)
      const artifact = db
        .getArtifacts(trialId)
        .find((a) => norm(a.path) === target || norm(a.path).endsWith(`/${target}`))
      if (!artifact) return null
      return store.readArtifactBytes(trialId, artifact.sha256)
    },

    async clearTrialEvaluationData(trialId: string): Promise<void> {
      db.clearTrialEvaluationData(trialId)
    },

    async saveEvaluation(record) {
      db.saveEvaluation(record)
    },

    async saveScores(trialId: string, summary) {
      db.saveScores(trialId, summary.byMetric)
    },

    async markEvaluated(trialId: string, at: number): Promise<void> {
      db.markEvaluated(trialId, at)
    },

    async onTrialSettled(trialId: string): Promise<void> {
      checkExperimentCompletion(db, trialId)
    },
  }
}

function checkExperimentCompletion(db: EvalDB, trialId: string): void {
  const trial = db.getTrial(trialId)
  if (!trial) return
  const exp = db.getExperiment(trial.experimentId)
  if (!exp || exp.status !== "running") return
  const trials = db.listTrials({ experimentId: exp.id })
  if (trials.length === 0) return
  const allSettled = trials.every((t) => TERMINAL.has(t.status) && t.evaluatedAt !== undefined)
  if (allSettled) db.setExperimentStatus(exp.id, "completed")
}

export type { Trial, Artifact }
