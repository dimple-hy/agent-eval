import {test,expect} from 'bun:test'
import {judgeUsageHistory} from '../../apps/server/src/judge-usage'
const evaluation=(id:string,totalTokens:unknown,audited=true)=>({id,report:{records:[{key:'visual',evaluation:{evaluatorId:'vlm-judge'},evidence:audited?[{type:'log',ref:'judge-call:1',content:{source:'client-http-observation',httpStatus:200,totalTokens,providerResponseId:id,responseRef:'TEST-ref'}}]:[]}]}})
test('旧评价无归档不被最新有用量掩盖，历史复评全部计入',()=>{
 const r=judgeUsageHistory([evaluation('old',null,false),evaluation('new',1830)],['visual']);expect(r).toMatchObject({evaluations:2,httpAttemptsObserved:1,knownObservedTokens:1830,totalTokens:null,uninstrumentedRules:1,accountingComplete:false})
 const all=judgeUsageHistory([evaluation('a',12),evaluation('b',9)],['visual']);expect(all.totalTokens).toBe(21);expect(all.calls.map(c=>c.evaluationRunId)).toEqual(['a','b'])
})
test('未知用量/活动复评/损坏历史保留缺口，真实0与无Judge分别明确',()=>{
 expect(judgeUsageHistory([evaluation('a',undefined)],['visual']).totalTokens).toBeNull()
 expect(judgeUsageHistory([evaluation('a',0)],['visual']).totalTokens).toBe(0)
 expect(judgeUsageHistory([evaluation('a',12)],['visual'],true)).toMatchObject({knownObservedTokens:12,totalTokens:null,inFlight:true})
 expect(judgeUsageHistory([{id:'legacy',report:{}}],['visual'])).toMatchObject({uninstrumentedRules:1,totalTokens:null})
 expect(judgeUsageHistory([],null)).toMatchObject({totalTokens:null,accountingComplete:false})
 expect(judgeUsageHistory([{id:'plain',report:{records:[]}}],[])).toMatchObject({httpAttemptsObserved:0,totalTokens:0,accountingComplete:true,knownObservedTokens:null})
})
test('非法/过大Token不产生虚假总量，失败HTTP不能当0费用',()=>{
 for(const value of [-1,1.5,'9',Number.MAX_SAFE_INTEGER+1])expect(judgeUsageHistory([evaluation('a',value)],['visual']).totalTokens).toBeNull()
 expect(judgeUsageHistory([evaluation('a',Number.MAX_SAFE_INTEGER),evaluation('b',1)],['visual']).totalTokens).toBeNull()
})
