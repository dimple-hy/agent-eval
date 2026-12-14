// TEST ONLY: fake native responses validate protocol boundaries, never a real Agent acceptance.
import {test,expect} from 'bun:test'
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {parseTaskYaml,serializeTaskYaml} from '@octoagent-eval/task-schema'
import {isCheckpointPath,scriptedCheckpointPath} from '@octoagent-eval/protocol'
import {OctoAgentAdapter,OctoAgentClient} from '@octoagent-eval/adapters'
import {captureScriptedFiles} from '../../workers/execution-worker/src/checkpoints'
import {scanWorkspace} from '@octoagent-eval/execution-worker'
const raw=()=>{const t=JSON.parse(readFileSync(resolve(import.meta.dir,'../../benchmarks/dev/make-quota-allocation.yaml'),'utf8'));return {...t,id:'TEST-CHECKPOINT',execution:{...t.execution,interaction:'scripted',script:[{when:'after',reply:'TEST FUTURE CHANGE'}],checkpoint_paths:['out/v0.json']},expected:{required_outputs:['out/v0.json']}}}
test('checkpoint字段往返且只允许声明交付路径/after多轮；旧agent_asks不受影响',()=>{
 const t=raw(),parsed=parseTaskYaml(JSON.stringify(t));expect(parsed.ok).toBe(true);expect(parseTaskYaml(serializeTaskYaml(parsed.task!)).task!.execution.checkpointPaths).toEqual(['out/v0.json']);expect(isCheckpointPath('out/v0.json')).toBe(true)
 for(const paths of [[],['../a'],['/tmp/x'],['a','a'],['out/*.json'],['out\\x'],['out\0x'],['__eval_checkpoints__/x'],['__eval_checkpoints__']])expect(parseTaskYaml(JSON.stringify({...t,execution:{...t.execution,checkpoint_paths:paths}})).ok).toBe(false)
 expect(parseTaskYaml(JSON.stringify({...t,execution:{...t.execution,interaction:'single-turn'}})).ok).toBe(false)
 expect(parseTaskYaml(JSON.stringify({...t,execution:{...t.execution,script:[{when:'agent_asks',reply:'TEST'}]}})).ok).toBe(false)
 expect(parseTaskYaml(JSON.stringify({...t,execution:{...t.execution,checkpoint_paths:undefined,script:[{when:'agent_asks',reply:'TEST'}]}})).ok).toBe(true)
 expect(()=>scriptedCheckpointPath(0,'out/a')).toThrow()
})
test('首轮字节立即拷贝、路径独立；拒绝链接/过大/缺失且Trace不复制正文',()=>{
 const root=mkdtempSync(join(tmpdir(),'TEST-checkpoint-files-')),outside=mkdtempSync(join(tmpdir(),'TEST-checkpoint-outside-'));try{
 mkdirSync(join(root,'out'));writeFileSync(join(root,'out/v0.json'),'FIRST');writeFileSync(join(outside,'private.txt'),'TEST PRIVATE SENTINEL');symlinkSync(join(outside,'private.txt'),join(root,'out/link'));writeFileSync(join(root,'out/large'),Buffer.alloc(1024*1024+1))
 const c=captureScriptedFiles(root,'TEST',1,['out/v0.json','out/link','out/large','out/missing']);expect(c.blobs).toHaveLength(1);expect(c.blobs[0]!.artifact).toMatchObject({path:'__eval_checkpoints__/turn-1/out/v0.json',kind:'intermediate',isFinal:false,phase:'scripted-turn-1'});writeFileSync(join(root,'out/v0.json'),'SECOND');expect(Buffer.from(c.blobs[0]!.bytes).toString()).toBe('FIRST');expect(c.errors.map(e=>e.kind)).toEqual(['symlink','too-large']);expect(c.missing).toEqual(['out/missing']);expect(JSON.stringify(c.errors)).not.toContain('PRIVATE')
 const scan=scanWorkspace(root,{manifest:{},expected:{requiredOutputs:[]}});expect(scan.some(b=>b.artifact.path==='out/link')).toBe(false);writeFileSync(join(root,'normal.txt'),'INSIDE');symlinkSync(join(root,'normal.txt'),join(root,'inside-link.txt'));expect(scanWorkspace(root,{manifest:{},expected:{requiredOutputs:[]}}).some(b=>b.artifact.path==='inside-link.txt')).toBe(true)
 }finally{rmSync(root,{recursive:true,force:true});rmSync(outside,{recursive:true,force:true})}
})
function mockRun(capture?:()=>Promise<void>,signal=AbortSignal.timeout(2000),checkpoints=true){
 let prompts=0,secondPolls=0;const bodies:any[]=[],events:any[]=[],assistant=(id:string)=>({info:{id,role:'assistant',finish:'stop',modelID:'TEST-model',providerID:'TEST',tokens:{input:1,output:1}},parts:[{type:'text',text:id}]})
 const fetchImpl=(async(url:any,init:any)=>{const p=new URL(String(url)).pathname;if(p==='/session'&&init?.method==='POST')return Response.json({id:'TEST-session'});if(p.endsWith('/prompt_async')){prompts++;bodies.push(JSON.parse(init.body));return new Response(null,{status:204})}if(p==='/session/status')return Response.json({});if(p.endsWith('/message')){if(prompts===2)secondPolls++;return Response.json(prompts===2&&secondPolls>=4?[assistant('first'),assistant('second')]:[assistant('first')])}if(p.endsWith('/abort'))return new Response(null,{status:204});return new Response('',{status:404})}) as unknown as typeof fetch
 const spec={trialId:'TEST',workspaceDir:'/tmp/TEST',agent:{adapter:'octoagent',name:'TEST',modelId:'TEST-model',modelProviderId:'TEST',harness:{},skill:{}},task:{name:'TEST',prompt:'TEST FIRST ONLY',execution:{interaction:'scripted',script:[{when:'after',reply:'TEST FUTURE CHANGE'}],...(checkpoints?{checkpointPaths:['out/v0.json']}:{})},expected:{requiredOutputs:['out/v0.json']}},variables:{},expectedConfig:{model:'TEST-model'},inputManifest:{},emit:(e:any)=>events.push(e),signal,...(capture?{captureScriptedTurn:async()=>capture()}: {})} as any
 return {run:()=>new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://test.invalid',fetchImpl}),{pollIntervalMs:1,idlePollsBeforeDone:1,hardIdlePollsBeforeDone:50}).run(spec),spec,bodies,events,get prompts(){return prompts},get secondPolls(){return secondPolls}}
}
test('归档Promise完成前不发后续消息，旧助手终止消息不能冒充新轮完成',async()=>{
 let enter!:()=>void,release!:()=>void;const entered=new Promise<void>(r=>enter=r),gate=new Promise<void>(r=>release=r);const mock=mockRun(async()=>{enter();await gate}),running=mock.run();await entered;expect(mock.prompts).toBe(1);await Bun.sleep(5);expect(mock.prompts).toBe(1);release();expect((await running).status).toBe('completed');expect(mock.prompts).toBe(2);expect(mock.secondPolls).toBeGreaterThanOrEqual(4);expect(mock.bodies[0].parts[0].text).not.toContain('FUTURE');expect(mock.bodies[1].parts[0].text).toBe('TEST FUTURE CHANGE');expect(mock.events.find(e=>e.type==='user.message'&&e.data.scripted).data.replySha256).toBe(createHash('sha256').update('TEST FUTURE CHANGE').digest('hex'));expect(mock.events.find(e=>e.type==='session.end').data.scriptedRounds).toBe(2)
})
test('缺少归档能力零模型请求，归档等待期间取消不发第二轮',async()=>{
 const unsupported=mockRun();expect((await unsupported.run()).agentError?.kind).toBe('unsupported_config');expect(unsupported.prompts).toBe(0)
 const controller=new AbortController();let enter!:()=>void,release!:()=>void;const entered=new Promise<void>(r=>enter=r),gate=new Promise<void>(r=>release=r),mock=mockRun(async()=>{enter();await gate},controller.signal),running=mock.run();await entered;controller.abort();release();expect((await running).status).toBe('aborted');expect(mock.prompts).toBe(1)
})
test('普通after也等待新助手完成；agent_asks明确拒绝而非静默当after',async()=>{
 const legacy=mockRun(undefined,AbortSignal.timeout(2000),false);expect((await legacy.run()).status).toBe('completed');expect(legacy.secondPolls).toBeGreaterThanOrEqual(4)
 const asks=mockRun(undefined,AbortSignal.timeout(2000),false);asks.spec.task.execution.script[0].when='agent_asks';expect((await asks.run()).agentError?.kind).toBe('unsupported_config');expect(asks.prompts).toBe(0)
})
