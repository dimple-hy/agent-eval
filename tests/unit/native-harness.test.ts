import {test,expect} from 'bun:test'
import {OctoAgentAdapter,OctoAgentClient,systemDigest,nativeHarnessExpectation} from '@octoagent-eval/adapters'
import {buildExpectedConfig} from '../../apps/server/src/ports'
async function run(readbacks:Array<string|undefined>,extra:{harness?:Record<string,unknown>;skill?:Record<string,unknown>;variables?:Record<string,unknown>}={},userText='TEST task prose'){
 const secret='TEST ONLY private system sentinel',events:any[]=[],requests:any[]=[],agent={adapter:'octoagent',modelProviderId:'TEST',modelId:'TEST-model',name:'TEST',harness:{system:secret},skill:{},...extra} as any
 const spec={trialId:'TEST-trial',workspaceDir:'/tmp/TEST',agent,task:{name:'TEST',prompt:'TEST',execution:{interaction:'single-turn'},budget:{}},expectedConfig:buildExpectedConfig(agent,extra.variables??{}),variables:extra.variables??{},inputManifest:{},emit:(e:any)=>events.push(e),signal:AbortSignal.timeout(2000)} as any
 const fetchImpl=(async(url:any,init:any)=>{const path=new URL(String(url)).pathname;requests.push({path,body:init?.body?JSON.parse(init.body):null})
 if(path==='/agent')return Response.json([{name:'TEST-agent',mode:'primary',permission:[{permission:'*',pattern:'*',action:'allow'}]}])
 if(path==='/session'&&init?.method==='POST')return Response.json({id:'TEST-session'})
 if(path.endsWith('/prompt_async'))return new Response(null,{status:204})
 if(path==='/session/status')return Response.json({})
 if(path.endsWith('/message'))return Response.json([...readbacks.map((system,i)=>({info:{id:'user'+i,role:'user',...(system===undefined?{}:{system})},parts:[{type:'text',text:userText}]})),{info:{id:'assistant',role:'assistant',modelID:'TEST-model',providerID:'TEST',agent:'octo_ai',finish:'stop',tokens:{input:2,output:1}},parts:[]}])
 return new Response('',{status:404})}) as unknown as typeof fetch
 const result=await new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://test.invalid',fetchImpl}),{pollIntervalMs:1,idlePollsBeforeDone:1}).run(spec)
 return {result,events,requests,spec,secret}
}
test('原生system按独立消息回读哈希，期望与实际值不从彼此补齐',async()=>{
 const r=await run(['TEST ONLY private system sentinel']);expect(r.result.status).toBe('completed');expect(r.requests.find(r=>r.path.endsWith('/prompt_async')).body.system).toBe(r.secret)
 expect(r.result.actualConfig?.harness).toEqual({systemSha256:systemDigest(r.secret)});expect(r.spec.expectedConfig.harness).toEqual(r.result.actualConfig?.harness)
 expect(JSON.stringify(r.result.actualConfig)).not.toContain('sentinel');expect(JSON.stringify(r.events)).not.toContain('sentinel')
})
test('请求字段或用户文本中自述system不替代缺失/冲突的原生消息字段',async()=>{
 for(const systems of [[undefined],['TEST ONLY private system sentinel','OTHER'],[]]){const r=await run(systems,{},'TEST ONLY private system sentinel');expect(r.result.actualConfig?.harness).toBeUndefined()}
})
test('未实现的Harness键/Skill/variables在创建会话前明确失败，不做HTTP或infra重试',async()=>{
 for(const extra of [{harness:{mode:'TEST'}},{skill:{names:['TEST']}},{variables:{setting:'TEST'}}]){const r=await run([],extra);expect(r.result.status).toBe('failed');expect(r.result.agentError?.kind).toBe('unsupported_config');expect(r.requests).toHaveLength(0)}
})
test('system合法子集规范为哈希，空/额外键不伪装支持',()=>{
 expect(nativeHarnessExpectation({system:'TEST'})).toEqual({systemSha256:systemDigest('TEST')})
 expect(nativeHarnessExpectation({system:'',other:1})).toEqual({system:'',other:1})
})

test('显式Agent发送后仍从assistant.agent读实际值，不从选择补齐',async()=>{
 const r=await run(['TEST ONLY private system sentinel'],{harness:{agent:'TEST-agent',system:'TEST ONLY private system sentinel'}})
 expect(r.requests.find(r=>r.path.endsWith('/prompt_async')).body.agent).toBe('TEST-agent')
 expect(r.result.actualConfig?.harness).toEqual({agent:'octo_ai',systemSha256:systemDigest(r.secret)})
 expect(r.spec.expectedConfig.harness.agent).toBe('TEST-agent')
})
