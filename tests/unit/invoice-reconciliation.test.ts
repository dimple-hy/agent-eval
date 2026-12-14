import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveInvoiceReconciliation,invoiceReconciliationEvaluator} from '@octoagent-eval/evaluator'
const source=JSON.parse(readFileSync(join(import.meta.dir,'../../benchmarks/assets/invoice-reconciliation-v1.json'),'utf8'))
const expected={asOf:'2027-03-01',records:[
 {id:'INV-A',customer:'北辰工作室',amountCents:25000,paidCents:12500,outstandingCents:12500,creditCents:0,overdue:true},
 {id:'INV-B',customer:'北辰工作室',amountCents:4999,paidCents:4999,outstandingCents:0,creditCents:0,overdue:false},
 {id:'INV-C',customer:'青禾书店',amountCents:10001,paidCents:1,outstandingCents:10000,creditCents:0,overdue:false},
 {id:'INV-D',customer:'远山设计',amountCents:12000,paidCents:12500,outstandingCents:0,creditCents:500,overdue:false},
 {id:'INV-E',customer:'晚晴咖啡',amountCents:8000,paidCents:0,outstandingCents:8000,creditCents:0,overdue:false},
 {id:'INV-F',customer:'零额测试客户',amountCents:0,paidCents:0,outstandingCents:0,creditCents:0,overdue:false},
],summary:{invoiceCount:6,totalInvoicedCents:60000,totalPaidCents:30000,totalOutstandingCents:30500,totalCreditCents:500,overdueCount:1,overdueCents:12500}}
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function input(value:unknown):EvaluatorInput{const ref=Buffer.from(JSON.stringify(source)),out=Buffer.from(JSON.stringify(value));return {task:{attachments:[{path:'source.json',sha256:hash(ref),size:ref.length}]} as EvaluatorInput['task'],trial:{id:'TEST'} as EvaluatorInput['trial'],trace:[],criterion:{key:'exact',name:'exact',evaluatorId:'invoice-reconciliation-check',weight:1,isRequired:true,params:{path:'out.json',reference:'source.json'}},artifacts:[{id:'out',trialId:'TEST',path:'out.json',kind:'generated',phase:'final',isFinal:true,sha256:hash(out),size:out.length} as Artifact],readArtifact:async p=>p==='source.json'?ref:p==='out.json'?out:null}}
test('手算账本覆盖分金额、作废、部分/超付、同客户、零额和截止日边界',()=>expect(deriveInvoiceReconciliation(source)).toEqual(expected))
test('坏输出逐项拒绝，不被相同总额、自报或数值字符串蒙混',async()=>{
 expect((await invoiceReconciliationEvaluator.evaluate(input(expected))).status).toBe('passed')
 const changes=[(x:any)=>x.records[0].paidCents=27500,(x:any)=>x.records[2].overdue=true,(x:any)=>x.records[3].outstandingCents=-500,(x:any)=>x.records[0].paidCents='12500',(x:any)=>x.records.reverse(),(x:any)=>x.records.pop(),(x:any)=>x.summary.totalOutstandingCents=30000,(x:any)=>{x.records[0].paidCents++;x.records[1].paidCents--},(x:any)=>x.extra='invented']
 for(const change of changes){const copy=structuredClone(expected);change(copy);expect((await invoiceReconciliationEvaluator.evaluate(input(copy))).status).toBe('failed')}
})
test('参考损坏不归咎Agent，缺输出失败，不可读输出缺证据',async()=>{
 const bad=input(expected);bad.task.attachments[0]!.sha256='0'.repeat(64);expect((await invoiceReconciliationEvaluator.evaluate(bad)).status).toBe('skipped')
 const missing=input(expected);missing.artifacts=[];expect((await invoiceReconciliationEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(expected),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='out.json'?null:read(p);expect((await invoiceReconciliationEvaluator.evaluate(unreadable)).status).toBe('skipped')
})
test('无效日期、重复ID、孤立付款和溢出参考均拒绝推导',()=>{
 const changes=[(x:any)=>x.asOf='2027-02-30',(x:any)=>x.invoices.push(x.invoices[0]),(x:any)=>x.payments.push(x.payments[0]),(x:any)=>x.payments[0].invoiceId='unknown',(x:any)=>x.payments[0].amountCents=1.5,(x:any)=>{x.invoices[0].amountCents=Number.MAX_SAFE_INTEGER;x.invoices[1].amountCents=Number.MAX_SAFE_INTEGER}]
 for(const change of changes){const copy=structuredClone(source);change(copy);expect(()=>deriveInvoiceReconciliation(copy)).toThrow()}
})
