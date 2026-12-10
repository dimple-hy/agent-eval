import { describe, expect, test } from "bun:test"
import type { Observation, ScoringProfile } from "@octoagent-eval/protocol"
import { computeTrialScore, defaultWeights, summarizeScores } from "@octoagent-eval/scoring"

const profile: ScoringProfile = {
  id: "test-v1",
  name: "test",
  version: 1,
  weights: defaultWeights(),
}

const obs = (metricId: string, rawValue: Observation["rawValue"], weight = 1, scale?: Observation["scale"]): Observation => ({
  id: `o-${metricId}`,
  evaluationId: "e1",
  trialId: "t1",
  metricId,
  rawValue,
  weight,
  scale,
})

describe("评分引擎", () => {
  test("布尔观测: true→5, false→0", () => {
    const s = computeTrialScore("t1", [obs("Q01", true), obs("Q04", false)], profile, {
      passScore: 70,
      evidenceCoverageRequired: false,
    })
    const q01 = s.byMetric.find((x) => x.metricId === "Q01")!
    const q04 = s.byMetric.find((x) => x.metricId === "Q04")!
    expect(q01.rating).toBe(5)
    expect(q04.rating).toBe(0)
    expect(s.coverageRate).toBe(15 / 100)
  })

  test("numeric 带目标值: raw/target 归一化", () => {
    const s = computeTrialScore(
      "t1",
      [obs("E01", 120, 1, { kind: "numeric", min: 0, max: 600, invert: true })],
      profile,
      {},
    )
    const e01 = s.byMetric.find((x) => x.metricId === "E01")!
    // 120/600 = 0.2 → invert → 0.8 → 4 分
    expect(e01.rating).toBeCloseTo(4, 6)
  })

  test("rating 型(AI Judge): raw/ratingMax*5", () => {
    const s = computeTrialScore("t1", [obs("Q03", 4, 1, { kind: "rating", ratingMax: 5 })], profile, {})
    expect(s.byMetric.find((x) => x.metricId === "Q03")!.rating).toBeCloseTo(4, 6)
  })

  test("同指标多观测按权重加权", () => {
    const s = computeTrialScore(
      "t1",
      [obs("Q02", true, 15), obs("Q02", true, 5)],
      profile,
      {},
    )
    expect(s.byMetric.find((x) => x.metricId === "Q02")!.rating).toBe(5)
  })

  test("证据覆盖率 < 100% 时 formale=false,展示参考分", () => {
    const s = computeTrialScore("t1", [obs("Q01", true)], profile, { passScore: 70, evidenceCoverageRequired: true })
    expect(s.formal).toBe(false)
    expect(s.coverageRate).toBe(10 / 100)
    expect(s.pass).toBe(false) // coverage 不足且强制要求
  })

  test("覆盖率 100% 时正式分与 pass", () => {
    const all: Observation[] = []
    for (const m of Object.keys(profile.weights)) {
      all.push(obs(m, true, 1))
    }
    const s = computeTrialScore("t1", all, profile, { passScore: 70, evidenceCoverageRequired: true })
    expect(s.formal).toBe(true)
    expect(s.coverageRate).toBe(1)
    expect(s.score).toBe(100)
    expect(s.pass).toBe(true)
  })

  test("skipped 指标不计分也不计入覆盖", () => {
    const s = computeTrialScore("t1", [obs("Q01", true)], profile, { skippedMetrics: ["Q03"] })
    expect(s.byMetric.find((x) => x.metricId === "Q03")!.coverageState).toBe("skipped")
    expect(s.coverageRate).toBe(10 / 100)
  })

  test("summarizeScores 与 computeTrialScore 结果一致(复评一致)", () => {
    const observations = [
      obs("Q01", true, 8),
      obs("Q02", true, 15),
      obs("Q04", false, 10),
      obs("E01", 120, 5, { kind: "numeric", min: 0, max: 600, invert: true }),
    ]
    const computed = computeTrialScore("t1", observations, profile, { passScore: 70, evidenceCoverageRequired: false })
    const summarized = summarizeScores("t1", computed.byMetric, profile, { passScore: 70, evidenceCoverageRequired: false })
    expect(summarized.score).toBeCloseTo(computed.score, 9)
    expect(summarized.coverageRate).toBeCloseTo(computed.coverageRate, 9)
    expect(summarized.pass).toBe(computed.pass)
    expect(summarized.byMetric.map((s) => s.rating)).toEqual(computed.byMetric.map((s) => s.rating))
  })
})
