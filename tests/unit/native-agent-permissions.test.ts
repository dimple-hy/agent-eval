import {test,expect} from 'bun:test'
import {nativeAgentEligibility,nativeHarnessExpectation,nativeAgentOverride,unsupportedNativeConfig,OctoAgentAdapter,OctoAgentClient} from '@octoagent-eval/adapters'
const profile=(permission:unknown[],other={})=>[{name:'TEST-agent',mode:'primary',permission,...other}],allow={permission:'*',pattern:'*',action:'allow'},deny={permission:'skill',pattern:'*',action:'deny'}
test('原生权限按最后匹配规则，不将注册等同允许；ask或未知模式保留拒绝',()=>{
 expect(nativeAgentEligibility(profile([allow,deny]),'TEST-agent',['test-skill']).ok).toBe(false)
 expect(nativeAgentEligibility(profile([deny,allow]),'TEST-agent',['test-skill']).ok).toBe(true)
 expect(nativeAgentEligibility(profile([allow,{...deny,action:'ask'}]),'TEST-agent',['test-skill']).ok).toBe(false)
 expect(nativeAgentEligibility(profile([allow,{...deny,pattern:'test-?'}]),'TEST-agent',['test-skill']).ok).toBe(false)
 expect(nativeAgentEligibility(profile([{...allow,permission:'other'}]),'TEST-agent',['test-skill']).ok).toBe(false)
 expect(nativeAgentEligibility(profile([allow,{...deny,pattern:'other'}]),'TEST-agent',['test-skill']).ok).toBe(true)
})
test('隐藏/子Agent/缺失/歧义注册不能当可直接选择；Harness只支持明确键',()=>{
 for(const rows of [[],profile([allow],{hidden:true}),profile([allow],{mode:'subagent'}),[...profile([allow]),...profile([allow])]])expect(nativeAgentEligibility(rows,'TEST-agent',[]).ok).toBe(false)
 expect(nativeAgentOverride({agent:'TEST-agent',system:'TEST'})).toBe('TEST-agent');expect(nativeHarnessExpectation({agent:'TEST-agent'})).toEqual({agent:'TEST-agent'})
 expect(unsupportedNativeConfig({harness:{agent:'TEST-agent',other:true},skill:{}},{})).toContain('harness')
 expect(unsupportedNativeConfig({harness:{system:'TEST'},skill:{entries:[{name:'test-skill',path:'.agents/skills/test-skill/SKILL.md',contentSha256:'a'.repeat(64)}]}},{})).toContain('harness.agent-for-skill')
})
test('无效或拒绝Agent在会话/模型请求前终止，只做只读Agent探测',async()=>{
 const requests:string[]=[],fetchImpl=(async(url:any)=>{requests.push(new URL(String(url)).pathname);return Response.json(profile([allow],{mode:'subagent'}))}) as unknown as typeof fetch
 const r=await new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://test.invalid',fetchImpl})).run({agent:{harness:{agent:'TEST-agent'},skill:{}},variables:{},task:{execution:{}},workspaceDir:'/tmp/TEST',inputManifest:{},emit:()=>{},signal:AbortSignal.timeout(1000)} as any)
 expect(r.status).toBe('failed');expect(r.agentError?.kind).toBe('invalid_config');expect(requests).toEqual(['/agent'])
})
