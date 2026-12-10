import type { ConfigCheckState, TrialStatus } from "./constants"
import type { Evaluation, Evidence, Observation } from "./eval"
import type { ScoringProfile, TrialScoreSummary } from "./scoring"
import type { Artifact, AgentConfig, TaskVersion, Trial } from "./types"
import type { TraceEvent } from "./trace"

/* ------------------------------------------------------------------ *
 * 控制面(server)↔ 执行面(worker)接口边界。
 * worker 只依赖这些端口,MVP 由 server 用 SQLite 实现,
 * 后续可替换为 RPC / 分布式队列而不改 worker 逻辑。
 * ------------------------------------------------------------------ */

export interface ExecutionBundle {
  trial: Trial
  task: TaskVersion
  agent: AgentConfig
  variables: Record<string, unknown>
  expectedConfig: Record<string, unknown>
  /** 输入清单:相对路径 → sha256 */
  inputManifest: Record<string, string>
  inputContents: Record<string, Uint8Array>
  timeoutSeconds: number
  maxInfraRetries: number
  budget: { tokens?: number; maxDurationSeconds?: number }
  workspaceDir: string
}

export interface TrialPatch {
  status?: TrialStatus
  startedAt?: number | null
  finishedAt?: number | null
  attempt?: number
  infraRetryCount?: number
  agentError?: Trial["agentError"] | null
  actualConfig?: Record<string, unknown> | null
  configCheck?: ConfigCheckState | null
  workspaceDir?: string
}

export interface ArtifactBlob {
  artifact: Artifact
  bytes: Uint8Array
}

export interface ExecutionPorts {
  loadExecutionBundle(trialId: string): Promise<ExecutionBundle | null>
  updateTrial(trialId: string, patch: TrialPatch): Promise<void>
  saveTraceEvents(trialId: string, traceId: string, events: TraceEvent[]): Promise<void>
  saveArtifacts(trialId: string, blobs: ArtifactBlob[]): Promise<void>
  clearTrialRuntimeData(trialId: string): Promise<void>
  enqueueEvaluation(trialId: string): Promise<void>
  /** 基础设施失败:重置为 queued 并重新入队执行 */
  requeueExecution(trialId: string): Promise<void>
  /** 每个 trial 状态变化后调用,用于判断实验是否全部结束 */
  onTrialSettled(trialId: string): Promise<void>
}

export interface EvaluationBundle {
  trial: Trial
  task: TaskVersion
  artifacts: Artifact[]
  trace: TraceEvent[]
  profile: ScoringProfile
  passScore: number
  evidenceCoverageRequired: boolean
  experimentId: string
}

export interface EvaluationPorts {
  loadEvaluationBundle(trialId: string): Promise<EvaluationBundle | null>
  readArtifact(trialId: string, path: string): Promise<Uint8Array | null>
  /** 历史复评:先清空该 trial 的历史评价/评分 */
  clearTrialEvaluationData(trialId: string): Promise<void>
  saveEvaluation(record: {
    evaluation: Evaluation
    observations: Observation[]
    evidence: Evidence[]
  }): Promise<void>
  saveScores(trialId: string, summary: TrialScoreSummary): Promise<void>
  markEvaluated(trialId: string, evaluatedAt: number): Promise<void>
  onTrialSettled(trialId: string): Promise<void>
}
