import {test,expect} from 'bun:test'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
import {runtimeConfigEvaluator} from '@octoagent-eval/evaluator'
const expected={harness:{mode:'TEST ONLY',limits:{steps:3}},skill:{names:['TEST-skill']}},input=():EvaluatorInput=>({task:{} as any,trial:{expectedConfig:structuredClone(expected),actualConfig:structuredClone(expected),configCheck:'ok'} as any,criterion:{params:{fields:['harness','skill']},metricId:'Q02'} as any,trace:[],artifacts:[]})
test('冻结的非空配置与实际深层回读一致且平台已确认才通过',async()=>{expect((await runtimeConfigEvaluator.evaluate(input())).status).toBe('passed');const i=input();i.trial.configCheck='config-unverified';expect((await runtimeConfigEvaluator.evaluate(i)).status).toBe('skipped')})
test('仅产物自述true或空配置不能证明Harness/Skill生效',async()=>{
 for(const value of [undefined,{}, {harness:{},skill:{names:['TEST-skill']}},{model:'TEST-model'},{harness:[],skill:{names:['TEST-skill']}}]){const i=input();i.trial.actualConfig=value as any;i.artifacts=[{path:'output/result.json'} as any];i.readArtifact=async()=>Buffer.from('{"config":{"applied":true},"skills":["TEST-skill"]}');expect((await runtimeConfigEvaluator.evaluate(i)).status).toBe('skipped')}
 const i=input();i.trial.expectedConfig={harness:{},skill:{}};expect((await runtimeConfigEvaluator.evaluate(i)).status).toBe('skipped')
})
test('实际回读的嵌套值或Skill清单不符为失败，不从期望填补',async()=>{for(const value of [{...expected,harness:{mode:'TEST ONLY',limits:{steps:4}}},{...expected,skill:{names:['OTHER']}}]){const i=input();i.trial.actualConfig=value;expect((await runtimeConfigEvaluator.evaluate(i)).status).toBe('failed')}})
test('证据只报告字段名及不一致字段，不泄漏配置正文',async()=>{const i=input();i.trial.expectedConfig={...expected,variables:{secret:'TEST ONLY secret sentinel'}};i.trial.actualConfig={...i.trial.expectedConfig,variables:{secret:'TEST ONLY changed sentinel'}};i.criterion!.params={fields:['variables']};const result=await runtimeConfigEvaluator.evaluate(i),text=JSON.stringify(result);expect(result.status).toBe('failed');expect(text).not.toContain('sentinel');expect(text).toContain('mismatchedFields')})
test('不允许空字段/重复字段/任意配置键绕过限定范围',async()=>{for(const fields of [[],['skill','skill'],['model']]){const i=input();i.criterion!.params={fields};expect((await runtimeConfigEvaluator.evaluate(i)).status).toBe('skipped')}})

test('Harness新任务版本把运行时回读设为必需规则，旧自述不能替代',async()=>{
 const {loadTaskFile}=await import('@octoagent-eval/task-schema')
 const {resolve}=await import('node:path')
 const loaded=loadTaskFile(resolve(import.meta.dir,'../../benchmarks/dev/harness-HARNESS-L2-001.yaml'),{assetRoot:resolve(import.meta.dir,'../../benchmarks')}).loaded!
 expect(loaded.task.version).toBe(3)
 const rule=loaded.task.evaluators.find(r=>r.key==='runtime_config_verified')!
 expect(rule.evaluatorId).toBe('runtime-config-check');expect(rule.isRequired).toBe(true);expect(rule.params.fields).toEqual(['harness','skill'])
 expect(loaded.task.evaluators.some(r=>r.key==='config_applied')).toBe(false)
})

test('产物审核接口不会替Harness伪造运行时回读或可发布材料',async()=>{
 const {createTestEnv}=await import('../helpers');const env=createTestEnv()
 try{const response=await env.request.post('/api/tasks/HARNESS-L2-001/fixtures').send({version:3,good:{'output/result.json':JSON.stringify({config:{applied:true},skills:['agent-eval-config-proof'],systemProof:'harness-v3-active',skillProof:'frozen-skill-v3-loaded'})},bad:{}})
 expect(response.status).toBe(200);expect(response.body.verified).toBe(false);expect(response.body.uncoveredRules).toContain('runtime_config_verified')
 expect(response.body.results.find((r:any)=>r.sample==='good'&&r.key==='runtime_config_verified').status).toBe('skipped')
 expect(response.body.results.find((r:any)=>r.sample==='good'&&r.key==='configuration_artifact').status).toBe('passed')
 }finally{env.cleanup()}
})
