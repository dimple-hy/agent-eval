// Default verifies evidence only. --publish requires explicit authorization for this task.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {taskFixtureDefinitionHash,taskFixtureCurrent,parseTaskFixture} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{readiness:{type:'string'},publish:{type:'boolean'}}});assert(values.readiness,'Supply the concrete readiness file')
const root=resolve(import.meta.dir,'..'),file=resolve(values.readiness),folder=dirname(file),ready=JSON.parse(readFileSync(file,'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
assert(['INSIGHT-STOCK-001','INSIGHT-TIME-UNION-001','MAKE-DEPENDENCY-001'].includes(ready.taskId));const stock=ready.taskId==='INSIGHT-STOCK-001';assert.equal(ready.version,1);assert.equal(ready.aiReview.reviewerType,'ai');assert.equal(ready.realFiles.filter((r:any)=>r.role==='positive').length,stock?2:1);assert.equal(ready.realFiles.filter((r:any)=>r.role==='negative').length,stock?1:0)
for(const ref of [ready.aiReview,ready.realExecution,...(stock?[ready.originalFailure]:[]),ready.objective,...ready.realFiles])assert.equal(hash(readFileSync(join(root,ref.path))),ref.sha256)
const objective=JSON.parse(readFileSync(join(root,ready.objective.path),'utf8'));assert.equal(objective.results.length,stock||ready.taskId==='MAKE-DEPENDENCY-001'?15:16)
for(const row of objective.results)if(row.outputSha256)assert.equal(hash(readFileSync(join(root,dirname(ready.objective.path),row.sample+'.json'))),row.outputSha256)
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'}));let server:ReturnType<typeof runtime.app.listen>|undefined
try{
 const task=runtime.db.getTaskVersion(ready.taskId,ready.version);assert(task);assert.equal(taskFixtureDefinitionHash(task),ready.definitionHash);assert.equal(hash(readFileSync(join(root,'benchmarks/dev',stock?'insight-inventory-replenishment.yaml':ready.taskId==='MAKE-DEPENDENCY-001'?'make-dependency-schedule.yaml':'insight-timesheet-union.yaml'))),ready.definitionFileSha256)
 const row=runtime.db.db.query('SELECT fixture_json,status FROM task_metadata WHERE task_id=? AND version=?').get(task.id,task.version) as {fixture_json:string;status:string};assert(row)
 const fixture=parseTaskFixture(row.fixture_json);assert(fixture);assert.equal(fixture.archiveRef,ready.fixtureRef);assert(taskFixtureCurrent(task,fixture,runtime.store,runtime.ctx.evaluators))
 const published=()=>Number((runtime.db.db.query("SELECT COUNT(DISTINCT task_id) AS count FROM task_metadata WHERE status='published'").get() as {count:number}).count),before=published()
 if(values.publish){server=runtime.app.listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{server!.once('listening',resolve);server!.once('error',reject)});const address=server.address();assert(address&&typeof address!=='string')
  if(row.status!=='published')for(const status of ['checked','published']){const response=await fetch('http://127.0.0.1:'+address.port+'/api/tasks/'+task.id+'/status',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({version:task.version,status,reviewer:ready.aiReview.reviewer,reviewerType:'ai',reason:(stock?'库存手算及原始两成功一失败均保留；不可变包 ':ready.taskId==='MAKE-DEPENDENCY-001'?'依赖规划独立手算及原始真实成功保留；不可变包 ':'工时独立手算及原始真实成功保留；不可变包 ')+ready.fixtureRef+'；AI复核 '+ready.aiReview.path+' SHA256 '+ready.aiReview.sha256})});assert(response.ok,'Status transition HTTP '+response.status)}
 }
 const after=published(),state=runtime.db.db.query('SELECT status FROM task_metadata WHERE task_id=? AND version=?').get(task.id,task.version) as {status:string};assert.equal(state.status,values.publish?'published':row.status);assert.equal(after,before+(values.publish&&row.status!=='published'?1:0))
 const report={status:values.publish?'published-in-internal-candidate':'ready-for-explicit-publication-authorization',taskId:task.id,version:task.version,candidateStatus:state.status,fixtureRef:fixture.archiveRef,definitionHash:ready.definitionHash,publishedBefore:before,publishedAfter:after,externalDeployment:false,modelCalls:0,at:new Date().toISOString()}
 writeFileSync(join(folder,values.publish?'publication.json':'readonly-check.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}finally{if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));runtime.close()}
