import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const params=z.object({path:z.string().min(1),reference:z.string().min(1)})
/** Exact deterministic checks. Derivers consume only the hash-verified frozen input, never candidate data. */
export function frozenJsonEvaluator(id:string,contract:string,derive:(value:unknown)=>unknown):Evaluator{return {id,version:'1.0.0',async evaluate(input){
 const p=params.safeParse(input.criterion?.params);if(!p.success)return skipped('确定性业务评价参数无效')
 const {path,reference}=p.data,asset=input.task.attachments.find(a=>a.path===reference);if(!asset||!input.readArtifact)return skipped('缺少冻结业务输入或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('冻结业务输入不可读');const sha256=createHash('sha256').update(bytes).digest('hex');if(sha256!==asset.sha256)return skipped('冻结业务输入hash不符')
 let expected:unknown;try{expected=derive(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结业务输入或业务计算无效')}
 const result=(ok:boolean,detail:string)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:sha256,contract,detail}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,'交付产物缺失');if(output.text===undefined)return skipped('业务交付产物不可读')
 let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,'交付产物不是有效JSON')}
 return result(isDeepStrictEqual(actual,expected),'完整记录、顺序、字段、类型与汇总精确比较')
}}}
export const natural=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
export const identifier=z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
export const dateOnly=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s)
export function safeInteger(n:bigint):number{const v=Number(n);if(!Number.isSafeInteger(v)||BigInt(v)!==n)throw Error('Business arithmetic exceeds safe JSON integer');return v}
export function halfUp(n:bigint,d:bigint):bigint{if(n<0n||d<=0n)throw Error('Invalid nonnegative ratio');return (2n*n+d)/(2n*d)}
export function orderedId(a:{id:string},b:{id:string}){return a.id<b.id?-1:a.id>b.id?1:0}
export function uniqueIds(rows:Array<{id:string}>){if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Duplicate business identity')}
export function sumIntegers(rows:number[]){return safeInteger(rows.reduce((a,n)=>a+BigInt(n),0n))}
