// 与 docs/API.md 对齐的类型定义（V0.2）

export type ModuleId = 'design' | 'studio' | 'insight' | 'make' | 'harness' | 'external'

export type TrialStatus =
  | 'created'
  | 'queued'
  | 'running'
  | 'collecting'
  | 'evaluated'
  | 'done'
  | 'failed'
  | 'aborted'
  | 'budget-exceeded'

export type ExperimentStatus = 'created' | 'running' | 'completed' | 'stopped' | 'failed'
export type ExperimentType = 'single' | 'ab'
export type CoverageState = 'scored' | 'missing' | 'skipped'
export type ConfigCheck = 'ok' | 'config-mismatch' | 'config-unverified'
export type ArtifactKind = 'input' | 'generated' | 'modified' | 'intermediate'
export type EvidenceType = 'file' | 'assert' | 'log' | 'reason'

export interface AgentCapabilities {
  agent: string
  module: ModuleId
  multiTurn: boolean
  fileInput: boolean
  imageInput: boolean
  streamingEvents: boolean
  contextMetrics: boolean
  configInjection: boolean
  faultInjection: boolean
  crossSession: boolean
}

export interface AgentConfig {
  id: string
  name: string
  kind?: string
  adapter: string
  modelProviderId?: string | null
  modelId?: string | null
  harness?: unknown
  skill?: unknown
  capabilities: AgentCapabilities
  configSnapshot?: unknown
  version: number
  createdAt?: number
}

export type AdapterType = 'demo' | 'octoagent' | 'http-bridge'

export interface CreateAgentInput {
  name: string
  kind?: string
  adapter: AdapterType
  modelProviderId?: string
  modelId?: string
  harness?: Record<string, unknown>
  skill?: Record<string, unknown>
  capabilities?: Partial<AgentCapabilities>
}

export interface Attachment {
  path: string
  sha256: string
  size: number
}

export interface ExecutionConfig {
  mode?: string
  repeat?: number
  timeout_seconds?: number
  max_infra_retries?: number
  interaction?: string
  script?: unknown
}

export interface Budget {
  tokens?: number
  target_duration_seconds?: number
}

export interface ExpectedOutput {
  artifact_type?: string
  entry_file?: string
  required_outputs: string[]
}

export interface EvaluatorRef {
  key: string
  name?: string
  evaluator_id: string
  weight?: number
  is_required?: boolean
  metric_id?: string
  params?: unknown
}

export interface ScoringConfig {
  profile?: string
  pass_score?: number
  evidence_coverage_required?: boolean
}

export interface TaskVersion {
  id: string
  version: number
  name: string
  module: string
  difficulty?: string
  critical?: boolean
  prompt: string
  attachments?: Attachment[]
  execution?: ExecutionConfig
  budget?: Budget
  expected?: ExpectedOutput
  evaluators?: EvaluatorRef[]
  scoring?: ScoringConfig
  task_set_id?: string
  createdAt?: number
}

export interface TaskSet {
  id: string
  name: string
  category?: string
  description?: string
  taskCount?: number
}

/** /tasks 列表项（当前版本任务，含 taskSetId） */
export interface TaskListItem {
  status?: string
  id: string
  version?: number
  name: string
  module: string
  difficulty?: string
  critical?: boolean
  prompt?: string
  attachments?: Attachment[]
  execution?: ExecutionConfig
  budget?: Budget
  expected?: ExpectedOutput
  evaluators?: EvaluatorRef[]
  scoring?: ScoringConfig
  taskSetId?: string
  task_set_id?: string
}

export interface TaskDetail {
  id: string
  taskSetId?: string
  name?: string
  versions: TaskVersion[]
}

export interface TaskImportBody {
  taskSet?: { name?: string; category?: string; description?: string }
  tasks: Array<{ yaml: string; sourcePath?: string }>
}

export interface TaskImportResult {
  imported: number
  skipped: number
  errors: Array<{ id?: string; message: string }>
}

export interface ExperimentVariant {
  id: string
  label: string
  agentConfigId: string
  agentConfigSnapshot?: unknown
  variables?: Record<string, unknown>
}

export interface VariantSummary {
  scoreAvg?: number | null
  passRate?: number | null
  coverageRate?: number | null
}

export interface ExperimentSummary {
  judgedCount?: number
  scoredCount?: number
  decisionCoverage?: number
  trialCount?: number
  completedCount?: number
  passCount?: number
  passRate?: number | null
  coverageRate?: number | null
  scoreAvg?: number | null
  scoreByVariant?: Record<string, VariantSummary>
}

export interface Experiment {
  budgetState?:{usedTokens:number;unknownAttempts:number;totalRemaining?:number;remainingSeconds?:number;estimatedCost:number|null;exhausted?:string}
  mode?: "debug" | "formal"
  taskVersions?: Record<string, number>
  id: string
  name: string
  type: ExperimentType
  taskVersionIds: string[]
  repeatCount: number
  budget?: unknown
  scoringProfileId?: string
  passScore?: number
  evidenceCoverageRequired?: boolean
  status: ExperimentStatus
  createdAt: number
  variants: ExperimentVariant[]
  summary?: ExperimentSummary
}

export interface TrialScore {
  verdict?: string
  score: number | null
  coverageRate: number
  pass: boolean
  formal: boolean
}

