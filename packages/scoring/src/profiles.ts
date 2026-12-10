import { METRICS, type ScoringProfile } from "@octoagent-eval/protocol"

export function defaultWeights(): Record<string, number> {
  return Object.fromEntries(METRICS.map((m) => [m.id, m.weight]))
}

export const DEFAULT_SCORING_PROFILE: ScoringProfile = {
  id: "default-v1",
  name: "默认评分档(V4.0 口径)",
  version: 1,
  weights: defaultWeights(),
  functionSpec: { rule: "weighted-sum-5scale", coverage: "evidence-coverage-required" },
}

export const DESIGN_SCORING_PROFILE: ScoringProfile = {
  id: "design-v1",
  name: "设计类评分档",
  version: 1,
  weights: defaultWeights(),
  functionSpec: { rule: "weighted-sum-5scale", coverage: "evidence-coverage-required", domain: "design" },
}

export const BUILTIN_PROFILES: ScoringProfile[] = [DEFAULT_SCORING_PROFILE, DESIGN_SCORING_PROFILE]

export function getBuiltinProfile(id: string): ScoringProfile | undefined {
  return BUILTIN_PROFILES.find((p) => p.id === id)
}

/** 校验权重:未知指标剔除,缺失补默认,不要求恰好 100(由归一化处理) */
export function normalizeWeights(weights: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...defaultWeights() }
  for (const [id, w] of Object.entries(weights)) {
    if (METRICS.some((m) => m.id === id)) out[id] = w
  }
  return out
}
