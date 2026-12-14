import type {
  AdapterType,
  ArtifactKind,
  ConfigCheckState,
  Difficulty,
  ExecutionMode,
  ExperimentStatus,
  InteractionStrategy,
  Module,
  TrialStatus,
} from "./constants"

/* ------------------------------------------------------------------ *
 * 任务与资产
 * ------------------------------------------------------------------ */

export interface TaskScriptStep {
  when: "agent_asks" | "after"
  reply: string
}

export interface TaskExecution {
  mode: ExecutionMode
  repeat: number
  timeoutSeconds: number
  maxInfraRetries: number
  interaction: InteractionStrategy
  script?: TaskScriptStep[]
  /** Exact declared output paths captured by the worker before each scripted follow-up. */
  checkpointPaths?: string[]
}

export interface TaskBudget {
  tokens: number
  targetDurationSeconds: number
}

export interface ExpectedOutputs {
  artifactType?: string
  entryFile?: string
  requiredOutputs: string[]
}

export interface TaskAsset {
  path: string
  sha256: string
  size: number
}

export interface AcceptanceCriterion {
  key: string
  name: string
  evaluatorId: string
  evaluatorVersion?: string
  weight: number
  isRequired: boolean
  /** 绑定到 19 指标注册中心中的指标 id(Q01..Q05 / A01.. / E01.. / R01.. / I01..) */
  metricId?: string
  params: Record<string, unknown>
}

export interface TaskScoring {
  profile: string
  passScore: number
  evidenceCoverageRequired: boolean
}

/** Author-declared coverage, not an observed Agent configuration or a rights approval. */
export interface TaskCoverage {
  primaryCapability: string
  framework: string
  language: string
  family: string
  sourceId: string
}

export interface TaskVersion {
  id: string
  version: number
  name: string
  module: Module
  difficulty: Difficulty
  critical: boolean
  coverage?: TaskCoverage
  prompt: string
  attachments: TaskAsset[]
  execution: TaskExecution
  budget: TaskBudget
  expected: ExpectedOutputs
  evaluators: AcceptanceCriterion[]
  scoring: TaskScoring
  taskSetId?: string
  createdAt?: number
}

export interface TaskSetDef {
  id: string
  name: string
  category: string
  description: string
  version?: number
}

/* ------------------------------------------------------------------ *
 * Agent 接入
 * ------------------------------------------------------------------ */

export type AgentCapabilityModule = Module

export interface AgentCapabilities {
  agent: string
  module: AgentCapabilityModule
  multiTurn: boolean
  fileInput: boolean
  imageInput: boolean
  streamingEvents: boolean
  contextMetrics: boolean
  configInjection: boolean
  faultInjection: boolean
  crossSession: boolean
}

export type CapabilityCheck =
  | { ok: true }
  | { ok: false; kind: "partial"; missing: string[] }
  | { ok: false; kind: "incompatible"; reason: string }

export interface AgentConfig {
  id: string
  name: string
  kind: string
  adapter: AdapterType
  modelProviderId?: string
  modelId?: string
  harness: Record<string, unknown>
  skill: Record<string, unknown>
  capabilities: AgentCapabilities
  /** 不可变配置快照,用于历史可追溯 */
  configSnapshot: Record<string, unknown>
  version: number
  createdAt: number
}

/* ------------------------------------------------------------------ *
 * 实验与执行
 * ------------------------------------------------------------------ */

export interface ExperimentBudget {
  /** Explicitly disable the per-trial task Token cap; aggregate limits still apply. */
  unlimitedTokens?: boolean
  totalTokens?: number
  totalDurationSeconds?: number
  tokenCostPerMillion?: number
  tokens?: number
  maxCost?: number
  maxDurationSeconds?: number
}

export type ExperimentType = "single" | "ab"

export interface ExperimentVariantInput {
  label: string
  agentConfigId: string
  variables?: Record<string, unknown>
}

export interface ExperimentVariant {
  id: string
  label: string
  agentConfigId: string
  /** 创建实验时冻结的 Agent 配置快照 */
  agentConfigSnapshot: Record<string, unknown>
  variables: Record<string, unknown>
}

export interface Experiment {
  mode?: "debug" | "formal"
  id: string
  name: string
  type: ExperimentType
  taskVersions?: Record<string, number>
  taskVersionIds: string[]
  repeatCount: number
  budget: ExperimentBudget
  scoringProfileId: string
  passScore: number
  evidenceCoverageRequired: boolean
  status: ExperimentStatus
  createdAt: number
  variants: ExperimentVariant[]
}

export interface Trial {
  id: string
  experimentId: string
  variantId: string
  variantLabel?: string
  taskVersionId: string
  taskVersion: number
  status: TrialStatus
  repeatIndex?: number
  attempt: number
  startedAt?: number
  finishedAt?: number
  /** 评价完成时间(实验完成判定用) */
  evaluatedAt?: number
  infraRetryCount: number
  agentError?: { kind: string; message: string; detail?: unknown }
  expectedConfig?: Record<string, unknown>
  actualConfig?: Record<string, unknown>
  configCheck?: ConfigCheckState
  workspaceDir?: string
  createdAt: number
}

/* ------------------------------------------------------------------ *
 * 产物
 * ------------------------------------------------------------------ */

export interface Artifact {
  id: string
  trialId: string
  kind: ArtifactKind
  path: string
  sha256: string
  size: number
  phase: string
  source: ArtifactKind
  isFinal: boolean
  mime: string
}
