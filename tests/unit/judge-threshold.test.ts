import {expect,test} from 'bun:test'
import {createVlmJudgeEvaluator} from '../../packages/evaluator/src/evaluators/vlm-judge'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
const input=(params:Record<string,unknown>):EvaluatorInput=>({task:{expected:{}} as EvaluatorInput['task'],trial:{id:'threshold-test'} as EvaluatorInput['trial'],criterion:{key:'quality',name:'quality',evaluatorId:'vlm-judge',weight:1,isRequired:true,metricId:'Q03',params},trace:[],artifacts:[]})
test('Judge阈值使用统一0~5量表，边界包含且无阈值兼容旧评分语义',async()=>{
 for(const [rating,ratingMax,minimumRating,expected] of [[2,5,3,'failed'],[3,5,3,'passed'],[6,10,3,'passed'],[59,100,3,'failed'],[0,5,undefined,'passed'],[0,5,0,'passed']] as const){
  const evaluator=createVlmJudgeEvaluator({judge:{id:'test-only',judge:async()=>({rating,ratingMax,rationale:'test',confidence:'high',issues:[]})}})
  const result=await evaluator.evaluate(input(minimumRating===undefined?{}:{minimumRating}))
  expect(result.status).toBe(expected);expect(result.observations[0]?.rawValue).toBe(rating)
  const evidence=result.evidence[0]?.content as any
  expect(evidence.decision.normalizedRating).toBe(5*rating/ratingMax)
  expect(evidence.decision.minimumRating).toBe(minimumRating??null)
  expect(evidence.calibration.status).toBe('unverified')
 }
})
test('非法阈值不调用Judge；非法评分保持缺证据',async()=>{
 let calls=0
 const evaluator=createVlmJudgeEvaluator({judge:{id:'test-only',judge:async()=>{calls++;return {rating:4,ratingMax:5,rationale:'test',confidence:'high',issues:[]}}}})
 for(const minimumRating of [-1,6,NaN,Infinity,'3',null]){
  const result=await evaluator.evaluate(input({minimumRating}));expect(result.status).toBe('skipped');expect(result.observations).toHaveLength(0)
 }
 expect(calls).toBe(0)
 for(const [rating,ratingMax] of [[NaN,5],[3,0],[Infinity,5],[6,5],[-1,5]] as const){
  const invalid=createVlmJudgeEvaluator({judge:{id:'test-only',judge:async()=>({rating,ratingMax,rationale:'invalid',confidence:'low',issues:[]})}})
  expect((await invalid.evaluate(input({minimumRating:3}))).status).toBe('skipped')
 }
})

test('任务接口验证拒绝非法Judge阈值但不回显敏感输入',async()=>{
 const {createTestEnv}=await import('../helpers')
 const {taskErrors}=await import('../../apps/server/src/routes-benchmarks')
 const env=createTestEnv()
 try{
  const task=env.runtime.db.listTaskVersions()[0]!
  const criterion={key:'quality',name:'quality',evaluatorId:'vlm-judge',weight:1,isRequired:true,metricId:'Q03',params:{minimumRating:'secret-do-not-echo'}}
  const errors=taskErrors(env.runtime.ctx,{...task,evaluators:[criterion]})
  expect(errors).toEqual(['quality minimumRating 必须为0~5的有限数值'])
  expect(taskErrors(env.runtime.ctx,{...task,evaluators:[{...criterion,params:{minimumRating:3} as Record<string,unknown>}]})).toEqual([])
 }finally{env.cleanup()}
})
