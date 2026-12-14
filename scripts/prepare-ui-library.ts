// Real internal delivery library; no synthetic approvals and no Agent/Judge calls.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {createRuntime} from '../apps/server/src/runtime'
import {loadConfig} from '../apps/server/src/config'
import {browserFixtures} from './browser-fixtures'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{stage:{type:'string',default:'verify'},'data-dir':{type:'string'},review:{type:'string'}}})
assert(['verify','publish'].includes(values.stage!))
const root=resolve(import.meta.dir,'..'),dataDir=resolve(values['data-dir']??join(root,'data/delivery-candidate'))
mkdirSync(dataDir,{recursive:true})
const config=loadConfig({EVAL_DATA_DIR:dataDir,AUTO_SEED_TASKS:'false',AUTO_SEED_DEMO_AGENT:'false'})
// These eight tasks have only deterministic browser evaluators. No model client is invoked.
const runtime=createRuntime(config)
const server=runtime.app.listen(0,'127.0.0.1')
const sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
try{
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)})
 const addr=server.address();assert(addr&&typeof addr!=='string');const base=`http://127.0.0.1:${addr.port}`
 async function api(path:string,method='GET',body?:unknown){
  const res=await fetch(`${base}/api${path}`,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(600000)})
  const data=await res.json() as any;assert(res.ok,`${path} ${res.status} ${JSON.stringify(data)}`);return data
 }
 const definitions=browserFixtures.map(f=>({fixture:f,yaml:readFileSync(join(root,`benchmarks/dev/${f.file}.yaml`),'utf8')}))
 const revision='worktree-sha256:'+sha(definitions.map(d=>d.yaml).join('\n'))
 if(values.stage==='verify'){
  const existing=await api('/benchmarks')
  if(!existing.tasks.length)await api('/benchmarks/import','POST',{source:{id:'agent-eval-ui-v3-'+revision.slice(-16),repository:'https://github.com/dimple-hy/agent-eval',revision,license:'Internal evaluation only; project-authored; no external distribution license asserted',mode:'internal'},taskSetId:'dev',tasks:definitions.map(d=>({yaml:d.yaml,originalId:d.fixture.file,family:'project-ui-component-template-v3'}))})
  const results=[]
  for(const {fixture,yaml} of definitions){
   const raw=JSON.parse(yaml);const stored=runtime.db.getTaskVersion(raw.id,raw.version);assert(stored)
   assert.equal(stored.prompt,raw.input.prompt)
   const verified=await api(`/tasks/${raw.id}/fixtures`,'POST',{version:raw.version,good:{'index.html':fixture.good},bad:{},badCases:{interaction:{'index.html':fixture.bad},theme:{'index.html':fixture.badTheme},responsive:{'index.html':fixture.badResponsive}}})
   assert.equal(verified.verified,true);assert.equal(verified.definitionHash,taskFixtureDefinitionHash(stored))
   results.push({id:raw.id,version:raw.version,definitionFileSha256:sha(yaml),definitionHash:verified.definitionHash,fixtureRef:verified.archiveRef})
   console.log(`${raw.id}: archived verified`)
  }
  writeFileSync(join(dataDir,'ui-v3-verification.json'),JSON.stringify({status:'verified-not-reviewed',source:'real-internal-delivery-library',revision,dataDir,results},null,2))
 }else{
  assert(values.review,'publish requires an actual AI review record')
  const reviewBytes=readFileSync(resolve(values.review)),review=JSON.parse(reviewBytes.toString())
  assert.equal(review.reviewerType,'ai');assert.equal(review.decision,'approved');assert(review.reviewer&&review.reason)
  for(const {fixture,yaml} of definitions){
   const raw=JSON.parse(yaml),stored=runtime.db.getTaskVersion(raw.id,raw.version);assert(stored)
   const item=review.tasks.find((item:any)=>item.id===raw.id&&item.version===raw.version)
   assert(item&&item.definitionFileSha256===sha(yaml)&&item.definitionHash===taskFixtureDefinitionHash(stored),'review definition mismatch')
   assert(item.screenshots?.length>=2,'desktop/mobile actual review required')
   for(const file of item.screenshots)assert.equal(sha(readFileSync(resolve(root,file.path))),file.sha256)
   assert.equal(item.goodSha256,sha(fixture.good))
   for(const status of ['checked','published'])await api(`/tasks/${raw.id}/status`,'PATCH',{version:raw.version,status,reviewer:review.reviewer,reviewerType:'ai',reason:`${review.reason}；review record SHA256 ${sha(reviewBytes)}；${item.reason}`})
  }
  const catalogue=await api('/benchmarks');assert.equal(catalogue.published,8)
  writeFileSync(join(dataDir,'ui-v3-publication.json'),JSON.stringify({status:'published-internal',at:new Date().toISOString(),dataDir,reviewSha256:sha(reviewBytes),independentTaskIds:catalogue.published,publishedBySet:catalogue.publishedBySet,sharedFamily:'project-ui-component-template-v3',externalRedistribution:'not licensed by this review',tasks:catalogue.tasks},null,2))
  console.log('Internal delivery library: 8 published task IDs, one shared UI template family')
 }
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close()}
