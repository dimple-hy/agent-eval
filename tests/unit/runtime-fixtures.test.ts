import {writeFileSync} from 'node:fs'
// TEST ONLY database rows. No real HTTP Agent/Harness verification is claimed here.
import {test,expect} from 'bun:test'
import {createHash,randomUUID} from 'node:crypto'
import {createTestEnv} from '../helpers'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {resolve} from 'node:path'
import {taskFixtureCurrent} from '../../apps/server/src/task-fixtures'
async function setup(adapter='octoagent'){
 const env=createTestEnv(),base=env.runtime.db.listAgentConfigs()[0]!,config={harness:{mode:'TEST ONLY secret sentinel'},skill:{names:['TEST']}}
 const historical=loadTaskFile(resolve(import.meta.dir,'../../benchmarks/sources/history/HARNESS-L2-001-v2.yaml.txt'),{assetRoot:resolve(import.meta.dir,'../../benchmarks')}).loaded!
 env.runtime.db.insertTaskVersion(historical.task,historical.task.attachments,historical.task.evaluators,'dev')
 env.runtime.ctx.config.octoagent.baseURL='http://127.0.0.1:1' // TEST ONLY, never contacted
 const agent={...base,id:randomUUID(),adapter:adapter as any,...config,capabilities:{...base.capabilities,module:'harness' as const}};agent.configSnapshot=structuredClone({...agent,configSnapshot:{}}) as any;env.runtime.db.insertAgentConfig(agent)
 const res=await env.request.post('/api/experiments').send({name:'TEST ONLY runtime fixtures',type:'single',mode:'debug',taskVersionIds:['HARNESS-L2-001'],taskVersions:{'HARNESS-L2-001':2},repeatCount:1,variants:[{label:'TEST',agentConfigId:agent.id}]});expect(res.status).toBe(201)
 const exp=env.runtime.db.getExperiment(res.body.experiment.id)!,trialId=randomUUID();env.runtime.db.insertTrial({id:trialId,experimentId:exp.id,variantId:exp.variants[0]!.id,taskVersionId:'HARNESS-L2-001',taskVersion:2,expectedConfig:config});env.runtime.db.updateTrial(trialId,{status:'done',configCheck:'ok',actualConfig:config})
 const bytes=Buffer.from(JSON.stringify({config:{applied:true},skills:['TEST']})),sha256=createHash('sha256').update(bytes).digest('hex'),artifact={id:randomUUID(),trialId,path:'output/result.json',sha256,size:bytes.length,kind:'generated' as const,source:'generated' as const,phase:'final',isFinal:true,mime:'application/json'};env.runtime.db.insertArtifacts([artifact]);env.runtime.store.writeArtifactBlobs(trialId,[{artifact,bytes}])
 return {...env,trialId,config,task:env.runtime.db.getTaskVersion('HARNESS-L2-001',2)!}
}
test('本库非Demo持久化试次及原产物绑定，配置负例标为受控变异且不改原试次',async()=>{
 const env=await setup();try{
 const before=JSON.stringify(env.runtime.db.getTrial(env.trialId)),res=await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:env.trialId})
 expect(res.status).toBe(200);expect(res.body.verified).toBe(true);expect(res.body.runtimeSource).toMatchObject({source:'persisted-runtime-trial',negativeSource:'controlled-config-mutation-not-real-agent-failure',trialId:env.trialId})
 expect(JSON.stringify(res.body)).not.toContain('secret sentinel');expect(JSON.stringify(env.runtime.db.getTrial(env.trialId))).toBe(before)
 const negative=res.body.results.find((r:any)=>r.sample==='bad:runtime-config-mismatch-controlled'&&r.key==='runtime_config_verified');expect(negative.status).toBe('failed')
 expect(taskFixtureCurrent(env.task,res.body,env.runtime.store,env.runtime.ctx.evaluators)).toBe(false)
 expect(taskFixtureCurrent(env.task,res.body,env.runtime.store,env.runtime.ctx.evaluators,env.runtime.db)).toBe(true)
 expect((await env.request.patch('/api/tasks/HARNESS-L2-001/status').send({version:2,status:'checked',reviewer:'TEST ONLY AI',reviewerType:'ai',reason:'TEST ONLY isolated database'})).status).toBe(200)
 }finally{env.cleanup()}
})
test('拒绝Demo、缺回读、跨任务版本及请求体替换实际产物',async()=>{
 for(const adapter of ['demo','octoagent']){const env=await setup(adapter);try{
 if(adapter==='octoagent')env.runtime.db.updateTrial(env.trialId,{actualConfig:{model:'TEST'},configCheck:'ok'})
 const res=await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:env.trialId});expect(res.status).toBe(400)
 }finally{env.cleanup()}}
 const env=await setup();try{
 expect((await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:env.trialId,good:{'output/result.json':'invented'}})).status).toBe(400)
 expect((await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:'TEST-unknown'})).status).toBe(400)
 env.runtime.db.db.query('UPDATE trials SET task_version=1 WHERE id=?').run(env.trialId)
 expect((await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:env.trialId})).status).toBe(400)
 }finally{env.cleanup()}
})
test('配置或归档变化后阻止新审核，旧包仍保留',async()=>{
 const env=await setup();try{
 const fixture=(await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:2,goodTrialId:env.trialId})).body
 const original=env.runtime.store.readEvidence('fixture',fixture.archiveRef.split('/').at(-1))!.bytes
 env.runtime.db.updateTrial(env.trialId,{actualConfig:{...env.config,harness:{mode:'changed TEST'}}})
 expect(taskFixtureCurrent(env.task,fixture,env.runtime.store,env.runtime.ctx.evaluators,env.runtime.db)).toBe(false)
 expect((await env.request.patch('/api/tasks/HARNESS-L2-001/status').send({version:2,status:'checked',reviewer:'TEST',reason:'TEST ONLY'})).status).toBe(409)
 expect(env.runtime.store.readEvidence('fixture',fixture.archiveRef.split('/').at(-1))!.bytes).toEqual(original)
 env.runtime.db.updateTrial(env.trialId,{actualConfig:env.config})
 const artifact=env.runtime.db.getArtifacts(env.trialId)[0]!;writeFileSync(env.runtime.store.artifactPath(env.trialId,artifact.sha256),'TEST ONLY corrupted archive')
 expect(taskFixtureCurrent(env.task,fixture,env.runtime.store,env.runtime.ctx.evaluators,env.runtime.db)).toBe(false)
 expect((await env.request.patch('/api/tasks/HARNESS-L2-001/status').send({version:2,status:'checked',reviewer:'TEST',reason:'TEST ONLY'})).status).toBe(409)
 }finally{env.cleanup()}
})
