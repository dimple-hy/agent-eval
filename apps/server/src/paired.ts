import type { Experiment, Trial } from "@octoagent-eval/protocol"

export interface Judgment {
  policyHash: string
  verdict: string
  score: number | null
  formal: boolean
}

export function regressionReason(a: Judgment | undefined, b: Judgment | undefined): "verdict" | "score" | null {
  if (!a || !b || !a.policyHash || a.policyHash !== b.policyHash || a.verdict === "unverified" || b.verdict === "unverified") return null
  // A verified execution failure can lack full numeric coverage; retain this categorical regression.
  if (a.formal && a.verdict === "passed" && b.verdict === "failed") return "verdict"
  if (a.formal && b.formal && typeof a.score === "number" && typeof b.score === "number" &&
      Number.isFinite(a.score) && Number.isFinite(b.score) && b.score < a.score) return "score"
  return null
}

export function compareTrials(exp: Experiment, trials: Trial[], judgments: Map<string, Judgment>) {
  const baseline = exp.variants[0]
  if (!baseline) return []
  const key = (trial: Trial) => JSON.stringify([trial.taskVersionId, trial.taskVersion, trial.repeatIndex])
  const baseTrials = new Map(trials.filter(t => t.variantId === baseline.id && t.repeatIndex != null).map(t => [key(t), t]))
  return trials.filter(t => t.variantId !== baseline.id && t.repeatIndex != null).map(candidate => {
    const base = baseTrials.get(key(candidate))
    const a = base && judgments.get(base.id)
    const b = judgments.get(candidate.id)
    const comparable = a && b && a.score !== null && b.score !== null && a.policyHash === b.policyHash && a.formal && b.formal && a.verdict !== "unverified" && b.verdict !== "unverified"
    return {
      task: candidate.taskVersionId, version: candidate.taskVersion, repeat: candidate.repeatIndex,
      candidateLabel: candidate.variantLabel, baselineId: base?.id, candidateId: candidate.id,
      baselineVerdict: a?.verdict ?? "pending", candidateVerdict: b?.verdict ?? "pending",
      delta: comparable ? b.score! - a.score! : null,
      regression: regressionReason(a, b) !== null,
    }
  })
}
