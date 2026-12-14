import type { CriterionEvaluation, TaskVersion, Trial, TrialScoreSummary, ScoringProfile } from "@octoagent-eval/protocol"

function judgeEvidenceApproved(record: CriterionEvaluation): boolean {
  const judges=record.evidence.filter(evidence=>evidence.ref.startsWith("judge:"))
  if (!judges.length) return !["vlm-judge","screenshot-judge"].includes(record.evaluation.evaluatorId)
  return judges.every(evidence=>{
    const content=evidence.content as {judgeModel?:string;rubricHash?:string;calibration?:{status?:string;policyId?:string;auditSha256?:string;judgeId?:string;rubricHash?:string}} | undefined
    const approval=content?.calibration
    return evidence.ref!=="judge:stub-score" && approval?.status==="approved" && !!approval.policyId && /^[a-f0-9]{64}$/.test(approval.auditSha256??"") &&
      approval.judgeId===content?.judgeModel && evidence.ref==="judge:"+approval.judgeId &&
      /^[a-f0-9]{64}$/.test(content?.rubricHash??"") && approval.rubricHash===content?.rubricHash
  })
}

export function judgeTask(trial: Trial, task: TaskVersion, profile: ScoringProfile, summary: TrialScoreSummary, records: CriterionEvaluation[]) {
  const applicable = new Set(task.evaluators.map(rule => rule.metricId).filter(Boolean))
  const metrics = summary.byMetric.filter(metric => applicable.has(metric.metricId))
  let total = 0
  let covered = 0
  let weighted = 0
  for (const metric of metrics) {
    const weight = profile.weights[metric.metricId] ?? 0
    total += weight
    const rules = task.evaluators.filter(rule => rule.metricId === metric.metricId)
    const complete = rules.every(rule => records.some(record => record.key === rule.key &&
      record.evaluation.status !== "skipped" && record.observations.some(obs => obs.metricId === metric.metricId) &&
      judgeEvidenceApproved(record)))
    if (!complete || metric.coverageState !== "scored") continue
    covered += weight
    weighted += weight * metric.rating
  }
  const score = covered > 0 ? 20 * weighted / covered : null
  const coverage = total > 0 ? covered / total : 0
  const formal = coverage === 1 && trial.configCheck === "ok" && trial.status === "done"
  const required = records.filter(record => record.required)
  let verdict = "unverified"
  if (trial.configCheck === "ok" && ["done", "failed", "budget-exceeded"].includes(trial.status) && trial.agentError?.kind !== "infra_error") {
    if (trial.status !== "done" || required.some(record => record.evaluation.status === "failed" && judgeEvidenceApproved(record))) verdict = "failed"
    else if (formal && score !== null && required.every(record => record.evaluation.status === "passed")) {
      verdict = score >= summary.passScore ? "passed" : "failed"
    }
  }
  const reasons: Array<{code:string;message:string;action:string}> = []
  if (trial.configCheck !== "ok") reasons.push({code:"config",message:trial.configCheck === "config-mismatch" ? "实际配置与期望不一致" : "未取得可信的实际配置回读",action:"检查模型、Harness、Skill 配置及 /eval/task/:id/metrics 的 config 回读"})
  if (records.some(record=>!judgeEvidenceApproved(record))) reasons.push({code:"judge-calibration",message:"Judge校准策略尚未批准或与模型/Rubric不匹配",action:"完成独立校准与业务审核，引用批准策略后重新评价"})
  if (trial.status !== "done") reasons.push({code:trial.agentError?.kind === "infra_error" ? "infrastructure" : "execution",message:"执行状态：" + trial.status,action:trial.agentError?.kind === "infra_error" ? "检查连接、超时和运行日志后重试" : "查看执行轨迹和错误，修复后复验"})
  const missingRules = task.evaluators.filter(rule => !records.some(record => record.key === rule.key && record.evaluation.status !== "skipped" && record.observations.length > 0 && judgeEvidenceApproved(record)))
  if (coverage < 1) reasons.push({code:"evidence",message:"证据覆盖不完整" + (missingRules.length ? "：" + missingRules.map(r=>r.key).join("、") : ""),action:"补齐评价器依赖、产物或 Judge 证据后重新评价"})
  for (const record of required.filter(r=>r.evaluation.status === "failed")) reasons.push({code:"required",message:"关键验收项失败：" + record.key,action:"打开对应证据，修复产物并重新执行"})
  if (score !== null && score < summary.passScore) reasons.push({code:"threshold",message:`得分低于通过分 ${summary.passScore}`,action:"优先改进低分且权重较高的指标"})
  return { verdict, formal, coverage, score, applicableMetrics: [...applicable], explanation: {
    formula:"综合分 = 20 × Σ(已覆盖指标权重 × 0~5分评级) / Σ(已覆盖指标权重)",
    scope:"分数仅覆盖当前任务适用指标；跨实验对比需匹配任务版本与评分口径", reasons,
    metrics:metrics.map(metric=>({metricId:metric.metricId,weight:profile.weights[metric.metricId] ?? 0,rating:metric.rating,coverage:metric.coverageState})),
    coveredWeight:covered,totalWeight:total,passScore:summary.passScore,
  }}
}
