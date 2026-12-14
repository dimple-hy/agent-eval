import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {test,expect} from 'bun:test'
import {createTestEnv} from '../helpers'
import {serializeTaskYaml} from '@octoagent-eval/task-schema'
const source={id:'TEST-source',repository:'https://example.test/internal',revision:'v1',license:'TEST ONLY',mode:'internal'}
const coverage={primaryCapability:'interaction',framework:'none',language:'javascript',family:'TEST-family',sourceId:source.id}
function setup(){const env=createTestEnv();const template=env.runtime.db.getTaskVersions('UI-COUNTER-001')[0]!;return {...env,task:{...template,id:'TEST-provenance',version:1,coverage,attachments:[]}}}
const payload=(task:any,family=coverage.family)=>({source,taskSetId:'dev',tasks:[{yaml:serializeTaskYaml(task),originalId:'TEST-original',family}]})
test('来源导入拒绝coverage与来源/家族登记冲突且不写入任务',async()=>{
 const env=setup();try{
  for(const change of [{family:'OTHER'},{sourceId:'OTHER'}]){const res=await env.request.post('/api/benchmarks/import').send(payload({...env.task,coverage:{...coverage,...change}}));expect(res.status).toBe(400);expect(env.runtime.db.getTaskVersion(env.task.id,1)).toBeNull()}
 }finally{env.cleanup()}
})
test('新版本显式分类同步来源登记，旧版本保留；未知来源拒绝',async()=>{
 const env=setup();try{
  expect((await env.request.post('/api/benchmarks/import').send(payload(env.task))).status).toBe(201)
  const bad=await env.request.put('/api/tasks/'+env.task.id).send({yaml:serializeTaskYaml({...env.task,coverage:{...coverage,sourceId:'UNKNOWN'}})});expect(bad.status).toBe(400)
  expect(env.runtime.db.getTaskVersions(env.task.id)).toHaveLength(1)
  const revised={...coverage,family:'TEST-revised-family'}
  const good=await env.request.put('/api/tasks/'+env.task.id).send({yaml:serializeTaskYaml({...env.task,name:'TEST revised',coverage:revised})});expect(good.status).toBe(201)
  expect(env.runtime.db.getTaskVersion(env.task.id,2)?.coverage).toEqual(revised)
  expect(env.runtime.db.db.query('SELECT family,source_id FROM task_metadata WHERE task_id=? AND version=2').get(env.task.id)).toEqual({family:revised.family,source_id:source.id})
  expect(env.runtime.db.getTaskVersion(env.task.id,1)?.coverage).toEqual(coverage)
 }finally{env.cleanup()}
})
test('通用任务导入不能用coverage或省略声明绕过跨集合家族隔离',async()=>{
 const env=setup();try{
  expect((await env.request.post('/api/benchmarks/import').send(payload(env.task))).status).toBe(201)
  for(const task of [{...env.task,id:'TEST-hidden-clone'},{...env.task,version:2,coverage:undefined}]){
   const res=await env.request.post('/api/tasks/import').send({taskSet:{id:'hidden',name:'TEST hidden',category:'hidden',description:'TEST ONLY'},tasks:[{yaml:serializeTaskYaml(task)}]})
   expect(res.body.imported).toBe(0);expect(res.body.errors.length).toBeGreaterThan(0)
  }
 }finally{env.cleanup()}
})

