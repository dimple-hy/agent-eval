// Read-only database/evidence verification; no publication capability or model calls.
import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {createRuntime} from '../apps/server/src/runtime'
import {loadConfig} from '../apps/server/src/config'
import {parseTaskFixture,taskFixtureCurrent,taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{readiness:{type:'string'}}});assert(values.readiness)
const root=resolve(import.meta.dir,'..'),file=resolve(values.readiness),ready=JSON.parse(readFileSync(file,'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
assert.equal(ready.taskId,'REG-DESIGN-001');assert.equal(ready.version,3);assert.equal(ready.taskSetId,'regression');assert.equal(ready.aiReview.reviewerType,'ai');assert.equal(ready.status,'ready-for-explicit-publication-authorization')
assert(ready.refs.length>50);for(const ref of ready.refs)assert.equal(hash(readFileSync(join(root,ref.path))),ref.sha256)
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:join(root,'data/delivery-candidate'),AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'}))
try{
 const task=runtime.db.getTaskVersion(ready.taskId,3);assert(task);assert.equal(task.taskSetId,'regression');assert.equal(taskFixtureDefinitionHash(task),ready.definitionHash)
 const row=runtime.db.db.query('SELECT fixture_json,status FROM task_metadata WHERE task_id=? AND version=3').get(task.id) as {fixture_json:string;status:string};assert(row)
 const fixture=parseTaskFixture(row.fixture_json);assert(fixture);assert.equal(fixture.archiveRef,ready.fixtureRef);assert(fixture.results);assert.equal(fixture.results.length,60);assert(taskFixtureCurrent(task,fixture,runtime.store,runtime.ctx.evaluators))
 const published=runtime.db.db.query("SELECT COUNT(DISTINCT task_id) AS count FROM task_metadata WHERE status='published'").get() as {count:number}
 const report={status:'evidence-and-current-fixture-verified',taskId:task.id,version:3,candidateStatus:row.status,fixtureRef:fixture.archiveRef,verifiedRefs:ready.refs.length,published:published.count,modelCalls:0,publicationPerformed:false}
 writeFileSync(join(dirname(file),'readonly-check.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}finally{runtime.close()}
