import type { Experiment } from "@octoagent-eval/protocol"
import type { EvalDB } from "./db"
import type { ExperimentBudget } from "@octoagent-eval/protocol"

/** 整场限制包含重试；价格为用户指定的每百万 Token 估算单价。 */
export function remainingBudget(budget: ExperimentBudget, attempts: Array<{startedAt?:number;usage?:{tokens?:number}}>, startedAt: number | null, now = Date.now()) {
  const known = attempts.filter(a => typeof a.usage?.tokens === "number" && Number.isFinite(a.usage.tokens) && a.usage.tokens >= 0)
  const usedTokens = known.reduce((sum,a)=>sum+a.usage!.tokens!,0)
  const unknownAttempts = attempts.filter(a=>a.startedAt != null && !known.includes(a)).length
  const costTokenLimit = budget.maxCost !== undefined && budget.tokenCostPerMillion ? budget.maxCost / budget.tokenCostPerMillion * 1_000_000 : Infinity
  const totalLimit = Math.min(budget.totalTokens ?? Infinity,costTokenLimit)
  const totalRemaining = Number.isFinite(totalLimit) ? Math.max(0,Math.floor(totalLimit-usedTokens)) : undefined
  const remainingSeconds = budget.totalDurationSeconds !== undefined && startedAt !== null ? Math.max(0,budget.totalDurationSeconds-(now-startedAt)/1000) : undefined
  const exhausted = totalRemaining === 0 ? "整场 Token／估算金额预算已耗尽" :
    totalRemaining !== undefined && unknownAttempts ? "部分尝试未采集用量，无法保证整场预算，停止继续执行" :
    remainingSeconds === 0 ? "整场运行时长预算已耗尽" : undefined
  return {usedTokens,unknownAttempts,totalRemaining,remainingSeconds,exhausted,
    estimatedCost:budget.tokenCostPerMillion ? usedTokens/1_000_000*budget.tokenCostPerMillion : null}
}


export function experimentBudgetState(db:EvalDB,exp:Experiment) {
  const rows=db.db.query("SELECT a.snapshot_json FROM trial_attempts a JOIN trials t ON t.id=a.trial_id WHERE t.experiment_id=?").all(exp.id) as {snapshot_json:string}[]
  const snapshots=rows.map(a=>JSON.parse(a.snapshot_json))
  const starts=[...db.listTrials({experimentId:exp.id,limit:-1}).map(t=>t.startedAt),...snapshots.map(a=>a.startedAt)].filter((n):n is number=>typeof n==='number')
  return remainingBudget(exp.budget,snapshots,starts.length?Math.min(...starts):null)
}
