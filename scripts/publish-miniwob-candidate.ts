// Default is read-only validation. --publish requires the user's explicit authorization.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {taskFixtureDefinitionHash,taskFixtureCurrent,parseTaskFixture} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{publish:{type:'boolean'}}}),root=resolve(import.meta.dir,'..'),output=join(root,'data/goal-acceptance/CP-023')
mkdirSync(output,{recursive:true})
const sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const reviews=['data/goal-acceptance/CP-015/pilot/ai-business-review.json','data/goal-acceptance/CP-023/ai-business-review.json'].map(path=>({path,bytes:readFileSync(join(root,path))})).map(r=>({...r,review:JSON.parse(r.bytes.toString())}))
const manifest=JSON.parse(readFileSync(join(root,'benchmarks/PROVENANCE.json'),'utf8'))
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'}))
const summary:Record<string,unknown>={status:'checking',publishRequested:!!values.publish,externalDeployment:false,modelCalls:0}
let server:ReturnType<typeof runtime.app.listen>|undefined
try{
 const entries=[]
 for(const {path,bytes,review} of reviews){
  assert.equal(review.reviewerType,'ai');assert.equal(review.decision,'approved-for-internal-candidate-review')
  const tasks=review.tasks??[{...review,id:review.taskId,screenshots:review.images}]
  for(const item of tasks){
   const task=runtime.db.getTaskVersion(item.id,item.version);assert(task)
   const provenance=manifest.entries.find((e:any)=>e.taskId===item.id&&e.version===item.version);assert(provenance)
   assert.equal(sha(readFileSync(join(root,'benchmarks',provenance.definition))),item.definitionFileSha256)
   if(item.definitionHash)assert.equal(taskFixtureDefinitionHash(task),item.definitionHash)
   const row=runtime.db.db.query('SELECT fixture_json,status FROM task_metadata WHERE task_id=? AND version=?').get(item.id,item.version) as {fixture_json:string;status:string}
   const fixture=parseTaskFixture(row.fixture_json);assert(fixture)
   assert.equal(fixture.archiveRef,item.fixtureRef);assert.equal(taskFixtureCurrent(task,fixture,runtime.store,runtime.ctx.evaluators),true)
   assert(item.screenshots.length>=2)
   for(const image of item.screenshots)assert.equal(sha(readFileSync(join(root,image.path))),image.sha256)
   entries.push({id:item.id,version:item.version,statusBefore:row.status,fixtureRef:fixture.archiveRef,reviewPath:path,reviewSha256:sha(bytes),reviewer:review.reviewer,reason:item.reason??review.reason})
  }
 }
 assert.equal(entries.length,5);assert.equal(new Set(entries.map(e=>e.id)).size,5)
 summary.tasks=entries
 if(values.publish){
  server=runtime.app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{server!.once('listening',resolve);server!.once('error',reject)})
  const address=server.address();assert(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port
  for(const item of entries)if(item.statusBefore!=='published')for(const status of ['checked','published']){
   const res=await fetch(base+'/api/tasks/'+item.id+'/status',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({version:item.version,status,reviewer:item.reviewer,reviewerType:'ai',reason:item.reason+'；AI审核材料 '+item.reviewPath+' SHA256 '+item.reviewSha256}),signal:AbortSignal.timeout(10000)})
   assert(res.ok,item.id+' HTTP '+res.status)
  }
  const res=await fetch(base+'/api/benchmarks'),catalogue=await res.json() as any;assert.equal(catalogue.published,13)
  summary.status='published-in-internal-candidate';summary.publishedIndependentIds=catalogue.published;summary.publishedBySet=catalogue.publishedBySet
 }else summary.status='ready-for-authorized-publication'
}finally{
 if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()))
 runtime.close();writeFileSync(join(output,values.publish?'publication.json':'publication-readiness.json'),JSON.stringify(summary,null,2));console.log(summary.status)
}
