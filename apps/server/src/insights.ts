import {judgeUsageHistory} from './judge-usage'
import {exportSummary} from './report-summary'
import {MODULES,DIFFICULTIES} from "@octoagent-eval/protocol"
import { Router } from "express"
import { createHash } from "node:crypto"
import type { ApiContext } from "./routes"
function redact(value: unknown): unknown {
  if(Array.isArray(value)) return value.map(redact)
  if(value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,v])=>[key,/(api[_-]?key|authorization|secret|password|credential|cookie|access[_-]?token|refresh[_-]?token|sessionExport)/i.test(key) || (/token/i.test(key) && typeof v === 'string') ? '[已脱敏]' : redact(v)]))
  return value
}

function escape(value: unknown) {
  return String(value ?? "—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!))
}

export function createInsightsRouter(ctx: ApiContext) {
  const router=Router(), {db}=ctx
  router.get("/insights",(req,res)=>{
    const experiments=db.listExperiments().filter(e=>req.query.includeDebug === "true" || e.mode === "formal")
    const points: Array<Record<string,unknown>>=[]
    const failures: Array<Record<string,unknown>>=[]
    for(const exp of experiments) {
      const trials=db.listTrials({experimentId:exp.id,limit:-1})
      const reports=trials.map(trial=>{
        const row=db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1").get(trial.id) as {id:string;report_json:string}|null
        return {trial,id:row?.id,report:row ? JSON.parse(row.report_json) : null}
      })
      for(const variant of exp.variants) {
        const group=reports.filter(r=>r.trial.variantId===variant.id)
        const scored=group.filter(r=>r.report?.formal && typeof r.report.score === "number")
        const byTask=new Map<string,number[]>()
        for(const row of scored) {const key=row.trial.taskVersionId;byTask.set(key,[...(byTask.get(key) ?? []),row.report.score])}
        const taskMeans=[...byTask.values()].map(values=>values.reduce((a,b)=>a+b,0)/values.length)
        const policyHashes=[...new Set(group.map(r=>r.report?.policyHash).filter(Boolean))].sort()
        const scope=JSON.stringify({tasks:Object.entries(exp.taskVersions ?? {}).sort(),profile:db.experimentProfile(exp),passScore:exp.passScore,policies:policyHashes})
        const scopeHash=createHash("sha256").update(scope).digest("hex").slice(0,16)
        points.push({experimentId:exp.id,name:exp.name,variant:variant.label,agent:variant.agentConfigSnapshot.name,
          model:variant.agentConfigSnapshot.modelId,agentVersion:variant.agentConfigSnapshot.version,createdAt:exp.createdAt,mode:exp.mode,
          scopeHash,taskVersions:exp.taskVersions,policyHashes,planned:group.length,scored:scored.length,
          scoredTasks:taskMeans.length, score:taskMeans.length ? taskMeans.reduce((a,b)=>a+b,0)/taskMeans.length : null,
          passed:group.filter(r=>r.report?.verdict === "passed").length,
          judged:group.filter(r=>r.report && r.report.verdict !== "unverified").length})
      }
      for(const row of reports.filter(r=>r.report && r.report.verdict !== "passed")) {
        const report=row.report
        const reasons=report.review ? [{code:"review",message:report.review.reason,action:"检查人工复核依据及关联证据"}] : report.explanation?.reasons?.length ? report.explanation.reasons : [{code:"unknown",message:report.error ?? "历史评价缺少原因，请检查证据",action:"重新评价或人工复核"}]
        for(const reason of reasons) failures.push({runId:row.id,trialId:row.trial.id,experiment:exp.name,task:row.trial.taskVersionId,
          verdict:report.verdict,stage:reason.code === "infrastructure" || reason.code === "execution" ? "执行" : reason.code === "config" ? "配置回读" : "评价",
          attribution:reason.code === "infrastructure" ? "基础设施" : reason.code === "config" ? "配置未确认" : reason.code === "evidence" ? "证据不足" : "待复核",...reason})
      }
    }
    const metadata=db.db.query("SELECT task_id,version,family,status FROM task_metadata").all() as {task_id:string;version:number;family:string;status:string}[]
    const coverage=new Map<string,{module:string;difficulty:string;tasks:number;published:number;unlabeled:number;families:Set<string>}>()
    for(const module of MODULES) for(const difficulty of DIFFICULTIES) coverage.set(module+":"+difficulty,{module,difficulty,tasks:0,published:0,unlabeled:0,families:new Set<string>()})
    for(const task of db.listTaskVersions().filter(t=>t.taskSetId !== "diagnostics")) {
      const key=task.module+":"+task.difficulty
      const group=coverage.get(key) ?? {module:task.module,difficulty:task.difficulty,tasks:0,published:0,unlabeled:0,families:new Set<string>()}
      const meta=metadata.find(m=>m.task_id===task.id && m.version===task.version)
      group.tasks++
      if(metadata.some(m=>m.task_id===task.id && m.status === "published")) group.published++
      if(meta?.family) group.families.add(meta.family)
      else group.unlabeled++
      coverage.set(key,group)
    }
    res.json({points:points.sort((a,b)=>Number(a.createdAt)-Number(b.createdAt)),failures,
      coverage:[...coverage.values()].map(row=>({...row,families:row.families.size})),
      note:"同一口径分组才可比较；低样本、不同任务家族及不同模型版本需结合证据解释。错误归属为初步分类，不替代人工复核。"})
  })
  router.get("/experiments/:id/report",(req,res)=>{
    const exp=db.getExperiment(String(req.params.id))
    if(!exp) {res.status(404).json({error:{message:"实验不存在"}});return}
    const trials=db.listTrials({experimentId:exp.id,limit:-1}).map(trial=>{
      const history=db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid").all(trial.id) as Array<{id:string;report_json:string}>,evaluation=history.at(-1)
      const judgeKeys=db.getTaskVersion(trial.taskVersionId,trial.taskVersion)?.evaluators.filter(r=>['vlm-judge','screenshot-judge'].includes(r.evaluatorId)).map(r=>r.key)??null
      const inFlight=judgeKeys===null||judgeKeys.length>0&&(!evaluation||!!db.db.query("SELECT id FROM jobs WHERE type='evaluate' AND status IN ('pending','running') AND json_extract(payload_json,'$.trialId')=? LIMIT 1").get(trial.id))
      const judgeUsage=judgeUsageHistory(history.map(r=>({id:r.id,report:JSON.parse(r.report_json)})),judgeKeys,inFlight)
      const attempts=(db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=? ORDER BY attempt_no").all(trial.id) as Array<{snapshot_json:string}>).map(row=>{const a=JSON.parse(row.snapshot_json);return {attempt:a.attempt,status:a.result?.status,usage:a.usage??null}})
      return {trial,attempts,judgeUsage,evaluationRunId:evaluation?.id??null,report:evaluation?JSON.parse(evaluation.report_json):null}
    })
    const analysis=exportSummary(exp,trials)
    const payload=redact({exportedAt:Date.now(),experiment:exp,profile:db.experimentProfile(exp),...analysis,trials})
    if(req.query.format !== "html") {res.type("application/json").attachment(`experiment-${exp.id}.json`).send(JSON.stringify(payload,null,2));return}
    const rows=trials.map(({trial,report})=>`<tr><td>${escape(trial.taskVersionId)} v${trial.taskVersion}</td><td>${escape(trial.variantLabel)}</td><td>${escape(trial.status)}</td><td>${escape(report?.verdict ?? "pending")}</td><td>${escape(report?.score == null ? null : report.formal ? report.score : "参考 "+report.score)}</td><td>${report ? (report.coverage*100).toFixed(1)+"%" : "—"}</td></tr>`).join("")
    const counts=analysis.summary
    const overview=`<h2>实际计数</h2><p>计划试次 ${counts.plannedTrials}；已创建 ${counts.createdTrials}；执行完成 ${counts.completedTrials}；执行失败 ${counts.executionFailedTrials}；中止 ${counts.abortedTrials}；超额 ${counts.budgetExceededTrials}；终态 ${counts.terminalTrials}；执行尝试 ${counts.executionAttempts}；已评价 ${counts.evaluatedTrials}；可信判定 ${counts.decidedTrials}；正式数值分 ${counts.formalScoredTrials}；判定覆盖 ${(counts.decisionCoverage*100).toFixed(1)}%。</p><p>计划配对 ${counts.plannedPairs}；有效配对 ${counts.validPairs}；数值可比 ${counts.numericPairs}；无效 ${counts.incomparablePairs}。Agent执行Token ${escape(counts.agentTotalTokens??'未知')}（已观测 ${escape(counts.agentKnownObservedTokens??'未知')}）；Judge全历史Token ${escape(counts.judgeTotalTokens??'未知')}（已观测 ${escape(counts.judgeKnownObservedTokens??'未知')}，客户端HTTP尝试 ${counts.judgeHttpAttemptsObserved}，缺归档规则 ${counts.judgeUninstrumentedRules}）；归档执行+评价Token合计 ${escape(counts.combinedTotalTokens??'未知')}。实际费用未知；不含预检探针、校准与未记录的提供方内部重试。</p><ul>${analysis.pairs.filter(p=>!p.valid||!p.numeric).map(p=>`<li>${escape(p.task)} / ${escape(p.candidateLabel)} / 第${p.repeat}次：${escape([...p.invalidReasons,...p.numericInvalidReasons].join('、'))}</li>`).join('')}</ul>`
    const reasons=trials.flatMap(({trial,report})=>(report?.explanation?.reasons ?? []).map((r:{message:string;action:string})=>`<li>${escape(trial.taskVersionId)}：${escape(r.message)}。${escape(r.action)}</li>`)).join("")
    res.type("text/html").attachment(`experiment-${exp.id}.html`).send(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escape(exp.name)}</title><style>body{font:15px/1.7 system-ui;color:#243247;margin:40px auto;max-width:1100px;padding:20px}h1{color:#2563ad}table{width:100%;border-collapse:collapse}td,th{padding:10px;border:1px solid #dce3eb;text-align:left}th{background:#eef5fc}pre{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#65758b}</style><h1>${escape(exp.name)}</h1><p>${exp.mode === "formal" ? "正式实验" : "调试实验"} · ${escape(exp.status)}</p><p>冻结任务：${escape(JSON.stringify(exp.taskVersions))}</p>${overview}<table><tr><th>任务版本</th><th>变体</th><th>执行状态</th><th>判定</th><th>正式/参考得分</th><th>证据覆盖</th></tr>${rows}</table><h2>判定依据与改进建议</h2><ul>${reasons}</ul><small>分数仅覆盖任务适用指标；不同任务与评分口径不能直接比较。完整配置、证据及评分规则请下载 JSON 报告。报告为导出时的最新评价快照。</small></html>`)
  })
  return router
}