test('仅版本coverage的家族也参与隔离，通用导入保留分类登记',async()=>{
 const env=setup();try{
  expect((await env.request.post('/api/benchmarks/import').send(payload(env.task))).status).toBe(201)
  const only={...env.task,id:'TEST-coverage-only',coverage:{...coverage,family:'COVERAGE-only'}}
  env.runtime.db.insertTaskVersion(only,[],only.evaluators,'regression')
  const crossed=await env.request.post('/api/benchmarks/import').send({...payload({...only,id:'TEST-crossed'} ,'COVERAGE-only'),taskSetId:'hidden'})
  expect(crossed.status).toBe(400);expect(crossed.body.error.message).toContain('不能跨任务集')
  const fresh={...env.task,id:'TEST-generic',coverage:{...coverage,family:'GENERIC-family'}}
  const imported=await env.request.post('/api/tasks/import').send({taskSet:{id:'dev',name:'TEST dev',category:'dev',description:'TEST'},tasks:[{yaml:serializeTaskYaml(fresh)}]})
  expect(imported.body.imported).toBe(1)
  expect(env.runtime.db.db.query('SELECT family,source_id FROM task_metadata WHERE task_id=? AND version=1').get(fresh.id)).toEqual({family:'GENERIC-family',source_id:source.id})
  const next=await env.request.post('/api/tasks/import').send({taskSet:{id:'dev',name:'TEST dev',category:'dev',description:'TEST'},tasks:[{yaml:serializeTaskYaml({...fresh,version:2,coverage:undefined})}]})
  expect(next.body.imported).toBe(1)
  expect(env.runtime.db.db.query('SELECT family,source_id FROM task_metadata WHERE task_id=? AND version=2').get(fresh.id)).toEqual({family:'GENERIC-family',source_id:source.id})
 }finally{env.cleanup()}
})


test('不同ID/家族/路径不能复用其他集合任一历史版本附件，拒绝整批写入',async()=>{
 const env=setup();try{
  const base={...env.task,coverage:undefined},bytes=Buffer.from('TEST ONLY hidden-input-unique-521'),first={...base,id:'TEST-asset-dev',attachments:[{path:'assets/source.json',sha256:'',size:0}]}
  const request=(task:any,set:string,path:string,data:Buffer)=>({...payload(task,task.id+'-family'),taskSetId:set,tasks:[{yaml:serializeTaskYaml(task),originalId:task.id,family:task.id+'-family',assets:[{path,base64:data.toString('base64')}]}]})
  expect((await env.request.post('/api/benchmarks/import').send(request(first,'dev','assets/source.json',bytes))).status).toBe(201)
  const second={...base,id:'TEST-asset-hidden',attachments:[{path:'assets/renamed.json',sha256:'',size:0}]}
  const collision=await env.request.post('/api/benchmarks/import').send(request(second,'hidden','assets/renamed.json',bytes))
  expect(collision.status).toBe(400);expect(collision.body.error.message).toContain('附件内容不能跨任务集');expect(env.runtime.db.getTaskVersion(second.id,1)).toBeNull()
  // Same-set sharing is permitted; a different payload in another split is permitted.
  expect((await env.request.post('/api/benchmarks/import').send(request({...second,id:'TEST-same-split'},'dev','assets/renamed.json',bytes))).status).toBe(201)
  expect((await env.request.post('/api/benchmarks/import').send(request(second,'hidden','assets/renamed.json',Buffer.from('TEST ONLY distinct')))).status).toBe(201)
  const edited=await env.request.put('/api/tasks/'+second.id).send({yaml:serializeTaskYaml(second),assets:[{path:'assets/renamed.json',base64:bytes.toString('base64')}]})
  expect(edited.status).toBe(400);expect(env.runtime.db.getTaskVersions(second.id)).toHaveLength(1)
  env.runtime.ctx.config.benchmarksDir=env.dataDir
  writeFileSync(join(env.dataDir,'local.json'),bytes)
  const generic=await env.request.post('/api/tasks/import').send({taskSet:{id:'hidden',name:'TEST hidden',category:'hidden',description:'TEST'},tasks:[{yaml:serializeTaskYaml({...base,id:'TEST-generic-input',attachments:[{path:'local.json',sha256:'',size:0}]})}]})
  expect(generic.body.imported).toBe(0);expect(generic.body.errors[0].message).toContain('附件内容不能跨任务集')
  // A new version cannot erase the older shared input from the isolation check.
  const next={...first,version:2};expect((await env.request.post('/api/benchmarks/import').send(request(next,'dev','assets/source.json',Buffer.from('TEST ONLY changed')))).status).toBe(201)
  expect((await env.request.post('/api/benchmarks/import').send(request({...second,id:'TEST-old-input'},'regression','assets/renamed.json',bytes))).status).toBe(400)
 }finally{env.cleanup()}
})
