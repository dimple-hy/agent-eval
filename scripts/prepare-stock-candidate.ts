import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {taskFixtureDefinitionHash,taskFixtureCurrent} from '../apps/server/src/task-fixtures'
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-043');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex')
const yaml=readFileSync(join(root,'benchmarks/dev/insight-inventory-replenishment.yaml'),'utf8'),loaded=loadTaskFile(join(root,'benchmarks/dev/insight-inventory-replenishment.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded)
const reviewPath='data/goal-acceptance/CP-041/ai-business-review.json',reviewBytes=readFileSync(join(root,reviewPath)),review=JSON.parse(reviewBytes.toString()),realPath='data/regression-acceptance/run-v3EG3I/summary.json',realBytes=readFileSync(join(root,realPath)),real=JSON.parse(realBytes.toString())
assert.equal(real.status,'no-regression-observed');assert.equal(real.trials.length,2);assert.equal(review.reviewerType,'ai');assert.equal(review.decision,'approved-for-internal-candidate-review-not-published');assert.equal(review.taskId,loaded.task.id)
const realFiles:Array<{path:string;sha256:string;role:string}>=[]
for(const row of review.rows){const trial=real.trials.find((t:any)=>t.trialId===row.trialId);assert(trial);assert.equal(trial.taskId,loaded.task.id);assert.equal(trial.version,loaded.task.version);assert.equal(trial.verdict,'passed');assert.equal(trial.formal,true);assert.equal(trial.configCheck,'ok')
 const path='data/regression-acceptance/run-v3EG3I/artifacts/'+row.trialId+'/'+row.artifactSha256,bytes=readFileSync(join(root,path),'utf8');assert.equal(hash(bytes),row.artifactSha256);const data=JSON.parse(bytes);assert.deepEqual(data.records,row.records);assert.deepEqual(data.summary,row.summary);realFiles.push({path,sha256:hash(bytes),role:'positive'})}
assert.equal(realFiles.length,2);const actual=readFileSync(join(root,realFiles[0]!.path),'utf8')
const failurePath='data/stock-acceptance/run-6cMMWO/summary.json',failureBytes=readFileSync(join(root,failurePath)),failure=JSON.parse(failureBytes.toString()),failed=failure.results[0];assert.equal(failed.taskId,loaded.task.id);assert.equal(failed.taskVersion,loaded.task.version);assert.equal(failed.formal,true);assert.equal(failed.verdict,'failed')
const badArtifact=failed.artifacts.find((a:any)=>a.path==='analysis/replenishment.json');assert(badArtifact);const badPath='data/stock-acceptance/run-6cMMWO/artifacts/'+failed.trialId+'/'+badArtifact.sha256,badText=readFileSync(join(root,badPath),'utf8');assert.equal(hash(badText),badArtifact.sha256);realFiles.push({path:badPath,sha256:hash(badText),role:'negative'})
const objectivePath='data/goal-acceptance/CP-039/objective/run-L3MDY2/summary.json',objectiveBytes=readFileSync(join(root,objectivePath)),objective=JSON.parse(objectiveBytes.toString());assert.equal(objective.definitionHash,taskFixtureDefinitionHash(loaded.task));assert.equal(objective.status,'passed');assert(objective.results.every((r:any)=>r.matched&&r.evaluation.status===r.expected))
const badCases:Record<string,Record<string,string>>={}
for(const row of objective.results.filter((r:any)=>r.expected==='failed'&&r.outputSha256)){const bytes=readFileSync(join(root,'data/goal-acceptance/CP-039/objective/run-L3MDY2',row.sample+'.json'),'utf8');assert.equal(hash(bytes),row.outputSha256);badCases[row.sample]={'analysis/replenishment.json':bytes}}
badCases['real-original-window-defect']={'analysis/replenishment.json':badText}
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'})),server=runtime.app.listen(0,'127.0.0.1')
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const addr=server.address();assert(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port
 async function api(path:string,method='GET',body?:unknown){const res=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),json=await res.json() as any;assert(res.ok,JSON.stringify(json));return json}
 const before=await api('/benchmarks'),existing=runtime.db.getTaskVersion(loaded.task.id,loaded.task.version)
 if(existing){assert.equal(taskFixtureDefinitionHash(existing),taskFixtureDefinitionHash(loaded.task));assert(!['checked','published'].includes(before.tasks.find((r:any)=>r.id===existing.id)?.status),'Do not revoke an existing approval by re-verifying')}
 else await api('/benchmarks/import','POST',{source:{id:loaded.task.coverage!.sourceId,repository:new URL('file://'+root+'/benchmarks/assets/inventory-replenishment-v1.json').href,revision:'v1',license:'Internal synthetic materials; no external content copied or distribution license asserted',mode:'internal'},taskSetId:'dev',tasks:[{yaml,originalId:loaded.task.id,family:loaded.task.coverage!.family,assets:loaded.attachments.map(a=>({path:a.asset.path,base64:Buffer.from(a.content).toString('base64')}))}]})
 const packet=await api('/tasks/'+loaded.task.id+'/fixtures','POST',{version:loaded.task.version,good:{'analysis/replenishment.json':actual},bad:{},badCases})
 assert.equal(packet.verified,true);assert.deepEqual(packet.uncoveredRules,[]);assert.equal(packet.results.length,16)
 for(const row of packet.results)assert.equal(row.status,row.sample==='good'?'passed':'failed')
 assert(taskFixtureCurrent(runtime.db.getTaskVersion(loaded.task.id,loaded.task.version)!,packet,runtime.store,runtime.ctx.evaluators))
 const after=await api('/benchmarks');assert.equal(after.published,before.published);assert.equal(after.tasks.find((r:any)=>r.id===loaded.task.id).status,'draft')
 writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2))
 writeFileSync(join(output,'publication-readiness.json'),JSON.stringify({status:'ready-for-explicit-publication-authorization',taskId:loaded.task.id,version:loaded.task.version,definitionHash:packet.definitionHash,definitionFileSha256:hash(yaml),fixtureRef:packet.archiveRef,realExecution:{path:realPath,sha256:hash(realBytes)},originalFailure:{path:failurePath,sha256:hash(failureBytes)},realFiles,aiReview:{path:reviewPath,sha256:hash(reviewBytes),reviewer:review.reviewer,reviewerType:review.reviewerType},objective:{path:objectivePath,sha256:hash(objectiveBytes)},publishedBefore:before.published,publishedAfter:after.published,candidateStatus:'draft',modelCalls:0,externalDeployment:false,limitations:['No publication performed','AI review is not independent human annotation','Two real passes and one real failure do not establish general stability']},null,2));console.log(output+'\nCandidate ready; remains draft; published='+after.published)
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close()}
