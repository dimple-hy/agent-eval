import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {parseTaskYaml} from '@octoagent-eval/task-schema'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {externalPilotFixtures} from './external-pilot-fixtures'
const root=resolve(import.meta.dir,'..'),output=join(root,'data/goal-acceptance/CP-015/pilot')
mkdirSync(output,{recursive:true})
const sourceDir=join(root,'benchmarks/sources/miniwob-plusplus'),source=JSON.parse(readFileSync(join(sourceDir,'SOURCE.json'),'utf8'))
const sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
for(const file of source.files){const bytes=readFileSync(join(sourceDir,file.path));assert.equal(sha(bytes),file.sha256);assert.equal(createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex'),file.blob)}
const dataDir=join(root,'data/delivery-candidate'),runtime=createRuntime(loadConfig({EVAL_DATA_DIR:dataDir,AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'}))
const server=runtime.app.listen(0,'127.0.0.1')
const summary:Record<string,unknown>={source:'real-browser-external-adaptation-pilot',status:'running',published:false,modelCalls:0,sourceRevision:source.revision,dataDir}
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const addr=server.address();assert(addr&&typeof addr!=='string');const base=`http://127.0.0.1:${addr.port}`
 async function api(path:string,method='GET',body?:unknown){const res=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(600000)});const json=await res.json() as any;assert(res.ok,JSON.stringify(json));return json}
 const yaml=readFileSync(join(root,'benchmarks/dev/miniwob-checkboxes.yaml'),'utf8'),task=parseTaskYaml(yaml).task;assert(task)
 const existing=runtime.db.getTaskVersion(task.id,task.version)
 if(!existing)await api('/benchmarks/import','POST',{source:{id:'miniwob-'+source.revision,repository:source.repository,revision:source.revision,license:'MIT (upstream copyright and permission retained in benchmarks/sources/miniwob-plusplus/LICENSE)',mode:'adapted'},taskSetId:'dev',tasks:[{yaml,originalId:'click-checkboxes',family:'miniwob-checkboxes'}]})
 else assert.equal(taskFixtureDefinitionHash(existing),taskFixtureDefinitionHash({...task,taskSetId:'dev'}),'Stored version differs; create a new version')
 const packet=await api(`/tasks/${task.id}/fixtures`,'POST',{version:task.version,...externalPilotFixtures})
 assert.equal(packet.verified,true);assert.deepEqual(packet.uncoveredRules,[])
 for(const row of packet.results){const expected=row.sample==='good'?'passed':row.sample==='bad'||row.sample==='bad:ignores-extra-selection'&&row.key==='exact-selection'||row.sample==='bad:mobile-overflow'&&row.key==='responsive'?'failed':'passed';assert.equal(row.status,expected,`${row.sample}/${row.key}`)}
 const images=[]
 for(const row of packet.results.filter((r:any)=>r.sample==='good'&&r.key==='responsive'))for(const evidence of row.evidence??[])if(evidence.type==='file'){
  assert(/^\/api\/trials\/fixture\/evidence\/[a-f0-9]{64}$/.test(evidence.ref))
  const response=await fetch(base+evidence.ref);assert(response.ok);const bytes=Buffer.from(await response.arrayBuffer()),path=`good-${evidence.content.width}.png`;writeFileSync(join(output,path),bytes);images.push({path,sha256:sha(bytes)})
 }
 const catalogue=await api('/benchmarks');assert.equal(catalogue.published,8);assert.equal(catalogue.tasks.find((t:any)=>t.id===task.id).status,'draft')
 writeFileSync(join(output,'verification-packet.json'),JSON.stringify(packet,null,2))
 summary.status='passed';summary.taskId=task.id;summary.version=task.version;summary.definitionFileSha256=sha(yaml);summary.fixtureRef=packet.archiveRef;summary.results=packet.results.map((r:any)=>({sample:r.sample,key:r.key,status:r.status}));summary.images=images;summary.publishedIndependentIds=8
}catch(error){summary.status='failed';summary.error=String(error);process.exitCode=1}
finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close();writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log('External pilot: '+summary.status)}
