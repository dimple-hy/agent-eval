const tokens=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const sum=(ns:number[]):number|null=>{const n=ns.reduce((a,b)=>a+b,0);return Number.isSafeInteger(n)?n:null}
export function judgeUsageHistory(history:Array<{id:string;report:unknown}>,expectedKeys:string[]|null,inFlight=false){
 const expected=expectedKeys??[]
 let uninstrumentedRules=expectedKeys===null?1:0,judgeRules=0
 const calls:Array<{evaluationRunId:string;ruleKey:string;clientAttempt:string;httpStatus:number|null;totalTokens:number|null;providerResponseId:string|null;responseRef:string|null}>=[]
 for(const row of history){const records=Array.isArray((row.report as any)?.records)?(row.report as any).records:[],found=new Set<string>()
  for(const record of records){if(!['vlm-judge','screenshot-judge'].includes(record.evaluation?.evaluatorId)&&!expected.includes(record.key))continue
   found.add(record.key);judgeRules++;const logs=(record.evidence??[]).filter((e:any)=>e.type==='log'&&/^judge-call:\d+$/.test(e.ref)&&e.content?.source==='client-http-observation')
   if(!logs.length)uninstrumentedRules++
   for(const e of logs){const c=e.content;calls.push({evaluationRunId:row.id,ruleKey:record.key,clientAttempt:e.ref,httpStatus:tokens(c.httpStatus)?c.httpStatus:null,totalTokens:tokens(c.totalTokens)?c.totalTokens:null,providerResponseId:typeof c.providerResponseId==='string'?c.providerResponseId:null,responseRef:typeof c.responseRef==='string'?c.responseRef:null})}
  }
  uninstrumentedRules+=expected.filter(key=>!found.has(key)).length
 }
 const known=calls.flatMap(c=>c.totalTokens===null?[]:[c.totalTokens]),unknownUsageAttempts=calls.filter(c=>c.totalTokens===null).length,knownObservedTokens=known.length?sum(known):null,accountingComplete=uninstrumentedRules===0&&unknownUsageAttempts===0&&!inFlight&&sum(known)!==null
 return {scope:'all-persisted-evaluation-history' as const,evaluations:history.length,judgeRules,httpAttemptsObserved:calls.length,uninstrumentedRules,unknownUsageAttempts,inFlight,accountingComplete,knownObservedTokens,totalTokens:accountingComplete?sum(known):null,calls,monetaryCost:null}
}
export type JudgeUsageHistory=ReturnType<typeof judgeUsageHistory>
