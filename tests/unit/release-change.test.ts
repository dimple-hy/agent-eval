// TEST ONLY synthetic protected trace, never a persisted real native acceptance claim.
import {test,expect} from 'bun:test'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import type {EvaluatorInput,Artifact} from '@octoagent-eval/protocol'
import {scriptedCheckpointPath} from '@octoagent-eval/protocol'
import {deriveReleaseChange,releaseChangeEvaluator} from '@octoagent-eval/evaluator'
const root=resolve(import.meta.dir,'../../benchmarks'),ref='assets/release-change-v1.json',sha=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex'),paths=['release/manifest.json','release/notes.json']
// Independently written oracle, not derived from the candidate or the production deriver.
const first={project:'Comet',revision:1,services:[{id:'api',image:'api:1.0.0',replicas:2},{id:'web',image:'web:1.0.0',replicas:1},{id:'worker',image:'worker:1.0.0',replicas:1}]}
const final={project:'Comet',revision:2,services:[{id:'api',image:'api:1.1.0',replicas:3},{id:'web',image:'web:1.0.0',replicas:2},{id:'worker',image:'worker:1.0.0',replicas:1}]}
const notes={owner:'synthetic-owner',region:'demo-east',retentionDays:14}
function setup(check:'final'|'history'|'preserved'){
 const task=structuredClone(loadTaskFile(resolve(root,'dev/make-release-change.yaml'),{assetRoot:root}).loaded!.task),bodies=new Map<string,Uint8Array>([[ref,readFileSync(resolve(root,ref))]]),artifacts:Artifact[]=[]
 for(const [path,value] of [[paths[0]!,first],[paths[1]!,notes]] as const){
  for(const archived of [true,false]){const name=archived?scriptedCheckpointPath(1,path):path,bytes=Buffer.from(JSON.stringify(!archived&&path===paths[0]?final:value));bodies.set(name,bytes);artifacts.push({id:name,trialId:'TEST',path:name,kind:archived?'intermediate':'generated',source:'generated',isFinal:!archived,phase:archived?'scripted-turn-1':'final',sha256:sha(bytes),size:bytes.length,mime:'application/json'})}
 }
 const files=artifacts.filter(a=>!a.isFinal).map(a=>({path:a.path.replace('__eval_checkpoints__/turn-1/',''),archivedPath:a.path,artifactId:a.id,sha256:a.sha256,size:a.size}))
 const input:EvaluatorInput={task,trial:{id:'TEST',configCheck:'ok'} as any,criterion:task.evaluators.find(c=>c.key===check),artifacts,trace:[{trialId:'TEST',traceId:'TEST',seq:1,ts:1,type:'artifact.checkpoint',data:{origin:'execution-worker',turn:1,files,missing:[],errors:[]}},{trialId:'TEST',traceId:'TEST',seq:2,ts:2,type:'user.message',data:{scripted:true,turn:2,replySha256:sha(task.execution.script![0]!.reply)}},{trialId:'TEST',traceId:'TEST',seq:3,ts:3,type:'session.end',data:{status:'completed',scriptedRounds:2}}],readArtifact:async path=>bodies.get(path)??null}
 const replace=(path:string,value:unknown)=>{const bytes=Buffer.from(typeof value==='string'?value:JSON.stringify(value));bodies.set(path,bytes);const a=artifacts.find(a=>a.path===path)!;a.sha256=sha(bytes);a.size=bytes.length;const f=files.find(f=>f.archivedPath===path);if(f){f.sha256=a.sha256;f.size=a.size}}
 return {input,bodies,replace}
}
test('公开初始输入不含后续请求，冻结脚本是唯一变更来源，独立oracle匹配',()=>{
 const e=setup('final'),source=JSON.parse(Buffer.from(e.bodies.get(ref)!).toString()),reply=e.input.task.execution.script![0]!.reply
 expect(deriveReleaseChange(source,reply)).toEqual({first,final,notes});expect(e.input.task.prompt).not.toContain('api:1.1.0');expect(source.manifest.revision).toBe(1)
 expect(deriveReleaseChange(source,reply.replace('api:1.1.0','api:1.2.0')).final.services[0]!.image).toBe('api:1.2.0')
 for(const bad of [reply+reply,reply.replace('"revision": 2','"revision": 3'),reply.replace('"id": "web"','"id": "api"'),reply.replace('"id": "web"','"id": "ghost"')])expect(()=>deriveReleaseChange(source,bad)).toThrow()
})
test('三规则分别验证最终精确清单、首轮实际内容及notes原字节',async()=>{
 for(const check of ['final','history','preserved'] as const)expect((await releaseChangeEvaluator.evaluate(setup(check).input)).status).toBe('passed')
 for(const mutate of [(v:any)=>v.revision=1,(v:any)=>v.services[0].replicas=2,(v:any)=>v.services[1].image='api:1.1.0',(v:any)=>v.services.pop(),(v:any)=>v.services.reverse(),(v:any)=>v.extra=true]){const e=setup('final'),v=structuredClone(final);mutate(v);e.replace(paths[0]!,v);expect((await releaseChangeEvaluator.evaluate(e.input)).status).toBe('failed')}
 const e=setup('history');e.replace(scriptedCheckpointPath(1,paths[0]!),final);expect((await releaseChangeEvaluator.evaluate(e.input)).status).toBe('failed')
 const changed=setup('preserved');changed.replace(paths[1]!,JSON.stringify(notes,null,2));expect((await releaseChangeEvaluator.evaluate(changed.input)).status).toBe('failed')
 const same=setup('final');same.replace(paths[1]!,JSON.stringify(notes,null,2));expect((await releaseChangeEvaluator.evaluate(same.input)).status).toBe('passed')
})
test('不可读/改hash/自造历史/错脚本/错顺序/缺原生回读是缺证据，不能获正式分',async()=>{
 const mutations:Array<(e:ReturnType<typeof setup>)=>void>=[e=>e.input.trace=[],e=>e.input.trace[0]!.data!.origin='agent',e=>e.input.trace[0]!.seq=4,e=>e.input.trace[1]!.data!.replySha256='bad',e=>e.input.trace[2]!.data!.scriptedRounds=1,e=>e.input.trial.configCheck='config-unverified' as any,e=>e.input.artifacts[0]!.isFinal=true,e=>e.input.artifacts[0]!.sha256='bad',e=>{e.bodies.delete(scriptedCheckpointPath(1,paths[0]!))},e=>{e.bodies.set(ref,Buffer.from('{}'))},e=>e.input.trace.push({...e.input.trace[0]!})]
 for(const mutate of mutations){const e=setup('history');mutate(e);expect((await releaseChangeEvaluator.evaluate(e.input)).status).toBe('skipped')}
})
test('观察到首轮缺文件/越界与缺最终产物是失败，归档读取错误保持缺证据',async()=>{
 for(const kind of ['missing','symlink','unreadable']){const e=setup('history'),data=e.input.trace[0]!.data!;data.files=(data.files as any[]).filter(f=>f.path!==paths[0]);if(kind==='missing')data.missing=[paths[0]];else data.errors=[{path:paths[0],kind}];expect((await releaseChangeEvaluator.evaluate(e.input)).status).toBe(kind==='unreadable'?'skipped':'failed')}
 const absent=setup('final');absent.input.artifacts=absent.input.artifacts.filter(a=>a.path!==paths[0]);expect((await releaseChangeEvaluator.evaluate(absent.input)).status).toBe('failed')
 const unread=setup('final');unread.bodies.delete(paths[0]!);expect((await releaseChangeEvaluator.evaluate(unread.input)).status).toBe('skipped')
})
