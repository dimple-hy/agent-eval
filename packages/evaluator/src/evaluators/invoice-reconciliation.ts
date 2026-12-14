import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s)
const cents=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const sourceSchema=z.object({asOf:date,invoices:z.array(z.object({id:z.string().min(1),customer:z.string().min(1),due:date,amountCents:cents})).min(1),payments:z.array(z.object({id:z.string().min(1),invoiceId:z.string().min(1),amountCents:cents,status:z.enum(['posted','void'])}))})
const paramsSchema=z.object({path:z.string().min(1),reference:z.string().min(1)})
const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Unsafe money sum');return n}
export function deriveInvoiceReconciliation(value:unknown){
 const data=sourceSchema.parse(value),ids=new Set<string>(),payments=new Set<string>(),paid=new Map<string,number>()
 for(const row of data.invoices){if(ids.has(row.id))throw Error('Duplicate invoice');ids.add(row.id)}
 for(const row of data.payments){
  if(payments.has(row.id)||!ids.has(row.invoiceId))throw Error('Duplicate or orphan payment');payments.add(row.id)
  if(row.status==='posted')paid.set(row.invoiceId,safe((paid.get(row.invoiceId)??0)+row.amountCents))
 }
 const records=data.invoices.map(row=>{const paidCents=paid.get(row.id)??0,outstandingCents=Math.max(0,row.amountCents-paidCents),creditCents=Math.max(0,paidCents-row.amountCents)
  return {id:row.id,customer:row.customer,amountCents:row.amountCents,paidCents,outstandingCents,creditCents,overdue:outstandingCents>0&&row.due<data.asOf}
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
 const sum=(field:'amountCents'|'paidCents'|'outstandingCents'|'creditCents')=>records.reduce((n,row)=>safe(n+row[field]),0)
 return {asOf:data.asOf,records,summary:{invoiceCount:records.length,totalInvoicedCents:sum('amountCents'),totalPaidCents:sum('paidCents'),totalOutstandingCents:sum('outstandingCents'),totalCreditCents:sum('creditCents'),overdueCount:records.filter(r=>r.overdue).length,overdueCents:records.filter(r=>r.overdue).reduce((n,r)=>safe(n+r.outstandingCents),0)}}
}
export const invoiceReconciliationEvaluator:Evaluator={id:'invoice-reconciliation-check',version:'1.0.0',async evaluate(input){
 const parsed=paramsSchema.safeParse(input.criterion?.params);if(!parsed.success)return skipped('对账参数无效')
 const {path,reference}=parsed.data,asset=input.task.attachments.find(a=>a.path===reference)
 if(!asset||!input.readArtifact)return skipped('缺少冻结对账输入或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('对账输入不可读')
 const hash=createHash('sha256').update(bytes).digest('hex');if(hash!==asset.sha256)return skipped('对账输入hash不符')
 let expected:ReturnType<typeof deriveInvoiceReconciliation>
 try{expected=deriveInvoiceReconciliation(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结对账输入无效')}
 const result=(ok:boolean,details:unknown)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:hash,contract:'invoice-reconciliation-cents-v1',details}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,{error:'缺少对账输出'});if(output.text===undefined)return skipped('对账输出不可读')
 let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,{error:'无效JSON'})}
 return result(isDeepStrictEqual(actual,expected),{exactMatch:isDeepStrictEqual(actual,expected),expectedInvoiceCount:expected.records.length})
}}
