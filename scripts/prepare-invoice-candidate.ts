import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {taskFixtureDefinitionHash,taskFixtureCurrent} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{'task-id':{type:'string'}}}),selectedTaskId=values['task-id']??'INSIGHT-RECONCILE-001'
const scenarios:Record<string,{checkpoint:string;definition:string;asset:string;review:string;real:string;objective:string}>={
 'INSIGHT-RECONCILE-001':{checkpoint:'CP-030',definition:'insight-invoice-reconciliation.yaml',asset:'invoice-reconciliation-v1.json',review:'data/goal-acceptance/CP-029/ai-business-review.json',real:'data/invoice-acceptance/run-xDkWbI',objective:'data/goal-acceptance/CP-028/objective/run-nwkv7W/summary.json'},
 'INSIGHT-TIME-UNION-001':{checkpoint:'CP-046',definition:'insight-timesheet-union.yaml',asset:'timesheet-union-v1.json',review:'data/goal-acceptance/CP-045/ai-business-review.json',real:'data/timesheet-acceptance/run-kYEzkf',objective:'data/goal-acceptance/CP-044/objective/run-4wz5jr/summary.json'},
}
scenarios['MAKE-DEPENDENCY-001']={checkpoint:'CP-050',definition:'make-dependency-schedule.yaml',asset:'dependency-schedule-v1.json',review:'data/goal-acceptance/CP-049/ai-business-review.json',real:'data/schedule-acceptance/run-FIUCPD',objective:'data/goal-acceptance/CP-048/objective/run-0lp4d6/summary.json'}
const scenario=scenarios[selectedTaskId];assert(scenario)
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance',scenario.checkpoint);mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex')
const yaml=readFileSync(join(root,'benchmarks/dev',scenario.definition),'utf8'),loaded=loadTaskFile(join(root,'benchmarks/dev',scenario.definition),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded);assert.equal(loaded.task.id,selectedTaskId)
const reviewPath=scenario.review,reviewBytes=readFileSync(join(root,reviewPath)),review=JSON.parse(reviewBytes.toString()),realPath=scenario.real+'/summary.json',realBytes=readFileSync(join(root,realPath)),real=JSON.parse(realBytes.toString())
assert.equal(real.status,'passed');assert.equal(real.results.length,1);assert.equal(real.results[0].taskId,loaded.task.id);assert.equal(real.results[0].taskVersion,loaded.task.version);assert.equal(real.results[0].formal,true);assert.equal(real.results[0].configCheck,'ok')
assert.equal(review.reviewerType,'ai');assert.equal(review.trialId,real.results[0].trialId)
const actualPath=scenario.real+'/artifacts/'+review.trialId+'/'+review.artifact.sha256,actual=readFileSync(join(root,actualPath),'utf8');assert.equal(hash(actual),review.artifact.sha256)
if(review.records){const data=JSON.parse(actual);assert.deepEqual(data.records,review.records);if(selectedTaskId==='MAKE-DEPENDENCY-001'){assert.equal(data.projectDurationMinutes,review.projectDurationMinutes);assert.deepEqual(data.criticalTaskIds,review.criticalTaskIds)}else assert.deepEqual(data.summary,review.summary)}else assert(review.checks.every((c:any)=>c.passed===true))
const realFiles=[{path:actualPath,sha256:hash(actual),role:'positive'}],objectivePath=scenario.objective,objectiveBytes=readFileSync(join(root,objectivePath)),objective=JSON.parse(objectiveBytes.toString());assert.equal(objective.definitionHash,taskFixtureDefinitionHash(loaded.task));assert.equal(objective.status,'passed')
const badCases:Record<string,Record<string,string>>={}
for(const row of objective.results){if(!row.outputSha256)continue;const path=join(root,scenario.objective,'..',row.sample+'.json'),bytes=readFileSync(path,'utf8');assert.equal(hash(bytes),row.outputSha256);const expected=row.expected??row.expectedStatus;if(expected==='failed')badCases[row.sample]={[loaded.task.expected.entryFile!]:bytes}}
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'})),server=runtime.app.listen(0,'127.0.0.1')
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const addr=server.address();assert(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port
 async function api(path:string,method='GET',body?:unknown){const res=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),json=await res.json() as any;assert(res.ok,JSON.stringify(json));return json}
 const before=await api('/benchmarks'),existing=runtime.db.getTaskVersion(loaded.task.id,loaded.task.version)
 if(existing){assert.equal(taskFixtureDefinitionHash(existing),taskFixtureDefinitionHash(loaded.task));assert(!['checked','published'].includes(before.tasks.find((r:any)=>r.id===existing.id)?.status),'Do not revoke an existing approval by re-verifying')}
 else await api('/benchmarks/import','POST',{source:{id:loaded.task.coverage!.sourceId,repository:new URL('file://'+root+'/benchmarks/assets/'+scenario.asset).href,revision:'v1',license:'Internal synthetic materials; no external content copied or distribution license asserted',mode:'internal'},taskSetId:'dev',tasks:[{yaml,originalId:loaded.task.id,family:loaded.task.coverage!.family,assets:loaded.attachments.map(a=>({path:a.asset.path,base64:Buffer.from(a.content).toString('base64')}))}]})
 const packet=await api('/tasks/'+loaded.task.id+'/fixtures','POST',{version:loaded.task.version,good:{[loaded.task.expected.entryFile!]:actual},bad:{},badCases})
 assert.equal(packet.verified,true);assert.deepEqual(packet.uncoveredRules,[]);assert.equal(packet.results.length,objective.results.length)
 for(const row of packet.results)assert.equal(row.status,row.sample==='good'?'passed':'failed')
 assert(taskFixtureCurrent(runtime.db.getTaskVersion(loaded.task.id,loaded.task.version)!,packet,runtime.store,runtime.ctx.evaluators))
 const after=await api('/benchmarks');assert.equal(after.published,before.published);assert.equal(after.tasks.find((r:any)=>r.id===loaded.task.id).status,'draft')
 writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2))
 writeFileSync(join(output,'publication-readiness.json'),JSON.stringify({status:'ready-for-explicit-publication-authorization',taskId:loaded.task.id,version:loaded.task.version,definitionHash:packet.definitionHash,definitionFileSha256:hash(yaml),fixtureRef:packet.archiveRef,realExecution:{path:realPath,sha256:hash(realBytes)},realFiles,aiReview:{path:reviewPath,sha256:hash(reviewBytes),reviewer:review.reviewer,reviewerType:review.reviewerType},objective:{path:objectivePath,sha256:hash(objectiveBytes)},publishedBefore:before.published,publishedAfter:after.published,candidateStatus:'draft',modelCalls:0,externalDeployment:false,limitations:['No publication performed','AI review is not independent human annotation','One successful real run does not establish repeated reliability']},null,2));console.log(output+'\nCandidate ready; remains draft; published='+after.published)
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close()}
