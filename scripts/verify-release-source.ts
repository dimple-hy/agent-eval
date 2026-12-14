// Replays a single existing native two-round trial. No Agent/Judge calls or publication.
import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {taskFixtureCurrent,taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{summary:{type:'string'}}});assert(values.summary,'--summary required')
const config=loadConfig(),root=config.repoRoot,file=resolve(values.summary);assert(file.startsWith(join(root,'data/release-change-acceptance')+'/'))
const raw=readFileSync(file),source=JSON.parse(raw.toString()),sha=(b:string|Uint8Array)=>createHash('sha256').update(b).digest('hex'),dataDir=resolve(file,'..');assert.equal(source.source,'real-octoagent-two-round-release-change');assert.equal(source.tasksSubmitted,1);assert.equal(source.results.length,1)
const result=source.results[0],id='MAKE-RELEASE-CHANGE-001';assert.equal(result.taskId,id);assert.equal(result.taskVersion,1)
const parent=join(root,'data/goal-acceptance/CP-080');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'review-'))
const runtime=createRuntime({...config,dataDir,autoSeedTasks:false,autoSeedDemoAgent:false}),server=runtime.app.listen(0,'127.0.0.1')
try{
 const trial=runtime.db.getTrial(result.trialId)!,task=runtime.db.getTaskVersion(id,1)!,loaded=loadTaskFile(join(root,'benchmarks/dev/make-release-change.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded!;assert.equal(taskFixtureDefinitionHash(task),taskFixtureDefinitionHash(loaded.task));assert.equal(trial.status,'done');assert.equal(trial.configCheck,'ok')
 const reportRow=runtime.db.db.query('select report_json from evaluation_runs where id=? and trial_id=?').get(result.evaluationRunId,trial.id) as {report_json:string};assert(reportRow);const report=JSON.parse(reportRow.report_json);assert.equal(report.formal,true);assert.equal(report.verdict,'passed');assert.equal(report.score,100)
 const attempts=runtime.db.db.query('select snapshot_json from trial_attempts where trial_id=?').all(trial.id) as Array<{snapshot_json:string}>;assert.equal(attempts.length,1);assert.deepEqual(JSON.parse(attempts[0]!.snapshot_json).usage,result.attempts[0].usage)
 const before=()=>sha(JSON.stringify({trial:runtime.db.getTrial(trial.id),trace:runtime.db.getTraceEvents(trial.id),artifacts:runtime.db.getArtifacts(trial.id),report:reportRow.report_json,attempts})),state=before()
 const read=(path:string)=>{const a=runtime.db.getArtifacts(trial.id).find(a=>a.path===path);assert(a);const bytes=runtime.store.readArtifactBytes(trial.id,a.sha256);assert(bytes);assert.equal(sha(bytes),a.sha256);return Buffer.from(bytes)}
 const first={project:'Comet',revision:1,services:[{id:'api',image:'api:1.0.0',replicas:2},{id:'web',image:'web:1.0.0',replicas:1},{id:'worker',image:'worker:1.0.0',replicas:1}]},final={project:'Comet',revision:2,services:[{id:'api',image:'api:1.1.0',replicas:3},{id:'web',image:'web:1.0.0',replicas:2},{id:'worker',image:'worker:1.0.0',replicas:1}]},notes={owner:'synthetic-owner',region:'demo-east',retentionDays:14}
 assert.deepEqual(JSON.parse(read('__eval_checkpoints__/turn-1/release/manifest.json').toString()),first);assert.deepEqual(JSON.parse(read('release/manifest.json').toString()),final);assert.deepEqual(JSON.parse(read('release/notes.json').toString()),notes);assert(read('release/notes.json').equals(read('__eval_checkpoints__/turn-1/release/notes.json')))
 await new Promise<void>((r,j)=>{server.once('listening',r);server.once('error',j)});const address=server.address();assert(address&&typeof address!=='string')
 const response=await fetch('http://127.0.0.1:'+address.port+'/api/tasks/'+id+'/fixtures',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:1,goodTrialId:trial.id})}),packet=await response.json() as any;assert.equal(response.status,200,JSON.stringify(packet));assert.equal(packet.verified,true);assert(taskFixtureCurrent(task,packet,runtime.store,runtime.ctx.evaluators,runtime.db));assert.equal(before(),state)
 assert.deepEqual(packet.results.filter((r:any)=>r.sample==='good').map((r:any)=>r.status),['passed','passed','passed']);assert.deepEqual(packet.results.filter((r:any)=>r.sample==='bad').map((r:any)=>r.status),['failed','passed','failed']);assert.deepEqual(packet.results.filter((r:any)=>r.sample==='bad:checkpoint-content-controlled').map((r:any)=>r.status),['passed','failed','failed'])
 writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2))
 const review={status:'passed',taskId:id,version:1,definitionHash:taskFixtureDefinitionHash(task),source:{path:relative(root,file),sha256:sha(raw),trialId:trial.id,evaluationRunId:result.evaluationRunId,reportSha256:sha(reportRow.report_json),stateSha256:state},formal:true,score:100,configCheck:'ok',attempts:result.attempts,fixtureRef:packet.archiveRef,fixtureVerified:true,ruleResults:packet.results.map((r:any)=>({sample:r.sample,key:r.key,status:r.status})),sourceStateUnchanged:true,reviewer:'Codex AI, user-delegated',reviewerType:'ai',independentHuman:false,independentHandOracleMatched:true,agentCalls:0,judgeCalls:0,publicationPerformed:false,limitations:['Single real two-round trial, not long-run stability/recovery or regression closure','Controlled checkpoint content mutation is not an actual Agent failure','Source fixture package only; no candidate import or publication']};writeFileSync(join(output,'review.json'),JSON.stringify(review,null,2));console.log(output+'\nVerified real source and nine rule evaluations; no Agent call or publication')
}finally{await new Promise<void>(r=>server.close(()=>r()));runtime.close()}