export interface Trial {
  id: string
  experimentId: string
  variantId: string
  variantLabel?: string
  taskVersionId: string
  taskVersion?: TaskVersion
  status: TrialStatus
  attempt?: number
  startedAt?: number | null
  finishedAt?: number | null
  infraRetryCount?: number
  agentError?: string | null
  expectedConfig?: unknown
  actualConfig?: unknown
  configCheck?: ConfigCheck | null
  traceCount?: number
  artifactCount?: number
  score?: TrialScore | null
  workspaceDir?: string
}

export interface TraceSpan {
  parent?: string
  name: string
  durationMs?: number
}

export interface TraceEvent {
  id: string
  trialId: string
  traceId: string
  seq: number
  ts: number
  type: string
  span?: TraceSpan | null
  data?: Record<string, unknown> | null
}

export interface Artifact {
  id: string
  trialId: string
  kind: ArtifactKind
  path: string
  sha256: string
  size: number
  phase?: string
  source?: string
  isFinal?: boolean
  mime?: string
}

export interface Evaluation {
  id: string
  trialId: string
  evaluatorId: string
  evaluatorVersion?: string
  status: string
  startedAt?: number | null
  finishedAt?: number | null
  error?: string | null
  observations?: Observation[]
  evidenceCount?: number
}

export interface Observation {
  id: string
  evaluationId: string
  trialId: string
  metricId: string
  rawValue: unknown
  unit?: string
  scale?: unknown
  evidence?: Evidence[]
}

export interface Evidence {
  id: string
  observationId: string
  evaluationId: string
  type: EvidenceType
  ref: string
  content?: unknown
}

export interface Score {
  trialId: string
  metricId: string
  name: string
  dimension: string
  rating: number
  weightedScore: number
  coverageState: CoverageState
  scorerVersion?: string
  rawValue?: unknown
}

export interface TrialDetail {
  attempts?: Array<{attempt: number; workspaceDir: string; startedAt: number; finishedAt: number; result: {status: string}}>
  evaluationRuns?: Array<{id: string; createdAt: number; verdict: string}>
  trial: Trial
  traceEvents: TraceEvent[]
  artifacts: Artifact[]
  evaluations: Evaluation[]
  scores: Score[]
  score?: TrialScore | null
}

export interface MetricStats {
  avg: number
  min: number
  max: number
  count: number
  weight: number
  dimension: string
}

export interface DimensionStats {
  avg: number
  weight: number
  count: number
}

export interface CompareVariant {
  formalResults?: {planned: number; judged: number; passed: number; passRate: number | null}
  id: string
  label: string
  agentConfigName?: string
  trials: number
  completed: number
  passCount: number
  passRate: number
  coverageRate: number
  scoreAvg: number | null
  scoreMedian?: number | null
  scoreByMetric: Record<string, MetricStats>
  scoreByDimension: Record<string, DimensionStats>
  scoreDistribution: number[]
}

export interface DimensionMeta {
  id: string
  name: string
  weight: number
}

export interface MetricMeta {
  id: string
  name: string
  dimension: string
  weight: number
}

export interface CompareResult {
  statistics?: Array<{candidateLabel: string; tasks: number; mean: number; interval95: number[] | null; lowSample: boolean}>
  pairs?: Array<{task: string; version: number; repeat: number; candidateLabel: string; baselineId?: string; candidateId: string; baselineVerdict: string; candidateVerdict: string; delta: number | null; regression: boolean}>
  experimentId: string
  profileId?: string
  passScore?: number
  evidenceCoverageRequired?: boolean
  variants: CompareVariant[]
  dimensionMeta: DimensionMeta[]
  metricMeta: MetricMeta[]
}

export interface SelfCheck {
  recomputeConsistencyRate?: number | null
  recomputeChecked?: number
  recomputeConsistent?: number
  traceCollectionRate?: number | null
  artifactCollectionRate?: number | null
  totalTrials?: number
  coveredTrials?: number
  failedRecompute?: string[]
}

export interface Health {
  ok: boolean
  version?: string
  uptime?: number
  db?: unknown
  workers?: unknown
}

export interface MetaMetric {
  id: string
  name: string
  dimension: string
  weight: number
}

export interface MetaEvaluator {
  id: string
  description?: string
}

export interface ScoringProfile {
  id: string
  name?: string
  version?: string
}

export interface Meta {
  modules: string[]
  evaluators: MetaEvaluator[]
  metrics: MetaMetric[]
  dimensions: DimensionMeta[]
  scoringProfiles: ScoringProfile[]
  adapters: string[]
  taskSets: TaskSet[]
}

export interface CreateExperimentInput {
  mode?: "debug" | "formal"
  taskVersions?: Record<string, number>
  name: string
  type: ExperimentType
  taskVersionIds: string[]
  repeatCount: number
  budget?: { tokens?: number; unlimitedTokens?:boolean; totalTokens?:number; totalDurationSeconds?:number; maxCost?:number; tokenCostPerMillion?:number }
  variants: Array<{ label: string; agentConfigId: string; variables?: Record<string, unknown> }>
  scoringProfileId?: string
  passScore?: number
  evidenceCoverageRequired?: boolean
}

export interface PreflightResult {
  ok: boolean; checkedAt: number; trialCount: number; taskVersions: Record<string,number>
  checks: Array<{key:string;status:'passed'|'failed'|'warning';message:string;taskId?:string;check?:{kind?:string;reason?:string}}>
}
