// TEST ONLY injected native and persisted rows; not real OctoAgent acceptance evidence.
import {test,expect} from 'bun:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {createTestEnv} from '../helpers'
import {createExecutionWorker} from '@octoagent-eval/execution-worker'
import {createExecutionPorts} from '../../apps/server/src/ports'
import {taskFixtureCurrent} from '../../apps/server/src/task-fixtures'
const manifest={project:'Comet',revision:1,services:[{id:'api',image:'api:1.0.0',replicas:2},{id:'web',image:'web:1.0.0',replicas:1},{id:'worker',image:'worker:1.0.0',replicas:1}]},notes={owner:'synthetic-owner',region:'demo-east',retentionDays:14}
const hash=(text:string)=>createHash('sha256').update(text).digest('hex')
async function setup(){
 const env=createTestEnv(),base=env.runtime.db.listAgentConfigs()[0]!,agent={...base,id:randomUUID(),adapter:'octoagent' as const,capabilities:{...base.capabilities,module:'make' as const,multiTurn:true}};agent.configSnapshot=structuredClone({...agent,configSnapshot:{}}) as any;env.runtime.db.insertAgentConfig(agent);env.runtime.ctx.config.octoagent.baseURL='http://127.0.0.1:1'
 const id='MAKE-RELEASE-CHANGE-001',created=await env.request.post('/api/experiments').send({name:'TEST ONLY checkpoint fixture',mode:'debug',type:'single',taskVersionIds:[id],variants:[{label:'TEST',agentConfigId:agent.id}]});expect(created.status).toBe(201);expect((await env.request.post('/api/experiments/'+created.body.experiment.id+'/start').send({})).status).toBe(200)
 const job=(await env.runtime.queue.claim('execute'))!,trialId=String(job.payload.trialId),worker=createExecutionWorker({ports:createExecutionPorts(env.runtime.ctx),resolveAdapter:()=>({type:'octoagent',async run(s){
  const write=(path:string,value:unknown)=>{mkdirSync(dirname(join(s.workspaceDir,path)),{recursive:true});writeFileSync(join(s.workspaceDir,path),JSON.stringify(value))}
  write('release/manifest.json',manifest);write('release/notes.json',notes);await s.captureScriptedTurn!(1)
  s.emit({type:'user.message',data:{scripted:true,turn:2,replySha256:hash(s.task.execution.script![0]!.reply),text:'TEST secret sentinel do not retain'}})
  const final=structuredClone(manifest);final.revision=2;final.services[0]!.image='api:1.1.0';final.services[0]!.replicas=3;final.services[1]!.replicas=2;write('release/manifest.json',final)
  s.emit({type:'session.end',data:{status:'completed',scriptedRounds:2}});return {status:'completed',actualConfig:s.expectedConfig,usage:{tokens:1}}
 }})});await env.runtime.queue.runClaimed(job,()=>worker.runTrial(trialId));expect(env.runtime.db.getTrial(trialId)!.status).toBe('done')
 return {...env,trialId,id,task:env.runtime.db.getTaskVersion(id,1)!}
}
test('真实来源审核机制保留首轮身份/轨迹，受控负例覆盖三规则而不改源记录',async()=>{
 const e=await setup();try{
 const state=()=>JSON.stringify({trial:e.runtime.db.getTrial(e.trialId),trace:e.runtime.db.getTraceEvents(e.trialId),artifacts:e.runtime.db.getArtifacts(e.trialId)}),before=state()
 const response=await e.request.post('/api/tasks/'+e.id+'/fixtures').send({version:1,goodTrialId:e.trialId});expect(response.status).toBe(200);const bundle=response.body
 expect(bundle.verified).toBe(true);expect(bundle.uncoveredRules).toEqual([]);expect(bundle.runtimeSource.negativeSource).toBe('controlled-checkpoint-mutation-not-real-agent-failure');expect(bundle.results.filter((r:any)=>r.sample==='good').map((r:any)=>r.status)).toEqual(['passed','passed','passed'])
 expect(bundle.results.filter((r:any)=>r.sample==='bad:checkpoint-content-controlled').map((r:any)=>r.status)).toEqual(['passed','failed','failed']);expect(bundle.results.filter((r:any)=>r.sample==='bad').map((r:any)=>r.status)).toEqual(['failed','passed','failed']);expect(state()).toBe(before)
 expect(taskFixtureCurrent(e.task,bundle,e.runtime.store,e.runtime.ctx.evaluators,e.runtime.db)).toBe(true)
 expect(JSON.stringify(bundle)).not.toContain('secret sentinel')
 // A caller cannot replace protected files even with a plausible JSON history.
 expect((await e.request.post('/api/tasks/'+e.id+'/fixtures').send({version:1,goodTrialId:e.trialId,bad:{'__eval_checkpoints__/turn-1/release/notes.json':'{}'}})).status).toBe(400)
 expect((await e.request.post('/api/tasks/'+e.id+'/fixtures').send({version:1,goodTrialId:e.trialId,badCases:{'checkpoint-content-controlled':{}}})).status).toBe(400)
 // Currentness binds persisted trace, not just the final file hashes.
 e.runtime.db.db.query("DELETE FROM trace_events WHERE trial_id=? AND type='artifact.checkpoint'").run(e.trialId)
 expect(taskFixtureCurrent(e.task,bundle,e.runtime.store,e.runtime.ctx.evaluators,e.runtime.db)).toBe(false)
 }finally{e.cleanup()}
})
test('没有实际来源Trace的人工产物包不能验证过程规则',async()=>{
 const e=await setup();try{const files={'release/manifest.json':JSON.stringify({...manifest,revision:2}),'release/notes.json':JSON.stringify(notes)}
 const res=await e.request.post('/api/tasks/'+e.id+'/fixtures').send({version:1,good:files,bad:{}});expect(res.status).toBe(200);expect(res.body.verified).toBe(false);expect(res.body.results.find((r:any)=>r.sample==='good'&&r.key==='history').status).toBe('skipped')
 }finally{e.cleanup()}
})
