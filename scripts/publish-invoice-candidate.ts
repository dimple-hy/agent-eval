// --publish is reserved for explicit user authorization; default only checks immutable evidence.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {parseTaskFixture,taskFixtureCurrent,taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{publish:{type:'boolean'}}}),root=resolve(import.meta.dir,'..'),folder=join(root,'data/goal-acceptance/CP-030/run-KvUe0d'),ready=JSON.parse(readFileSync(join(folder,'publication-readiness.json'),'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
for(const ref of [ready.aiReview,ready.realExecution,ready.objective])assert.equal(hash(readFileSync(join(root,ref.path))),ref.sha256)
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'}))
let server:ReturnType<typeof runtime.app.listen>|undefined
try{
 const task=runtime.db.getTaskVersion(ready.taskId,ready.version);assert(task);assert.equal(taskFixtureDefinitionHash(task),ready.definitionHash)
 assert.equal(hash(readFileSync(join(root,'benchmarks/dev/insight-invoice-reconciliation.yaml'))),ready.definitionFileSha256)
 const row=runtime.db.db.query('SELECT fixture_json,status FROM task_metadata WHERE task_id=? AND version=?').get(task.id,task.version) as {fixture_json:string;status:string};assert(row)
 const fixture=parseTaskFixture(row.fixture_json);assert(fixture);assert.equal(fixture.archiveRef,ready.fixtureRef);assert(taskFixtureCurrent(task,fixture,runtime.store,runtime.ctx.evaluators))
 if(values.publish){
  server=runtime.app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{server!.once('listening',resolve);server!.once('error',reject)})
  const addr=server.address();assert(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port
  if(row.status!=='published')for(const status of ['checked','published']){const response=await fetch(base+'/api/tasks/'+task.id+'/status',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({version:task.version,status,reviewer:ready.aiReview.reviewer,reviewerType:'ai',reason:'已核对逐发票手算、10组客观正反例和真实单次通过；AI审核 '+ready.aiReview.path+' SHA256 '+ready.aiReview.sha256})});assert(response.ok,'Status transition HTTP '+response.status)}
 }
 const state=runtime.db.db.query('SELECT status FROM task_metadata WHERE task_id=? AND version=?').get(task.id,task.version) as {status:string}
 const report={status:values.publish?'published-in-internal-candidate':'ready-for-explicit-publication-authorization',taskId:task.id,version:task.version,candidateStatus:state.status,fixtureRef:fixture.archiveRef,definitionHash:ready.definitionHash,externalDeployment:false,modelCalls:0,at:new Date().toISOString()}
 assert.equal(state.status,values.publish?'published':row.status);writeFileSync(join(folder,values.publish?'publication.json':'readonly-check.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}finally{if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));runtime.close()}
