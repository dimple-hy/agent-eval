import type { RawValue } from "./eval"

export const DIMENSIONS = ["quality", "autonomy", "efficiency", "robustness", "interaction"] as const
export type Dimension = (typeof DIMENSIONS)[number]

export const DIMENSION_NAMES: Record<Dimension, string> = {
  quality: "成果质量",
  autonomy: "自主执行",
  efficiency: "执行效率",
  robustness: "任务鲁棒性",
  interaction: "交互迭代",
}

export interface MetricDef {
  id: string
  name: string
  weight: number
  dimension: Dimension
  measure: string
  evaluatorId?: string
}

/**
 * 指标注册中心:19 项,V4.0 口径(权重合计 100)。
 */
export const METRICS: MetricDef[] = [
  // 成果质量 40
  { id: "Q01", name: "需求符合度", weight: 10, dimension: "quality", measure: "成果是否满足任务需求" },
  { id: "Q02", name: "成果正确性", weight: 10, dimension: "quality", measure: "成果内容/数据是否正确" },
  { id: "Q03", name: "专业质量", weight: 10, dimension: "quality", measure: "专业深度与质量" },
  { id: "Q04", name: "交付完整性", weight: 5, dimension: "quality", measure: "交付物是否完整" },
  { id: "Q05", name: "成果可用性", weight: 5, dimension: "quality", measure: "成果是否可用" },
  // 自主执行 25
  { id: "A01", name: "需求理解", weight: 5, dimension: "autonomy", measure: "需求理解是否准确" },
  { id: "A02", name: "任务规划", weight: 5, dimension: "autonomy", measure: "是否有合理规划" },
  { id: "A03", name: "工具及Skill", weight: 5, dimension: "autonomy", measure: "工具/Skill 使用是否得当" },
  { id: "A04", name: "自我修复", weight: 5, dimension: "autonomy", measure: "遇到错误是否自我修复" },
  { id: "A05", name: "长程执行", weight: 5, dimension: "autonomy", measure: "长任务持续推进能力" },
  // 执行效率 15
  { id: "E01", name: "任务耗时", weight: 5, dimension: "efficiency", measure: "耗时是否在目标内" },
  { id: "E02", name: "资源成本", weight: 5, dimension: "efficiency", measure: "Token/成本消耗" },
  { id: "E03", name: "执行路径", weight: 5, dimension: "efficiency", measure: "执行路径是否高效" },
  // 任务鲁棒性 10
  { id: "R01", name: "异常恢复", weight: 4, dimension: "robustness", measure: "异常恢复能力" },
  { id: "R02", name: "重复稳定性", weight: 3, dimension: "robustness", measure: "多次执行结果稳定性" },
  { id: "R03", name: "上下文保持", weight: 3, dimension: "robustness", measure: "长上下文保持能力" },
  // 交互迭代 10
  { id: "I01", name: "人工介入", weight: 4, dimension: "interaction", measure: "是否需人工介入" },
  { id: "I02", name: "修改准确性", weight: 4, dimension: "interaction", measure: "多轮修改是否准确" },
  { id: "I03", name: "交互反馈", weight: 2, dimension: "interaction", measure: "交互反馈质量" },
]

export const METRIC_MAP: Record<string, MetricDef> = Object.fromEntries(
  METRICS.map((m) => [m.id, m]),
)

export const DIMENSION_WEIGHTS: Record<Dimension, number> = {
  quality: 40,
  autonomy: 25,
  efficiency: 15,
  robustness: 10,
  interaction: 10,
}

export type ScoreCoverageState = "scored" | "missing" | "skipped"

export interface Score {
  trialId: string
  metricId: string
  name?: string
  dimension?: Dimension
  rating: number
  weightedScore: number
  coverageState: ScoreCoverageState
  scorerVersion: string
  rawValue?: RawValue
}

export interface TrialScoreSummary {
  trialId: string
  score: number // 已覆盖指标的加权分(0..100);覆盖率 100% 时为正式综合分
  formal: boolean // 是否可作正式综合分(coverage == 100%)
  coverageRate: number // 0..1
  pass: boolean
  passScore: number
  byMetric: Score[]
}

export interface ScoringProfile {
  id: string
  name: string
  version: number
  /** metricId → weight(合计 100,缺失按指标注册中心默认值补齐) */
  weights: Record<string, number>
  functionSpec?: Record<string, unknown>
  createdAt?: number
}
