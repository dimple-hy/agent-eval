import {test,expect} from 'bun:test'
import {createTestEnv} from '../helpers'
import {runPreflight,taskNeedsBrowser} from '../../apps/server/src/preflight'
const row=(r:any)=>r.checks.find((c:any)=>c.key==='runtime-config.expected')
test('Harness空期望在debug提示、formal失败，不把本地期望齐全当实际生效',async()=>{
 const env=createTestEnv();try{
 const agent=env.runtime.db.listAgentConfigs()[0]!,draft={taskVersionIds:['HARNESS-L2-001'],variants:[{label:'TEST',agentConfigId:agent.id,agentConfigSnapshot:{...agent,harness:{},skill:{}}}]}
 const debug=await runPreflight(env.runtime.ctx,{...draft,mode:'debug'});expect(row(debug).status).toBe('warning');expect(row(debug).message).toContain('harness');expect(row(debug).message).toContain('skill')
 const formal=await runPreflight(env.runtime.ctx,{...draft,mode:'formal'});expect(row(formal).status).toBe('failed')
 const snapshot={...agent,harness:{mode:'TEST ONLY secret sentinel'},skill:{names:['TEST']}}
 const good=await runPreflight(env.runtime.ctx,{...draft,mode:'debug',variants:[{...draft.variants[0]!,agentConfigSnapshot:snapshot}]});expect(row(good).status).toBe('passed');expect(row(good).message).toContain('仍须执行回读');expect(JSON.stringify(good)).not.toContain('sentinel')
 }finally{env.cleanup()}
})
test('预检读取传入变体variables，不输出变量正文',async()=>{
 const env=createTestEnv();try{
 const agent=env.runtime.db.listAgentConfigs()[0]!,template=env.runtime.db.getTaskVersions('HARNESS-L2-001')[0]!,task={...template,id:'TEST-runtime-variables',evaluators:template.evaluators.filter(r=>r.evaluatorId==='runtime-config-check').map(r=>({...r,params:{fields:['variables']}}))};env.runtime.db.insertTaskVersion(task,[],task.evaluators,'dev')
 const frozen={...agent,harness:{},skill:{}},draft={mode:'debug' as const,taskVersionIds:[task.id],variants:[{label:'TEST',agentConfigId:agent.id,agentConfigSnapshot:frozen,variables:{key:'TEST ONLY sentinel'}}]}
 const result=await runPreflight(env.runtime.ctx,draft);expect(row(result).status).toBe('passed');expect(JSON.stringify(result)).not.toContain('sentinel')
 expect(row(await runPreflight(env.runtime.ctx,{...draft,variants:[{...draft.variants[0]!,variables:{}}]})).status).toBe('warning')
 }finally{env.cleanup()}
})
test('只有CSS变量评价也必须探测浏览器，普通运行时规则不需浏览器',()=>{
 for(const evaluatorId of ['css-variable-check','render-check','visual-compare','screenshot-judge'])expect(taskNeedsBrowser({evaluators:[{evaluatorId}]} as any)).toBe(true)
 expect(taskNeedsBrowser({evaluators:[{evaluatorId:'runtime-config-check'}]} as any)).toBe(false)
})

test('已冻结空配置不能被当前Agent后续非空配置掩盖',async()=>{
 const env=createTestEnv();try{
 const agent={...env.runtime.db.listAgentConfigs()[0]!,id:'TEST-runtime-live',harness:{mode:'TEST'},skill:{names:['TEST']}};env.runtime.db.insertAgentConfig(agent)
 const base={mode:'debug' as const,taskVersionIds:['HARNESS-L2-001'],variants:[{label:'TEST',agentConfigId:agent.id}]}
 expect(row(await runPreflight(env.runtime.ctx,base)).status).toBe('passed')
 const frozen={...agent,harness:{},skill:{}};expect(row(await runPreflight(env.runtime.ctx,{...base,variants:[{...base.variants[0]!,agentConfigSnapshot:frozen}]})).status).toBe('warning')
 }finally{env.cleanup()}
})

test('原生Agent真实权限预检拒绝Skill deny，debug警告/formal失败且不输出提示词',async()=>{
 const env=createTestEnv();try{
 env.runtime.ctx.config.octoagent.baseURL='http://test.invalid'
 const base=env.runtime.db.listAgentConfigs()[0]!,snapshot={...base,adapter:'octoagent',modelProviderId:'TEST',modelId:'TEST-model',harness:{agent:'TEST-agent',system:'TEST'},skill:{entries:[{name:'test-skill',path:'.agents/skills/test-skill/SKILL.md',contentSha256:'a'.repeat(64)}]}}
 const fetchImpl=(async(url:any)=>{const p=new URL(String(url)).pathname;return Response.json(p==='/agent'?[{name:'TEST-agent',mode:'primary',prompt:'TEST-private-sentinel',permission:[{permission:'*',pattern:'*',action:'allow'},{permission:'skill',pattern:'*',action:'deny'}]}]:p==='/provider'?{all:[{id:'TEST',models:{'TEST-model':{}}}]}:{})}) as unknown as typeof fetch
 for(const mode of ['debug','formal'] as const){const result=await runPreflight(env.runtime.ctx,{mode,taskVersionIds:['HARNESS-L2-001'],variants:[{label:'TEST',agentConfigId:base.id,agentConfigSnapshot:snapshot}]},fetchImpl);expect(result.checks.find(c=>c.key==='octoagent.native-agent')!.status).toBe(mode==='formal'?'failed':'warning');expect(JSON.stringify(result)).not.toContain('TEST-private-sentinel')}
 }finally{env.cleanup()}
})
