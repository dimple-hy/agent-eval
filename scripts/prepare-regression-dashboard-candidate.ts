// Candidate-only, never publishes. No Agent or Judge calls; Chrome evaluates frozen artifacts.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {taskFixtureDefinitionHash,taskFixtureCurrent} from '../apps/server/src/task-fixtures'
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-055');mkdirSync(parent,{recursive:true})
const output=mkdtempSync(join(parent,'run-')),hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex')
const refs:Array<{path:string;sha256:string}>=[]
function bytes(path:string){const b=readFileSync(join(root,path));refs.push({path,sha256:hash(b)});return b}
const definition='benchmarks/regression/design-REG-DESIGN-001.yaml',yaml=bytes(definition).toString(),loaded=loadTaskFile(join(root,definition),{taskSetId:'regression',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded);assert.equal(loaded.task.version,3)
const summaryPath='data/regression-dashboard-acceptance/run-SMQtvN/summary.json',summary=JSON.parse(bytes(summaryPath).toString()),real=summary.results[0];assert.equal(summary.status,'passed');assert.equal(summary.tasksSubmitted,1);assert.equal(summary.results.length,1);assert.equal(real.taskId,loaded.task.id);assert.equal(real.taskVersion,3);assert.equal(real.configCheck,'ok');assert.equal(real.formal,true)
const reviewPath='data/goal-acceptance/CP-054/ai-business-review.json',review=JSON.parse(bytes(reviewPath).toString());assert.equal(review.reviewerType,'ai');assert.equal(review.trialId,real.trialId);assert.equal(review.evaluationRunId,real.evaluationRunId)
for(const sha of review.visualReview.screenshots){assert.equal(hash(bytes('data/regression-dashboard-acceptance/run-SMQtvN/evidence/'+real.trialId+'/'+sha)),sha)}
const good:Record<string,string>={}
for(const path of ['dist/index.html','dist/data.json']){const a=real.artifacts.find((a:any)=>a.path===path);assert(a);const b=bytes('data/regression-dashboard-acceptance/run-SMQtvN/artifacts/'+real.trialId+'/'+a.sha256);assert.equal(hash(b),a.sha256);assert(review.artifacts.some((r:any)=>r.path===path&&r.sha256===a.sha256&&r.archiveVerified===true));good[path]=b.toString()}
assert.equal(hash(good['dist/data.json']!),loaded.task.attachments[0]!.sha256)
const fixtureRoot='data/goal-acceptance/CP-053/browser-final',objective=JSON.parse(bytes(fixtureRoot+'/summary.json').toString());assert.equal(objective.status,'passed');assert.equal(objective.definitionHash,taskFixtureDefinitionHash(loaded.task));assert.equal(objective.results.length,60)
for(const row of objective.results)for(const evidence of row.evaluation.evidence??[])if(evidence.type==='file'&&evidence.ref.endsWith('.png'))bytes(fixtureRoot+'/'+evidence.ref)
const badCases:Record<string,Record<string,string>>={}
for(const name of new Set<string>(objective.results.map((r:any)=>r.sample))){if(['objective-good','reverse-order'].includes(name))continue;const manifest=JSON.parse(bytes(fixtureRoot+'/'+name+'/manifest.json').toString());const files:Record<string,string>={};for(const item of manifest){const b=bytes(fixtureRoot+'/'+name+'/'+item.path);assert.equal(hash(b),item.sha256);files[item.path]=b.toString()}badCases[name]=files}
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'})),server=runtime.app.listen(0,'127.0.0.1')
try{
 await new Promise<void>((r,j)=>{server.once('listening',r);server.once('error',j)});const addr=server.address();assert(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port
 async function api(path:string,method='GET',body?:unknown){const res=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const value=await res.json() as any;assert(res.ok,JSON.stringify(value));return value}
 const before=await api('/benchmarks'),existing=runtime.db.getTaskVersion(loaded.task.id,3)
 if(existing){assert.equal(taskFixtureDefinitionHash(existing),taskFixtureDefinitionHash(loaded.task));const row=runtime.db.db.query('SELECT status FROM task_metadata WHERE task_id=? AND version=3').get(loaded.task.id) as {status:string}|null;assert(!row||!['checked','published'].includes(row.status),'Do not revoke approved evidence')}
 else await api('/benchmarks/import','POST',{source:{id:'internal-synthetic-regression-token-v2',repository:new URL('file://'+root+'/benchmarks/assets/regression-token-data-v2.json').href,revision:'v2',license:'Internal synthetic data; no external content copied or distribution license asserted',mode:'internal'},taskSetId:'regression',tasks:[{yaml,originalId:loaded.task.id,family:'internal-regression-token-dashboard-v2',assets:loaded.attachments.map(a=>({path:a.asset.path,base64:Buffer.from(a.content).toString('base64')}))}]})
 const packet=await api('/tasks/'+loaded.task.id+'/fixtures','POST',{version:3,good,bad:{},badCases});writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2));assert.equal(packet.verified,true);assert.deepEqual(packet.uncoveredRules,[]);assert.equal(packet.results.length,60)
 for(const row of packet.results){const expected=row.sample==='good'?'passed':row.sample==='bad'?'failed':objective.results.find((r:any)=>r.sample===row.sample.slice(4)&&r.key===row.key)?.expected;assert(expected);assert.equal(row.status,expected,row.sample+'/'+row.key)}
 assert(taskFixtureCurrent(runtime.db.getTaskVersion(loaded.task.id,3)!,packet,runtime.store,runtime.ctx.evaluators))
 const after=await api('/benchmarks');assert.equal(after.published,before.published);assert.equal(after.tasks.find((r:any)=>r.id===loaded.task.id).status,'draft')
 for(const ref of refs)assert.equal(hash(readFileSync(join(root,ref.path))),ref.sha256)
 const readiness={status:'ready-for-explicit-publication-authorization',taskId:loaded.task.id,version:3,taskSetId:'regression',definitionHash:packet.definitionHash,fixtureRef:packet.archiveRef,refs,aiReview:{path:reviewPath,reviewer:review.reviewer,reviewerType:'ai'},candidateStatus:'draft',publishedBefore:before.published,publishedAfter:after.published,modelCalls:0,externalDeployment:false,limitations:['No publication performed','AI review, not independent human annotations','Real narrow-width table wraps heavily','No regression or linked repair retest claimed']}
 writeFileSync(join(output,'publication-readiness.json'),JSON.stringify(readiness,null,2));writeFileSync(join(output,'readonly-check.json'),JSON.stringify({status:'evidence-and-current-fixture-verified',taskId:loaded.task.id,candidateStatus:'draft',fixtureRef:packet.archiveRef,refCount:refs.length,published:after.published},null,2));console.log(output+'\n60 API evaluations matched; candidate remains draft; published='+after.published)
}finally{await new Promise<void>(r=>server.close(()=>r()));runtime.close()}
