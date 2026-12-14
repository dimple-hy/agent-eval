// Imports an existing real history graph into the candidate library; no rerun or publication.
import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {EvalDB} from '../apps/server/src/db'
import {ArtifactStore} from '../apps/server/src/storage'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {taskFixtureCurrent,taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {transferPersistedTrial} from './persisted-trial-transfer'
const {values}=parseArgs({options:{review:{type:'string'}}});assert(values.review,'--review required')
const config=loadConfig(),root=config.repoRoot,reviewFile=resolve(values.review),hash=(b:string|Uint8Array)=>createHash('sha256').update(b).digest('hex');assert(reviewFile.startsWith(join(root,'data/goal-acceptance/CP-080')+'/'))
const reviewBytes=readFileSync(reviewFile),review=JSON.parse(reviewBytes.toString()),id='MAKE-RELEASE-CHANGE-001';assert.equal(review.status,'passed');assert.equal(review.taskId,id);assert.equal(review.reviewerType,'ai');assert.equal(review.sourceStateUnchanged,true);assert.equal(review.independentHandOracleMatched,true)
const sourceFile=resolve(root,review.source.path);assert(sourceFile.startsWith(join(root,'data/release-change-acceptance')+'/'));const sourceBytes=readFileSync(sourceFile);assert.equal(hash(sourceBytes),review.source.sha256);const sourceDir=resolve(sourceFile,'..'),source=new EvalDB({path:join(sourceDir,'eval.db'),readonly:true}),sourceStore=new ArtifactStore(sourceDir)
const definition=join(root,'benchmarks/dev/make-release-change.yaml'),yaml=readFileSync(definition,'utf8'),loaded=loadTaskFile(definition,{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded!;assert(loaded);assert.equal(taskFixtureDefinitionHash(loaded.task),review.definitionHash)
const parent=join(root,'data/goal-acceptance/CP-081');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),runtime=createRuntime({...config,dataDir:join(root,'data/delivery-candidate'),autoSeedTasks:false,autoSeedDemoAgent:false}),server=runtime.app.listen(0,'127.0.0.1')
try{
 const trial=source.getTrial(review.source.trialId)!;assert(trial);const report=source.db.query('select report_json from evaluation_runs where id=? and trial_id=?').get(review.source.evaluationRunId,trial.id) as {report_json:string};assert(report);assert.equal(hash(report.report_json),review.source.reportSha256)
 const attempts=source.db.query('select snapshot_json from trial_attempts where trial_id=?').all(trial.id)
 const state=()=>hash(JSON.stringify({trial:source.getTrial(trial.id),trace:source.getTraceEvents(trial.id),artifacts:source.getArtifacts(trial.id),report:report.report_json,attempts}));assert.equal(state(),review.source.stateSha256)
 assert.equal(runtime.db.getTaskVersions(id).length,0,'Candidate already exists; inspect it instead of overwriting')
 assert.equal((runtime.db.db.query("select count(*) n from jobs where status in ('pending','running')").get() as {n:number}).n,0,'Candidate has outstanding work')
 await new Promise<void>((r,j)=>{server.once('listening',r);server.once('error',j)});const address=server.address();assert(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api'
 async function api(path:string,body?:unknown){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),value=await res.json() as any;assert(res.ok,JSON.stringify(value));return value}
 const before=await api('/benchmarks'),idsBefore=Number((runtime.db.db.query('select count(distinct task_id) n from task_metadata').get() as {n:number}).n)
 await api('/benchmarks/import',{source:{id:loaded.task.coverage!.sourceId,repository:new URL('file://'+definition).href,revision:'v1',license:'Original synthetic release policy and inputs; no external copied content',mode:'internal'},taskSetId:'dev',tasks:[{yaml,originalId:id,family:loaded.task.coverage!.family,assets:loaded.attachments.map(a=>({path:a.asset.path,base64:Buffer.from(a.content).toString('base64')}))}]})
 const transfer=transferPersistedTrial(source,runtime.db,sourceStore,runtime.store,trial.id);writeFileSync(join(output,'history-transfer.json'),JSON.stringify({...transfer,source:{path:relative(root,sourceFile),sha256:hash(sourceBytes)},importedAt:new Date().toISOString(),executionWasReplayed:false},null,2))
 const packet=await api('/tasks/'+id+'/fixtures',{version:1,goodTrialId:trial.id});assert.equal(packet.verified,true);assert.equal(packet.results.length,9);assert(taskFixtureCurrent(runtime.db.getTaskVersion(id,1)!,packet,runtime.store,runtime.ctx.evaluators,runtime.db));writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2))
 assert.equal(state(),review.source.stateSha256);const after=await api('/benchmarks');assert.equal(after.published,before.published);assert.equal(after.tasks.find((t:any)=>t.id===id).status,'draft');const idsAfter=Number((runtime.db.db.query('select count(distinct task_id) n from task_metadata').get() as {n:number}).n);assert.equal(idsAfter,idsBefore+1)
 const ready={status:'ready-for-explicit-publication-authorization',taskId:id,version:1,definitionHash:packet.definitionHash,definitionFileSha256:hash(yaml),fixtureRef:packet.archiveRef,aiReview:{path:relative(root,reviewFile),sha256:hash(reviewBytes),reviewer:review.reviewer,reviewerType:'ai',independentHuman:false},realExecution:{...review.source,formal:true,score:100,attempts:review.attempts,actualAgentPositive:true,executionWasReplayed:false},historyTransfer:{path:relative(root,join(output,'history-transfer.json')),sha256:hash(readFileSync(join(output,'history-transfer.json')))},candidateStatus:'draft',modelCalls:0,publicationPerformed:false,sourceStateUnchanged:true,limitations:['Imported historical real trial, not a new candidate execution','Trace numeric storage IDs are local; original traceId/seq/bytes and all domain IDs preserved','Controlled negatives are not real Agent failures; not independent human review or long-run stability']}
 writeFileSync(join(output,'publication-readiness.json'),JSON.stringify(ready,null,2));writeFileSync(join(output,'summary.json'),JSON.stringify({status:'ready-draft',taskId:id,trialId:trial.id,fixtureEvaluations:9,idsBefore,idsAfter,publishedBefore:before.published,publishedAfter:after.published,modelCalls:0,publicationPerformed:false,sourceStateUnchanged:true},null,2));console.log(output+'\n'+JSON.stringify({status:'ready-draft',idsAfter,published:after.published,modelCalls:0}))
}finally{await new Promise<void>(r=>server.close(()=>r()));runtime.close();source.close()}
