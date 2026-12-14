import {
  METRICS,
  type Observation,
  type Score,
  type ScoreCoverageState,
  type ScoringProfile,
  type TrialScoreSummary,
} from "@octoagent-eval/protocol"

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function toNum(v: unknown): number {
  if (typeof v === "number") return v
  if (typeof v === "boolean") return v ? 1 : 0
  const n = Number.parseFloat(String(v))
  return Number.isNaN(n) ? 0 : n
}

/**
 * rawValue → rating(0..5)。确定性映射,保证复评一致。
 */
export function ratingFromObservation(obs: Observation): number {
  const scale = obs.scale
  const raw = obs.rawValue
  if (!scale) {
    if (typeof raw === "boolean") return raw ? 5 : 0
    if (typeof raw === "number") return clamp(raw, 0, 5)
    return typeof raw === "string" && raw.length > 0 ? 5 : 0
  }
  switch (scale.kind) {
    case "boolean":
      return raw ? scale.pass : scale.fail
    case "numeric": {
      const min = scale.min ?? 0
      const max = scale.max ?? 5
      const norm = max === min ? 0 : clamp((toNum(raw) - min) / (max - min), 0, 1)
      const v = scale.invert ? 1 - norm : norm
      return clamp(v * 5, 0, 5)
    }
    case "map": {
      return scale.map[String(raw)] ?? 0
    }
    case "rating": {
      const max = scale.ratingMax || 5
      return clamp((toNum(raw) / max) * 5, 0, 5)
    }
    case "direct":
      return clamp(toNum(raw), 0, 5)
  }
}

export interface ComputeTrialScoreOptions {
  passScore?: number
  evidenceCoverageRequired?: boolean
  skippedMetrics?: string[]
  scorerVersion?: string
}

/** 由已落库的 scores 反推汇总(确定性,与 computeTrialScore 一致,用于读取与自检复算) */
export function summarizeScores(
  trialId: string,
  scores: Score[],
  profile: ScoringProfile,
  opts: { passScore?: number; evidenceCoverageRequired?: boolean } = {},
): TrialScoreSummary {
  const passScore = opts.passScore ?? 70
  const evidenceCoverageRequired = opts.evidenceCoverageRequired ?? true
  const byMetric: Score[] = METRICS.map((metric) => {
    const s = scores.find((x) => x.metricId === metric.id)
    return {
      trialId,
      metricId: metric.id,
      name: metric.name,
      dimension: metric.dimension,
      rating: s?.rating ?? 0,
      weightedScore: s?.weightedScore ?? 0,
      coverageState: s?.coverageState ?? "missing",
      scorerVersion: s?.scorerVersion ?? "",
      rawValue: s?.rawValue,
    }
  })
  let coveredWeight = 0
  let totalWeight = 0
  let rawSum = 0
  for (const metric of METRICS) {
    const weight = profile.weights[metric.id] ?? metric.weight
    totalWeight += weight
    const s = scores.find((x) => x.metricId === metric.id)
    if (s?.coverageState === "scored") {
      coveredWeight += weight
      rawSum += s.weightedScore
    }
  }
  const coverageRate = totalWeight > 0 ? coveredWeight / totalWeight : 0
  const score = coveredWeight > 0 ? 100 * rawSum / coveredWeight : 0
  const formal = coverageRate >= 1 - 1e-9
  const pass = score >= passScore && (!evidenceCoverageRequired || formal)
  return { trialId, score, formal, coverageRate, pass, passScore, byMetric }
}

/**
 * 加权评分 + 证据覆盖率(§11.2)。
 * 综合分仅对 coverage=scored 的指标;覆盖率 < 100% 时给出归一化参考分(formal=false)。
 */
export function computeTrialScore(
  trialId: string,
  observations: Observation[],
  profile: ScoringProfile,
  opts: ComputeTrialScoreOptions = {},
): TrialScoreSummary {
  const passScore = opts.passScore ?? 70
  const evidenceCoverageRequired = opts.evidenceCoverageRequired ?? true
  const skippedMetrics = opts.skippedMetrics ?? []
  const scorerVersion = opts.scorerVersion ?? `${profile.id}@${profile.version}`

  const groups = new Map<string, Observation[]>()
  for (const o of observations) {
    const list = groups.get(o.metricId) ?? []
    list.push(o)
    groups.set(o.metricId, list)
  }

  const byMetric: Score[] = []
  let coveredWeight = 0
  let totalWeight = 0
  let rawSum = 0

  for (const metric of METRICS) {
    const weight = profile.weights[metric.id] ?? metric.weight
    totalWeight += weight
    const obs = groups.get(metric.id)
    let rating = 0
    let state: ScoreCoverageState = "missing"
    let rawValue: Observation["rawValue"] | undefined
    if (obs && obs.length > 0) {
      const wSum = obs.reduce((a, o) => a + (o.weight ?? 1), 0) || 1
      rating = obs.reduce((a, o) => a + ratingFromObservation(o) * (o.weight ?? 1), 0) / wSum
      state = "scored"
      rawValue = obs[obs.length - 1]!.rawValue
    } else if (skippedMetrics.includes(metric.id)) {
      state = "skipped"
    }
    const weightedScore = state === "scored" ? (weight * rating) / 5 : 0
    if (state === "scored") {
      coveredWeight += weight
      rawSum += weightedScore
    }
    byMetric.push({
      trialId,
      metricId: metric.id,
      name: metric.name,
      dimension: metric.dimension,
      rating,
      weightedScore,
      coverageState: state,
      scorerVersion,
      rawValue,
    })
  }

  const coverageRate = totalWeight > 0 ? coveredWeight / totalWeight : 0
  const score = coveredWeight > 0 ? 100 * rawSum / coveredWeight : 0
  const formal = coverageRate >= 1 - 1e-9
  const pass = score >= passScore && (!evidenceCoverageRequired || formal)

  return { trialId, score, formal, coverageRate, pass, passScore, byMetric }
}
