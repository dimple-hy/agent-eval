import {nativeHarnessExpectation,nativeSkillExpectation} from '@octoagent-eval/adapters'
import { experimentBudgetState } from "./budget"
import { createHash } from "node:crypto"
import { judgeTask } from "./judgment"
import {SCRIPTED_CHECKPOINT_PREFIX} from '@octoagent-eval/protocol'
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
  if (agent.adapter === "octoagent") {
    // Display names are evaluator labels, not native runtime configuration.
    return {...(agent.modelId ? {model: agent.modelId} : {}), ...(agent.modelProviderId ? {modelProviderId: agent.modelProviderId} : {}),
      ...(Object.keys(agent.harness).length ? {harness: nativeHarnessExpectation(agent.harness)} : {}),
      ...(Object.keys(agent.skill).length ? {skill: nativeSkillExpectation(agent.skill)} : {}),
      ...(Object.keys(variables).length ? {variables} : {})}
  }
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

      const remaining = experimentBudgetState(db,exp)
      const timeoutSeconds = Math.min(
        remaining.remainingSeconds ?? Infinity,
        task.execution.timeoutSeconds,
        exp.budget.maxDurationSeconds ?? task.execution.timeoutSeconds,
      )
      return {
        trial,
        task,
        agent,
        variables: variant.variables,
        expectedConfig: trial.expectedConfig ?? buildExpectedConfig(agent, variant.variables),
        inputManifest,
        inputContents,
        timeoutSeconds,
        maxInfraRetries: task.execution.maxInfraRetries,
        budget: { tokens: exp.budget.unlimitedTokens ? remaining.totalRemaining : Math.min(exp.budget.tokens ?? task.budget.tokens,remaining.totalRemaining ?? Infinity), maxDurationSeconds: exp.budget.maxDurationSeconds, exhausted:remaining.exhausted },
        workspaceDir: store.workspaceDir(trialId + "/attempt-" + (trial.infraRetryCount + 1)),
      }
    },

    async updateTrial(trialId: string, patch: TrialPatch): Promise<void> {
      queue.write(() => {
        db.updateTrial(trialId, patch)
        if (patch.status === "running") {
          const trial = db.getTrial(trialId)!
          const attempt = trial.infraRetryCount + 1
          db.db.query("INSERT INTO trial_attempts VALUES (?, ?, ?) ON CONFLICT(trial_id,attempt_no) DO NOTHING")
            .run(trialId, attempt, JSON.stringify({attempt, startedAt: trial.startedAt, workspaceDir: trial.workspaceDir,
              result: {status: "running"}, trace: [], artifacts: []}))
          db.updateTrial(trialId, {attempt})
        }
      })
    },

    checkpointTraceEvent(event: TraceEvent): void {
      queue.write(() => db.insertTraceEvents([event]))
    },

    async saveTraceEvents(trialId: string, traceId: string, events: TraceEvent[]): Promise<void> {
      queue.write(() => {
        // Replace only this trace's checkpoints; retries retain their own archived trace.
        db.db.query("DELETE FROM trace_events WHERE trial_id=? AND trace_id=?").run(trialId, traceId)
        db.insertTraceEvents(events.map((e) => ({ ...e, trialId })))
      })
    },

    async saveArtifacts(_trialId: string, blobs): Promise<void> {
      const trialId = blobs[0]?.artifact.trialId ?? ""
      queue.write(() => {
        store.writeArtifactBlobs(trialId, blobs)
        db.insertArtifacts(blobs.map((b) => b.artifact))
      })
    },

    async finishAttempt(trialId, patch, retry, usage) {
      queue.write(() => {
        const trial = db.getTrial(trialId)!
        const attempt = trial.infraRetryCount + 1
        const snapshot = {attempt, usage, workspaceDir: trial.workspaceDir, startedAt: trial.startedAt,
          finishedAt: Date.now(), result: patch, trace: db.getTraceEvents(trialId), artifacts: db.getArtifacts(trialId)}
        db.db.query("INSERT INTO trial_attempts VALUES (?, ?, ?) ON CONFLICT(trial_id,attempt_no) DO UPDATE SET snapshot_json=excluded.snapshot_json")
          .run(trialId, attempt, JSON.stringify(snapshot))
        if (retry) {
          db.clearTrialRuntimeData(trialId)
          db.updateTrial(trialId, {status: "queued", attempt, infraRetryCount: attempt, startedAt: null, agentError: null})
          queue.enqueueSync("execute", {trialId}, {delayMs: 300})
        } else {
          db.updateTrial(trialId, {...patch, attempt})
          queue.enqueueSync("evaluate", {trialId})
        }
      })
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
      const profile = exp ? db.experimentProfile(exp) : db.resolveProfile(profileId)
      const attempts = (db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=?").all(trialId) as Array<{snapshot_json:string}>)
        .map(row => JSON.parse(row.snapshot_json)).filter(row => row.startedAt != null)
      const observedTokens = attempts.length > 0 && attempts.every(row => typeof row.usage?.tokens === "number" && Number.isFinite(row.usage.tokens) && row.usage.tokens >= 0)
        ? attempts.reduce((sum,row) => sum + row.usage.tokens, 0) : undefined
      return {
        trial,
        task,
        artifacts: db.getArtifacts(trialId),
        trace: db.getTraceEvents(trialId),
        observedTokens,
        profile,
        passScore: exp?.passScore ?? task.scoring.passScore,
        evidenceCoverageRequired: exp?.evidenceCoverageRequired ?? task.scoring.evidenceCoverageRequired,
        experimentId: trial.experimentId,
      }
    },

    async readArtifact(trialId: string, path: string): Promise<Uint8Array | null> {
      const norm = (p: string) => p.replace(/^\.?\//, "").replace(/^workspace\//, "")
      const target = norm(path)
      const all=db.getArtifacts(trialId)
      const artifact=all.find(a=>norm(a.path)===target)??all.find(a=>!norm(a.path).startsWith(SCRIPTED_CHECKPOINT_PREFIX)&&norm(a.path).endsWith(`/${target}`))
      if (!artifact) {
        const trial = db.getTrial(trialId)
        const asset = trial && db.getTaskVersion(trial.taskVersionId, trial.taskVersion)?.attachments.find(a => norm(a.path) === target)
        return asset ? store.readAsset(asset.sha256) : null
      }
      return store.readArtifactBytes(trialId, artifact.sha256)
    },

    async saveEvidence(trialId, _name, bytes, mime) {
      return queue.write(() => store.saveEvidence(trialId, bytes, mime))
    },

    async publishEvaluation(trialId, records, summary) {
      queue.write(() => {
        const trial = db.getTrial(trialId)!
        const task = db.getTaskVersion(trial.taskVersionId, trial.taskVersion)!
        const exp = db.getExperiment(trial.experimentId)!
        const profile = db.experimentProfile(exp)
        const judgment = judgeTask(trial, task, profile, summary, records)
        const policy = {
          profile: {id: profile.id,version: profile.version,weights: profile.weights,functionSpec: profile.functionSpec}, passScore: exp.passScore, scoringVersion: "task-v2",
          configComparisonVersion: "effective-fields-v2",
          criteria: task.evaluators,
          evaluators: records.map(record => ({
            key: record.key, version: record.evaluation.evaluatorVersion,
            judges: record.evidence.filter(e => e.ref.startsWith("judge:")).map(e => ({
              model: e.ref, rubric: (e.content as {rubricHash?: string})?.rubricHash,
              calibration:(e.content as {calibration?:unknown})?.calibration,
            })),
          })),
        }
        const policyHash = createHash("sha256").update(JSON.stringify(policy)).digest("hex")
        const report = { ...judgment, experimentMode: exp.mode ?? "debug", policyHash, profile, summary, records, configCheck: trial.configCheck, executionStatus: trial.status }
        db.db.query("INSERT INTO evaluation_runs VALUES (?, ?, ?, ?)").run(
          crypto.randomUUID(), trialId, Date.now(), JSON.stringify(report),
        )
        db.clearTrialEvaluationData(trialId)
        for (const record of records) db.saveEvaluation(record)
        db.saveScores(trialId, summary.byMetric)
        db.markEvaluated(trialId, Date.now())
      })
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
  const trials = db.listTrials({ experimentId: exp.id, limit: -1 })
  if (trials.length === 0) return
  const allSettled = trials.every((t) => TERMINAL.has(t.status) && t.evaluatedAt !== undefined)
  if (allSettled) db.setExperimentStatus(exp.id, "completed")
}

export type { Trial, Artifact }
