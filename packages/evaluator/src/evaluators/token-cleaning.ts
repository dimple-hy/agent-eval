import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
import {indexRecordRows} from './json-records-match'
const paramsSchema=z.object({path:z.string().min(1),reference:z.string().min(1),mode:z.enum(['records','report'])})
const rowsSchema=z.object({records:z.array(z.record(z.unknown()))})
const fields=['id','name','team','tokens','month'] as const

/** Public contract: first ID wins, then repair retained rows; never supplied as an answer attachment. */
export function deriveCleanTokens(rows:Record<string,unknown>[]) {
 const seen=new Set<string>(),records:Record<string,unknown>[]=[]
 let duplicatesRemoved=0,fixed=0
 if(!rows.length)throw new Error('Empty reference')
 for(const row of rows){
  const id=row.id
  if(!(typeof id==='string'&&id.trim() || typeof id==='number'&&Number.isFinite(id)))throw new Error('Invalid reference ID')
  const key=JSON.stringify([typeof id,id])
  if(seen.has(key)){duplicatesRemoved++;continue}seen.add(key)
  if(typeof row.name!=='string'||!row.name.trim()||typeof row.month!=='string'||!row.month.trim())throw new Error('Unrepairable reference identity fields')
  let team=row.team,tokens=row.tokens
  if(typeof team!=='string'||!team.trim()){team='未分配';fixed++}
  if(typeof tokens!=='number'||!Number.isFinite(tokens)||tokens<0){tokens=0;fixed++}
  records.push({id,name:row.name,team,tokens,month:row.month})
 }
 return {records,report:{total:records.length,duplicatesRemoved,fixed,remainingInvalid:0}}
}

export const tokenCleaningEvaluator:Evaluator={id:'token-cleaning-check',version:'1.0.0',async evaluate(input){
 const parsed=paramsSchema.safeParse(input.criterion?.params)
 if(!parsed.success)return skipped('token-cleaning-check 参数无效')
 const params=parsed.data,asset=input.task.attachments.find(a=>a.path===params.reference)
 if(!asset||!input.readArtifact)return skipped('清洗校验缺少冻结参考附件或读取能力')
 const bytes=await input.readArtifact(params.reference)
 if(!bytes)return skipped('清洗参考附件不可读取')
 const sourceHash=createHash('sha256').update(bytes).digest('hex')
 if(sourceHash!==asset.sha256)return skipped('清洗参考附件hash与冻结版本不符')
 let expected:ReturnType<typeof deriveCleanTokens>
 try{expected=deriveCleanTokens(rowsSchema.parse(JSON.parse(new TextDecoder().decode(bytes))).records)}catch{return skipped('清洗参考附件无效，不能推断正确结果')}
 const result=(ok:boolean,details:unknown)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:params.path,content:{reference:params.reference,referenceSha256:sourceHash,contract:'first-id-then-repair-v1',mode:params.mode,details}}])
 const output=await readArtifactText(input,params.path)
 if(!output.artifact)return result(false,{error:'输出产物缺失'})
 if(output.text===undefined)return skipped('清洗输出内容不可读取')
 let data:unknown
 try{data=JSON.parse(output.text)}catch{return result(false,{error:'输出不是有效JSON'})}
 if(params.mode==='report'){
  if(!data||typeof data!=='object'||Array.isArray(data))return result(false,{error:'报告必须为对象'})
  const mismatched=Object.entries(expected.report).filter(([key,value])=>!Object.hasOwn(data!,key)||!isDeepStrictEqual((data as Record<string,unknown>)[key],value)).map(([key])=>key)
  return result(!mismatched.length,{expected:expected.report,mismatchedFields:mismatched})
 }
 const rows=rowsSchema.safeParse(data)
 if(!rows.success)return result(false,{error:'输出不是有效records对象'})
 const actual=indexRecordRows(rows.data.records,'id'),wanted=indexRecordRows(expected.records,'id')
 const missing=[...wanted.map.keys()].filter(key=>!actual.map.has(key)),extra=[...actual.map.keys()].filter(key=>!wanted.map.has(key))
 let mismatches=0
 for(const [key,row] of actual.map){const target=wanted.map.get(key);if(target)for(const field of fields)if(!Object.hasOwn(row,field)||!isDeepStrictEqual(row[field],target[field]))mismatches++}
 return result(!actual.invalidKeys&&!actual.duplicates&&!missing.length&&!extra.length&&!mismatches,{expectedCount:expected.records.length,actualCount:rows.data.records.length,invalidKeys:actual.invalidKeys,duplicates:actual.duplicates,missingCount:missing.length,extraCount:extra.length,mismatchCount:mismatches})
}}
