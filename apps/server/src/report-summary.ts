import type {JudgeUsageHistory} from './judge-usage'
import type {Experiment,Trial} from '@octoagent-eval/protocol'
import type {EvaluationReport} from './reports'
import {regressionReason} from './paired'
export interface ReportSample {judgeUsage?:JudgeUsageHistory;trial:Trial;report:EvaluationReport|null;evaluationRunId:string|null;attempts:Array<{attempt:number;status?:string;usage?:{tokens?:number;observedTokens?:number;durationMs?:number}|null}>}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)
const nonnegative=(n:unknown):n is number=>finite(n)&&n>=0
export function exportSummary(exp:Experiment,samples:ReportSample[]){
 const plannedTrials=exp.taskVersionIds.length*exp.repeatCount*exp.variants.length,pairs=[]
 for(const task of exp.taskVersionIds)for(let repeat=1;repeat<=exp.repeatCount;repeat++)for(const candidate of exp.variants.slice(1)){
  const version=exp.taskVersions?.[task],baseline=exp.variants[0]!,find=(variant:string)=>samples.filter(s=>s.trial.variantId===variant&&s.trial.taskVersionId===task&&s.trial.taskVersion===version&&s.trial.repeatIndex===repeat)
  const aa=find(baseline.id),bb=find(candidate.id),a=aa.length===1?aa[0]:undefined,b=bb.length===1?bb[0]:undefined,invalidReasons:string[]=[]
  if(version===undefined)invalidReasons.push('missing-frozen-task-version')
  if(!a)invalidReasons.push(aa.length>1?'ambiguous-baseline-trial':'missing-baseline-trial')
  if(!b)invalidReasons.push(bb.length>1?'ambiguous-candidate-trial':'missing-candidate-trial')
  if(a&&!a.report)invalidReasons.push('missing-baseline-evaluation')
  if(b&&!b.report)invalidReasons.push('missing-candidate-evaluation')
  if(a?.report&&b?.report){
   if(!['passed','failed'].includes(a.report.verdict)||!['passed','failed'].includes(b.report.verdict))invalidReasons.push('unverified-verdict')
   if(!a.report.policyHash||!b.report.policyHash)invalidReasons.push('missing-policy-hash')
   else if(a.report.policyHash!==b.report.policyHash)invalidReasons.push('different-policy-hash')
  }
  const valid=invalidReasons.length===0,numeric=valid&&a!.report!.formal&&b!.report!.formal&&finite(a!.report!.score)&&finite(b!.report!.score)
  pairs.push({task,version:version??null,repeat,candidateLabel:candidate.label,baselineId:a?.trial.id??null,candidateId:b?.trial.id??null,baselineEvaluationRunId:a?.evaluationRunId??null,candidateEvaluationRunId:b?.evaluationRunId??null,valid,numeric,invalidReasons,numericInvalidReasons:valid&&!numeric?['missing-formal-numeric-score']:[],delta:numeric?b!.report!.score!-a!.report!.score!:null,regression:valid&&regressionReason(a!.report!,b!.report!)!==null})
 }
 const reports=samples.flatMap(s=>s.report?[s.report]:[]),decided=reports.filter(r=>r.verdict==='passed'||r.verdict==='failed'),attempts=samples.flatMap(s=>s.attempts)
 const executionAttempts=samples.reduce((n,s)=>n+Math.max(s.trial.attempt??0,s.attempts.length+(s.trial.status==='running'?1:0)),0)
 const observed=attempts.flatMap(a=>{const n=a.usage?.tokens??a.usage?.observedTokens;return nonnegative(n)&&(n>0||a.status==='done')?[n]:[]})
 const completeTokens=attempts.length>0&&executionAttempts===attempts.length&&attempts.every(a=>a.status==='done'&&nonnegative(a.usage?.tokens))
 const totalTokens=completeTokens?attempts.reduce((n,a)=>n+a.usage!.tokens!,0):null
 const judgeKnown=samples.flatMap(s=>s.judgeUsage?.knownObservedTokens==null?[]:[s.judgeUsage.knownObservedTokens]),judgeUsageComplete=samples.length>0&&samples.every(s=>s.judgeUsage?.accountingComplete===true)
 const safeSum=(ns:number[])=>{const n=ns.reduce((a,b)=>a+b,0);return Number.isSafeInteger(n)?n:null}
 const agentKnown=observed.length?observed.reduce((a,b)=>a+b,0):null,judgeKnownObservedTokens=judgeKnown.length?safeSum(judgeKnown):null,judgeTotalTokens=judgeUsageComplete?safeSum(samples.map(s=>s.judgeUsage!.totalTokens!)):null
 const combinedTotalTokens=totalTokens!==null&&judgeTotalTokens!==null?safeSum([totalTokens,judgeTotalTokens]):null
 const coverages=reports.map(r=>r.coverage).filter(nonnegative),invalidPairReasons:Record<string,number>={}
 for(const pair of pairs)for(const reason of pair.invalidReasons)invalidPairReasons[reason]=(invalidPairReasons[reason]??0)+1
 return {summary:{plannedTrials,createdTrials:samples.length,completedTrials:samples.filter(s=>s.trial.status==='done').length,executionFailedTrials:samples.filter(s=>s.trial.status==='failed').length,abortedTrials:samples.filter(s=>s.trial.status==='aborted').length,budgetExceededTrials:samples.filter(s=>s.trial.status==='budget-exceeded').length,notCreatedTrials:Math.max(0,plannedTrials-samples.length),terminalTrials:samples.filter(s=>['done','failed','aborted','budget-exceeded'].includes(s.trial.status)).length,executionAttempts,recordedAttempts:attempts.length,activeExecutionTrials:samples.filter(s=>s.trial.status==='running').length,evaluatedTrials:reports.length,pendingEvaluations:samples.length-reports.length,decidedTrials:decided.length,formalScoredTrials:reports.filter(r=>r.formal&&finite(r.score)).length,passedTrials:decided.filter(r=>r.verdict==='passed').length,failedTrials:decided.filter(r=>r.verdict==='failed').length,unverifiedTrials:reports.filter(r=>r.verdict==='unverified').length,decisionCoverage:plannedTrials?decided.length/plannedTrials:0,evidenceCoverage:coverages.length?coverages.reduce((a,b)=>a+b,0)/coverages.length:null,plannedPairs:pairs.length,validPairs:pairs.filter(p=>p.valid).length,numericPairs:pairs.filter(p=>p.numeric).length,incomparablePairs:pairs.filter(p=>!p.valid).length,invalidPairReasons,knownObservedTokens:agentKnown,totalTokens,usageScope:"persisted-execution-attempts-and-evaluation-history",excludedUsage:["preflight-probes","calibration","unrecorded-provider-retries"],agentKnownObservedTokens:agentKnown,agentTotalTokens:totalTokens,judgeKnownObservedTokens,judgeTotalTokens,combinedKnownObservedTokens:agentKnown===null&&judgeKnownObservedTokens===null?null:safeSum([agentKnown??0,judgeKnownObservedTokens??0]),combinedTotalTokens,judgeHttpAttemptsObserved:samples.reduce((n,s)=>n+(s.judgeUsage?.httpAttemptsObserved??0),0),judgeUninstrumentedRules:samples.reduce((n,s)=>n+(s.judgeUsage?.uninstrumentedRules??0),0),judgeAccountingComplete:judgeUsageComplete,monetaryCost:null,estimatedCost:totalTokens!==null&&nonnegative(exp.budget.tokenCostPerMillion)?totalTokens/1e6*exp.budget.tokenCostPerMillion:null},pairs}
}
