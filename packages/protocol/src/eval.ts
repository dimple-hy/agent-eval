import type { AcceptanceCriterion, Artifact, TaskVersion, Trial } from "./types"
import type { TraceEvent } from "./trace"

export type RawValue = number | string | boolean

/**
 * rawValue → rating(0..5) 的确定性映射方式,随观测一起入库,
 * 保证历史复评与首次评分结果完全一致(重算一致率 100%)。
 */
export type ObservationScale =
  | { kind: "boolean"; pass: number; fail: number }
  | { kind: "numeric"; min?: number; max?: number; invert?: boolean }
  | { kind: "map"; map: Record<string, number> }
  | { kind: "rating"; ratingMax: number }
  | { kind: "direct" }

export interface Observation {
  id?: string
  evaluationId: string
  trialId?: string
  metricId: string
  rawValue: RawValue
  unit?: string
  /** 来源验收规则的权重,用于同一指标下多规则加权 */
  weight?: number
  scale?: ObservationScale
}

export type EvidenceType = "file" | "assert" | "log" | "reason"

export interface Evidence {
  id?: string
  observationId: string
  evaluationId: string
  type: EvidenceType
  ref: string
  content?: unknown
}

export interface Evaluation {
  id: string
  trialId: string
  evaluatorId: string
  evaluatorVersion: string
  status: "running" | "passed" | "failed" | "skipped"
  startedAt?: number
  finishedAt?: number
  error?: string
}

export interface EvaluationSummary extends Evaluation {
  observationCount: number
  evidenceCount: number
}

/* ---- Evaluator 插件契约 ---- */

export interface EvaluatorInput {
  trial: Trial
  task: TaskVersion
  /** 当前验收规则(含 params 与绑定的 metricId) */
  criterion?: AcceptanceCriterion
  artifacts: Artifact[]
  trace: TraceEvent[]
  sessionExport?: unknown
  /** 按产物相对路径读取内容(由 worker 注入,评价器不感知存储实现) */
  readArtifact?: (path: string) => Promise<Uint8Array | null>
}

export interface EvaluationResult {
  observations: Array<{
    metricId: string
    rawValue: RawValue
    unit?: string
    scale?: ObservationScale
  }>
  evidence: Array<{ type: EvidenceType; ref: string; content?: unknown }>
  status: "passed" | "failed" | "skipped"
}

export interface Evaluator {
  id: string
  version: string
  evaluate(input: EvaluatorInput): Promise<EvaluationResult>
}
