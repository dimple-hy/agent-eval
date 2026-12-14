import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const schema=z.object({previousMonth:month,currentMonth:month,records:z.array(z.object({id:z.string().min(1),team:z.string().min(1),month,tokens:count})).min(1)})
const params=z.object({path:z.string().min(1),reference:z.string().min(1)})
const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Unsafe token arithmetic');return n}
/** Basis points, nearest integer with exact half ties away from zero; zero base stays unknown. */
export function tokenGrowthBasisPoints(current:number,previous:number):number|null{
 if(!Number.isSafeInteger(current)||current<0||!Number.isSafeInteger(previous)||previous<0)throw Error('Invalid token totals')
 if(previous===0)return null
 const n=(BigInt(current)-BigInt(previous))*10000n,d=BigInt(previous),m=n<0n?-n:n,rounded=(m+d/2n)/d,answer=Number(n<0n?-rounded:rounded);return safe(answer)
}
export function deriveTeamTokenSummary(value:unknown){
 const source=schema.parse(value);if(source.previousMonth>=source.currentMonth)throw Error('Invalid month order')
 const teams=new Map<string,{previousTokens:number;currentTokens:number;previousEmployees:Set<string>;currentEmployees:Set<string>}>(),seen=new Set<string>(),people={previous:new Set<string>(),current:new Set<string>()}
 for(const r of source.records){if(r.month!==source.previousMonth&&r.month!==source.currentMonth)throw Error('Unexpected input month');const key=JSON.stringify([r.id,r.month]);if(seen.has(key))throw Error('Duplicate employee-month');seen.add(key)
 const team=teams.get(r.team)??{previousTokens:0,currentTokens:0,previousEmployees:new Set<string>(),currentEmployees:new Set<string>()},period=r.month===source.currentMonth?'current':'previous';team[`${period}Tokens`]=safe(team[`${period}Tokens`]+r.tokens);team[`${period}Employees`].add(r.id);people[period].add(r.id);teams.set(r.team,team)}
 const records=[...teams].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([team,r])=>({team,previousTokens:r.previousTokens,currentTokens:r.currentTokens,previousEmployees:r.previousEmployees.size,currentEmployees:r.currentEmployees.size,growthBasisPoints:tokenGrowthBasisPoints(r.currentTokens,r.previousTokens)}))
 const totalPreviousTokens=records.reduce((n,r)=>safe(n+r.previousTokens),0),totalCurrentTokens=records.reduce((n,r)=>safe(n+r.currentTokens),0)
 const ranking=[...records].sort((a,b)=>a.currentTokens===b.currentTokens?(a.team<b.team?-1:a.team>b.team?1:0):a.currentTokens>b.currentTokens?-1:1).map(r=>r.team)
 return {previousMonth:source.previousMonth,currentMonth:source.currentMonth,records,ranking,summary:{teamCount:records.length,totalPreviousTokens,totalCurrentTokens,previousEmployees:people.previous.size,currentEmployees:people.current.size,growthBasisPoints:tokenGrowthBasisPoints(totalCurrentTokens,totalPreviousTokens)}}
}
export const teamTokenSummaryEvaluator:Evaluator={id:'team-token-summary-check',version:'1.0.0',async evaluate(input){
 const p=params.safeParse(input.criterion?.params);if(!p.success)return skipped('团队汇总参数无效')
 const {path,reference}=p.data,asset=input.task.attachments.find(a=>a.path===reference);if(!asset||!input.readArtifact)return skipped('缺少冻结团队输入或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('团队输入不可读');const hash=createHash('sha256').update(bytes).digest('hex');if(hash!==asset.sha256)return skipped('团队输入hash不符')
 let expected:ReturnType<typeof deriveTeamTokenSummary>;try{expected=deriveTeamTokenSummary(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结团队输入无效')}
 const result=(ok:boolean,detail:string)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:hash,contract:'team-month-growth-basis-points-v1',detail}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,'结果缺失');if(output.text===undefined)return skipped('团队结果不可读')
 let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,'结果不是有效JSON')}
 return result(isDeepStrictEqual(actual,expected),'完整团队、月汇总、人员数、排名和环比精确比较')
}}
