import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {readAcceptanceAgent} from './real-acceptance'
const {values}=parseArgs({options:{'task-id':{type:'string'},'baseline-model':{type:'string'},'baseline-provider':{type:'string'},'base-url':{type:'string'},'candidate-model':{type:'string'},'candidate-provider':{type:'string'},'agent-id':{type:'string'}}})
assert(values['candidate-model'],'Specify an actually available candidate model')
const taskId=values['task-id']??'UI-DIALOG-001';assert(['UI-DIALOG-001','INSIGHT-STOCK-001','INSIGHT-L3-001'].includes(taskId))
const taskVersion=taskId==='INSIGHT-L3-001'?2:taskId==='INSIGHT-STOCK-001'?1:3,timeoutSeconds=taskId==='INSIGHT-L3-001'?180:taskId==='INSIGHT-STOCK-001'?600:300
const config=loadConfig(),configuredAgent=readAcceptanceAgent(config.dataDir,values['agent-id']),agent={...configuredAgent,...(values['baseline-model']?{id:randomUUID(),modelId:values['baseline-model'],modelProviderId:values['baseline-provider']??configuredAgent.modelProviderId}:{}),capabilities:{...configuredAgent.capabilities,module:taskId!=='UI-DIALOG-001'?'insight' as const:configuredAgent.capabilities.module},configSnapshot:{} as Record<string,unknown>},baseURL=values['base-url']??config.octoagent.baseURL
assert(baseURL)
agent.configSnapshot=structuredClone(agent) as unknown as Record<string,unknown>
const root=join(config.repoRoot,'data/regression-acceptance');mkdirSync(root,{recursive:true})
const dataDir=mkdtempSync(join(root,'run-')),runtime=createRuntime({...config,dataDir,autoSeedDemoAgent:false,autoSeedTasks:true,octoagent:{...config.octoagent,baseURL}})
runtime.db.insertAgentConfig(agent)
const candidate={...agent,id:randomUUID(),name:agent.name+' · 候选模型试点',modelId:values['candidate-model'],modelProviderId:values['candidate-provider']??agent.modelProviderId,configSnapshot:{}}
candidate.configSnapshot=structuredClone(candidate) as unknown as Record<string,unknown>;runtime.db.insertAgentConfig(candidate)
const server=runtime.app.listen(0,'127.0.0.1'),summary:Record<string,unknown>={source:'real-octoagent-regression-pilot',status:'running',dataDir,startedAt:new Date().toISOString(),scope:'One task, two actual model configurations, at most one linked rollback retest',taskId,workspaceRoot:runtime.store.workspaceRoot,budget:{unlimitedTokens:true,maxDurationSeconds:timeoutSeconds},models:{baseline:{provider:agent.modelProviderId,model:agent.modelId},candidate:{provider:candidate.modelProviderId,model:candidate.modelId}},tasksSubmitted:0}
const abort=()=>{for(const trial of runtime.db.listTrials({limit:-1}))runtime.executionWorker.abort(trial.id)}
process.once('SIGINT',abort);process.once('SIGTERM',abort)
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const address=server.address();assert(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}`
 async function api(path:string,method='GET',body?:unknown){const response=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const json=await response.json() as any;assert(response.ok,`${path} HTTP ${response.status}`);return json}
 async function drain(){for(let i=0;i<20;i++){const job=await runtime.queue.claim();if(!job){if((await runtime.queue.stats()).pending){await Bun.sleep(300);continue}return}const id=String(job.payload.trialId);console.log(`Real regression ${job.type}: ${id}`);await runtime.queue.runClaimed(job,()=>job.type==='execute'?runtime.executionWorker.runTrial(id):runtime.evaluationWorker.runTrial(id))}throw new Error('Unexpected excessive jobs')}
 const created=await api('/experiments','POST',{name:'真实退化试点 · '+taskId,mode:'debug',type:'ab',taskVersionIds:[taskId],taskVersions:{[taskId]:taskVersion},repeatCount:1,budget:{unlimitedTokens:true,maxDurationSeconds:timeoutSeconds},variants:[{label:'existing-model',agentConfigId:agent.id},{label:'candidate-model',agentConfigId:candidate.id}]})
 const id=created.experiment.id;summary.experimentId=id
 await api(`/experiments/${id}/start`,'POST',{});await drain()
 const comparison=await api(`/analysis/experiments/${id}/compare`);summary.comparison=comparison
 writeFileSync(join(dataDir,'comparison.json'),JSON.stringify(comparison,null,2))
 const experiment=runtime.db.getExperiment(id)!
 const baseline=await api('/baselines','POST',{experimentId:id,variantId:experiment.variants[0]!.id});summary.baselineId=baseline.id
 const frozen=await api(`/baselines/${baseline.id}`),frozenJSON=JSON.stringify(frozen);writeFileSync(join(dataDir,'frozen-baseline.json'),JSON.stringify(frozen,null,2))
 const pair=comparison.pairs[0];assert(pair)
 const beforeRuns=runtime.db.db.query('SELECT id,report_json FROM evaluation_runs ORDER BY rowid').all()
 if(pair.regression || typeof pair.delta==='number'&&pair.delta<0){
  const reg=await api('/regressions','POST',{baselineId:pair.baselineId,candidateId:pair.candidateId,reason:'实际相同任务版本/评分策略下候选模型退化，见保存的原产物和评价',issueRef:taskId==='INSIGHT-STOCK-001'?'STOCK-UTC-WINDOW-001':'REL-01.7-real-model-regression'});summary.regressionId=reg.id
  let row=(await api('/regressions')).items.find((r:any)=>r.id===reg.id)
  await api(`/regressions/${reg.id}`,'PATCH',{expectedUpdatedAt:row.updated_at,status:'in_progress',actor:'Codex AI（用户委托）',reason:'在隔离试点中回滚到实际通过的基线模型配置，保留候选失败证据'})
  row=(await api('/regressions')).items.find((r:any)=>r.id===reg.id)
  const retest=await api(`/regressions/${reg.id}/retest`,'POST',{expectedUpdatedAt:row.updated_at,agentConfigId:agent.id});summary.retestExperimentId=retest.experiment.id
  await api(`/experiments/${retest.experiment.id}/start`,'POST',{});await drain()
  row=(await api('/regressions')).items.find((r:any)=>r.id===reg.id)
  const trials=runtime.db.listTrials({experimentId:retest.experiment.id,limit:-1})
  const passed=trials.length===1&&trials.every(t=>{const r=runtime.db.db.query('SELECT report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1').get(t.id) as {report_json:string};return JSON.parse(r.report_json).verdict==='passed'})
  if(passed){await api(`/regressions/${reg.id}`,'PATCH',{expectedUpdatedAt:row.updated_at,status:'closed',actor:'Codex AI（用户委托）',reason:'关联真实复验在原任务版本通过，配置回滚生效；原失败与基线保留',experimentId:retest.experiment.id});summary.status='regression-closed-after-real-retest'}else summary.status='regression-retest-not-passed'
  summary.regressionHistory=(await api(`/regressions/${reg.id}/history`)).items
 }else summary.status=pair.baselineVerdict==='unverified'||pair.candidateVerdict==='unverified'?'not-comparable':'no-regression-observed'
 assert.equal(JSON.stringify(await api(`/baselines/${baseline.id}`)),frozenJSON,'Frozen baseline changed')
 for(const row of beforeRuns as Array<{id:string;report_json:string}>){const after=runtime.db.db.query('SELECT report_json FROM evaluation_runs WHERE id=?').get(row.id) as {report_json:string};assert.equal(after.report_json,row.report_json,'Historical evaluation changed')}
 summary.historyPreserved=true
 const report=await api(`/experiments/${id}/report?format=json`);writeFileSync(join(dataDir,'report.json'),JSON.stringify(report,null,2))
 const html=await fetch(base+`/api/experiments/${id}/report?format=html`);assert(html.ok);writeFileSync(join(dataDir,'report.html'),await html.text())
}catch(error){summary.status='failed';summary.errorType=error instanceof Error?error.name:'Error';process.exitCode=1}
finally{
 abort();process.removeListener('SIGINT',abort);process.removeListener('SIGTERM',abort)
 summary.trials=runtime.db.listTrials({limit:-1}).map(t=>{const r=runtime.db.db.query('SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1').get(t.id) as {id:string;report_json:string}|null;const report=r?JSON.parse(r.report_json):null;return {trialId:t.id,taskId:t.taskVersionId,version:t.taskVersion,workspaceDir:t.workspaceDir,status:t.status,configCheck:t.configCheck,actualConfig:t.actualConfig,verdict:report?.verdict,formal:report?.formal,score:report?.score,coverage:report?.coverage,evaluationRunId:r?.id,attempts:runtime.db.db.query('SELECT snapshot_json FROM trial_attempts WHERE trial_id=?').all(t.id).map((row:any)=>{const a=JSON.parse(row.snapshot_json);return {attempt:a.attempt,status:a.result?.status,usage:a.usage??null}}),artifacts:runtime.db.getArtifacts(t.id).map(a=>({path:a.path,sha256:a.sha256,size:a.size}))}})
 summary.tasksSubmitted=runtime.db.listTrials({limit:-1}).reduce((n,t)=>n+runtime.db.getTraceEvents(t.id).filter(e=>e.type==='user.message'&&e.data?.submitted===true).length,0)
 await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close();summary.finishedAt=new Date().toISOString();writeFileSync(join(dataDir,'summary.json'),JSON.stringify(summary,null,2));console.log(`Real regression: ${summary.status}\nEvidence: ${join(dataDir,'summary.json')}`)
}
