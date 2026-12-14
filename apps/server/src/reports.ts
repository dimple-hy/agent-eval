import type { EvalDB } from "./db"
import type { TrialScoreSummary } from "@octoagent-eval/protocol"

export interface EvaluationReport {
  score: number | null
  coverage: number
  formal: boolean
  verdict: "passed" | "failed" | "unverified"
  policyHash: string
  summary: TrialScoreSummary
}

export function latestReport(db: EvalDB, trialId: string): EvaluationReport | null {
  const row = db.db.query("SELECT report_json FROM evaluation_runs WHERE trial_id = ? ORDER BY rowid DESC LIMIT 1").get(trialId) as {report_json: string} | null
  return row ? JSON.parse(row.report_json) : null
}

export function sampleSummary(reports: Array<EvaluationReport | null>, planned: number) {
  const measured = reports.filter((report): report is EvaluationReport => !!report)
  const judged = measured.filter(report => report.verdict !== "unverified")
  const passed = judged.filter(report => report.verdict === "passed").length
  const scores = measured.filter(report => report.formal && report.score !== null).map(report => report.score!)
  return {planned, judged: judged.length, passed,
    passRate: judged.length ? passed / judged.length : null,
    decisionCoverage: planned ? judged.length / planned : 0,
    scoreAvg: scores.length ? scores.reduce((a,b) => a + b, 0) / scores.length : null,
    coverageRate: measured.length ? measured.reduce((sum, report) => sum + report.coverage, 0) / measured.length : 0}
}

export function pairedStatistics(pairs: Array<{task: string; version: number; candidateLabel?: string; delta: number | null}>) {
  const groups = new Map<string, Map<string, number[]>>()
  for (const pair of pairs) {
    if (pair.delta === null) continue
    const label = pair.candidateLabel ?? "候选"
    const tasks = groups.get(label) ?? new Map<string, number[]>()
    const key = JSON.stringify([pair.task, pair.version])
    tasks.set(key, [...(tasks.get(key) ?? []), pair.delta])
    groups.set(label, tasks)
  }
  return [...groups].map(([candidateLabel, tasks]) => {
    const means = [...tasks.values()].map(values => values.reduce((a,b) => a+b,0)/values.length)
    const mean = means.reduce((a,b) => a+b,0)/means.length
    let seed = 123456789
    const samples: number[] = []
    for (let i=0;i<2000;i++) {
      let sum=0
      for (let j=0;j<means.length;j++) {
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0
        sum += means[Math.floor(seed/4294967296*means.length)]!
      }
      samples.push(sum/means.length)
    }
    samples.sort((a,b) => a-b)
    return {candidateLabel, tasks: means.length, mean, interval95: means.length >= 2 ? [samples[50],samples[1949]] : null,
      lowSample: means.length < 20, unit: "task-version", method: "seeded-percentile-bootstrap-2000"}
  })
}
