import {test,expect} from 'bun:test'
import {createTestEnv} from '../helpers'
test('未启动实验导出仍列计划分母、缺失配对与未知用量',async()=>{
 const env=createTestEnv();try{
  const agent=env.runtime.db.listAgentConfigs().find(a=>a.name==='Demo Agent·正常')!
  const created=await env.request.post('/api/experiments').send({name:'TEST summary',type:'ab',budget:{tokens:10000},taskVersionIds:['DESIGN-L2-002'],repeatCount:2,variants:[{label:'A',agentConfigId:agent.id},{label:'B',agentConfigId:agent.id}]})
  const id=created.body.experiment.id,json=await env.request.get('/api/experiments/'+id+'/report?format=json')
  expect(json.body.summary).toMatchObject({plannedTrials:4,createdTrials:0,completedTrials:0,notCreatedTrials:4,evaluatedTrials:0,decidedTrials:0,formalScoredTrials:0,plannedPairs:2,validPairs:0,numericPairs:0,totalTokens:null,knownObservedTokens:null,monetaryCost:null})
  expect(json.body.pairs).toHaveLength(2);expect(json.body.pairs[0].invalidReasons).toContain('missing-baseline-trial')
  const html=await env.request.get('/api/experiments/'+id+'/report?format=html');expect(html.text).toContain('计划试次');expect(html.text).toContain('有效配对');expect(html.text).toContain('missing-baseline-trial')
 }finally{env.cleanup()}
})

import {exportSummary,type ReportSample} from '../../apps/server/src/report-summary'
import type {Experiment} from '@octoagent-eval/protocol'
const exp:Experiment={id:'e',name:'TEST ONLY',type:'ab',scoringProfileId:'default-v1',passScore:70,evidenceCoverageRequired:true,status:'created',createdAt:0,taskVersionIds:['t'],taskVersions:{t:1},repeatCount:1,variants:[{id:'a',label:'A',agentConfigId:'agent-a',agentConfigSnapshot:{},variables:{}},{id:'b',label:'B',agentConfigId:'agent-b',agentConfigSnapshot:{},variables:{}}],budget:{}}
function row(variantId:string,report:unknown,status='done',usage:unknown={tokens:12}):ReportSample{return {trial:{id:variantId,variantId,taskVersionId:'t',taskVersion:1,repeatIndex:1,status,attempt:1},evaluationRunId:'eval-'+variantId,report,attempts:[{attempt:1,status,usage}]} as ReportSample}
const passed={policyHash:'p',verdict:'passed',formal:true,score:100,coverage:1}
test('可信执行失败可作判定配对，不能冒充正式数值配对',()=>{
 const result=exportSummary(exp,[row('a',passed),row('b',{...passed,verdict:'failed',formal:false,score:null,coverage:0},'failed',{observedTokens:9})])
 expect(result.summary).toMatchObject({decidedTrials:2,formalScoredTrials:1,validPairs:1,numericPairs:0,totalTokens:null,knownObservedTokens:21})
 expect(result.pairs[0]).toMatchObject({regression:true,delta:null,numericInvalidReasons:['missing-formal-numeric-score']})
})
test('未核实/不同策略/缺评价都列出原因，不以参考满分配对',()=>{
 for(const [report,reason] of [[{...passed,verdict:'unverified'},'unverified-verdict'],[{...passed,policyHash:'other'},'different-policy-hash'],[{...passed,policyHash:''},'missing-policy-hash'],[null,'missing-candidate-evaluation']] as const){
  const result=exportSummary(exp,[row('a',passed),row('b',report)])
  expect(result.summary.validPairs).toBe(0);expect(result.pairs[0]!.invalidReasons).toContain(reason);expect(result.pairs[0]!.delta).toBeNull()
 }
})
test('中断部分量与旧未完成占位0均不冒充完整总量，正式成对分可精确导出',()=>{
 const partial=exportSummary(exp,[row('a',passed),row('b',{...passed,verdict:'unverified'},'aborted',{observedTokens:42})]);expect(partial.summary).toMatchObject({completedTrials:1,abortedTrials:1,terminalTrials:2});expect(partial.summary.totalTokens).toBeNull();expect(partial.summary.knownObservedTokens).toBe(54)
 const zero=exportSummary({...exp,variants:[exp.variants[0]!] },[row('a',null,'failed',{tokens:0})]);expect(zero.summary.knownObservedTokens).toBeNull();expect(zero.summary.totalTokens).toBeNull()
 const good=exportSummary(exp,[row('a',passed),row('b',passed)]);expect(good.summary).toMatchObject({plannedTrials:2,createdTrials:2,decidedTrials:2,formalScoredTrials:2,validPairs:1,numericPairs:1,totalTokens:24,monetaryCost:null});expect(good.pairs[0]!.delta).toBe(0)
})

test('运行中的尚未落终态快照尝试仍计入实际执行数',()=>{
 const active=row('a',null,'running',undefined);active.trial.attempt=0;active.attempts=[]
 const result=exportSummary({...exp,variants:[exp.variants[0]!]},[active])
 expect(result.summary).toMatchObject({executionAttempts:1,recordedAttempts:0,activeExecutionTrials:1,completedTrials:0,totalTokens:null})
})

import {judgeUsageHistory} from '../../apps/server/src/judge-usage'
test('报告区分Agent与Judge全历史用量，不把旧未知回填或仅取最新',()=>{
 const sample=row('a',passed);sample.judgeUsage=judgeUsageHistory([{id:'old',report:{records:[{key:'judge',evaluation:{evaluatorId:'vlm-judge'},evidence:[]}]}},{id:'new',report:{records:[{key:'judge',evaluation:{evaluatorId:'vlm-judge'},evidence:[{type:'log',ref:'judge-call:1',content:{source:'client-http-observation',totalTokens:3}}]}]}}],['judge'])
 const partial=exportSummary({...exp,variants:[exp.variants[0]!] },[sample]).summary
 expect(partial).toMatchObject({totalTokens:12,agentTotalTokens:12,judgeKnownObservedTokens:3,judgeTotalTokens:null,combinedKnownObservedTokens:15,combinedTotalTokens:null,judgeHttpAttemptsObserved:1,judgeUninstrumentedRules:1})
 sample.judgeUsage=judgeUsageHistory([{id:'new',report:{records:[{key:'judge',evaluation:{evaluatorId:'vlm-judge'},evidence:[{type:'log',ref:'judge-call:1',content:{source:'client-http-observation',totalTokens:3}}]}]}}],['judge'])
 expect(exportSummary({...exp,variants:[exp.variants[0]!] },[sample]).summary).toMatchObject({agentTotalTokens:12,judgeTotalTokens:3,combinedTotalTokens:15,monetaryCost:null})
})
