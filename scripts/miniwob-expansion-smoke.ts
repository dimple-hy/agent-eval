import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {parseTaskYaml} from '@octoagent-eval/task-schema'
import {inspectBrowser} from '@octoagent-eval/evaluator'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {miniwobExpansion} from './miniwob-expansion-fixtures'
const root=resolve(import.meta.dir,'..'),output=join(root,'data/goal-acceptance/CP-023'),dataDir=join(root,'data/delivery-candidate')
mkdirSync(output,{recursive:true})
const runtime=createRuntime(loadConfig({EVAL_DATA_DIR:dataDir,AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'})),server=runtime.app.listen(0,'127.0.0.1')
const hash=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const summary:Record<string,unknown>={source:'real-chrome-miniwob-adapted-generation',status:'running',modelCalls:0,publishedNewTasks:0,dataDir,results:[]}
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const addr=server.address();assert(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port
 async function api(path:string,method='GET',body?:unknown){const r=await fetch(base+'/api'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(600000)});const json=await r.json() as any;assert(r.ok,path+' HTTP '+r.status);return json}
 const catalogue=await api('/benchmarks'),revision='63ef788082fc5f51bd8f134ff8135831f6621457'
 const source=catalogue.sources.find((x:any)=>x.id==='miniwob-'+revision)??{id:'miniwob-'+revision,repository:'https://github.com/Farama-Foundation/MiniWoB-plusplus',revision,license:'MIT (upstream copyright and permission retained in benchmarks/sources/miniwob-plusplus/LICENSE)',mode:'adapted'}
 const definitions=miniwobExpansion.map(f=>({f,yaml:readFileSync(join(root,'benchmarks/dev/'+f.file+'.yaml'),'utf8')}))
 const missing=definitions.filter(({yaml})=>{const t=parseTaskYaml(yaml).task!;return !runtime.db.taskVersionExists(t.id,t.version)})
 if(missing.length)await api('/benchmarks/import','POST',{source,taskSetId:'dev',tasks:missing.map(({f,yaml})=>({yaml,originalId:f.originalId,family:'miniwob-control-workflow-v1'}))})
 const results=[]
 for(const {f,yaml} of definitions){
  const task=parseTaskYaml(yaml).task!;const stored=runtime.db.getTaskVersion(task.id,task.version)!
  assert.equal(taskFixtureDefinitionHash(stored),taskFixtureDefinitionHash({...task,taskSetId:'dev'}))
  const dir=join(output,f.id);mkdirSync(dir,{recursive:true})
  const fixture=await api('/tasks/'+f.id+'/fixtures','POST',{version:1,good:{'index.html':f.good},bad:{},badCases:{behavior:{'index.html':f.bad},overflow:{'index.html':f.badResponsive}}})
  writeFileSync(join(dir,'verification-packet.json'),JSON.stringify(fixture,null,2))
  for(const row of fixture.results){const expected=row.sample==='good'?'passed':row.sample==='bad'||row.sample==='bad:behavior'&&row.key==='interaction'||row.sample==='bad:overflow'&&row.key==='responsive'?'failed':'passed';assert.equal(row.status,expected,f.id+'/'+row.sample+'/'+row.key)}
  assert.equal(fixture.verified,true);assert.deepEqual(fixture.uncoveredRules,[])
  const images:Array<{path:string;sha256:string;phase:string}>=[]
  for(const row of fixture.results.filter((r:any)=>r.sample==='good'&&r.key==='responsive'))for(const evidence of row.evidence??[])if(evidence.type==='file'){
   assert(/^\/api\/trials\/fixture\/evidence\/[a-f0-9]{64}$/.test(evidence.ref));const r=await fetch(base+evidence.ref);assert(r.ok);const bytes=Buffer.from(await r.arrayBuffer()),name='initial-'+evidence.content.width+'.png';writeFileSync(join(dir,name),bytes);images.push({path:f.id+'/'+name,sha256:hash(bytes),phase:'initial'})
  }
  // Extra evidence probes execute a declared prefix to capture meaningful post-action state.
  // They are not substituted for the full rule verification packet above.
  const prefixes:Record<string,number>={'MW-DATE-001':5,'MW-AUTOCOMPLETE-001':8,'MW-SHIPPING-001':9,'MW-FLIGHT-001':15}
  const rule=stored.evaluators.find(r=>r.key==='interaction')!,count=prefixes[f.id]!
  const report=await inspectBrowser({task:stored,criterion:{...rule,params:{...rule.params,steps:f.steps.slice(0,count),viewports:[{width:1440,height:900},{width:390,height:844}]}},trial:{id:'prefix-probe'} as EvaluatorInput['trial'],trace:[],artifacts:[],readArtifact:async p=>p==='index.html'?Buffer.from(f.good):null,saveEvidence:async(name,bytes)=>{const file='post-action-'+name;writeFileSync(join(dir,file),bytes);images.push({path:f.id+'/'+file,sha256:hash(Buffer.from(bytes)),phase:'post-action-prefix-'+count});return file}},'browser-assert')
  assert(report.steps.every(s=>s.passed));assert.deepEqual(report.errors,[]);writeFileSync(join(dir,'post-action-probe.json'),JSON.stringify({executedPrefix:count,totalSteps:f.steps.length,report},null,2))
  results.push({id:f.id,version:1,status:'passed',definitionFileSha256:hash(yaml),definitionHash:fixture.definitionHash,goodSha256:hash(f.good),fixtureRef:fixture.archiveRef,evaluations:fixture.results.length,defect:f.defect,images})
  console.log(f.id+': actual browser verification passed')
 }
 const after=await api('/benchmarks');assert.equal(after.published,8)
 for(const f of miniwobExpansion)assert.equal(after.tasks.find((x:any)=>x.id===f.id).status,'draft')
 summary.status='passed';summary.results=results;summary.totalEvaluations=results.reduce((n,r)=>n+r.evaluations,0);summary.publishedIndependentIds=after.published
}catch(error){summary.status='failed';summary.error=String(error);process.exitCode=1}
finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close();writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log('MiniWoB expansion: '+summary.status)}
