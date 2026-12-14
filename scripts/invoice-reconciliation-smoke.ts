import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {invoiceReconciliationEvaluator} from '@octoagent-eval/evaluator'
import type {EvaluatorInput,Artifact} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const root=resolve(import.meta.dir,'..'),loaded=loadTaskFile(join(root,'benchmarks/dev/insight-invoice-reconciliation.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded)
// Independently hand-calculated fixture; never shipped as an Agent attachment.
const good={asOf:'2027-03-01',records:[
 ['INV-A','北辰工作室',25000,12500,12500,0,true],['INV-B','北辰工作室',4999,4999,0,0,false],['INV-C','青禾书店',10001,1,10000,0,false],['INV-D','远山设计',12000,12500,0,500,false],['INV-E','晚晴咖啡',8000,0,8000,0,false],['INV-F','零额测试客户',0,0,0,0,false],
].map(([id,customer,amountCents,paidCents,outstandingCents,creditCents,overdue])=>({id,customer,amountCents,paidCents,outstandingCents,creditCents,overdue})),summary:{invoiceCount:6,totalInvoicedCents:60000,totalPaidCents:30000,totalOutstandingCents:30500,totalCreditCents:500,overdueCount:1,overdueCents:12500}}
const samples:Array<{name:string;value?:unknown;status:string}>=[{name:'good',value:good,status:'passed'}]
for(const [name,change] of Object.entries<(x:any)=>void>({void_counted:(x:any)=>x.records[0].paidCents=27500,due_today_overdue:(x:any)=>x.records[2].overdue=true,negative_balance:(x:any)=>x.records[3].outstandingCents=-500,wrong_type:(x:any)=>x.records[0].paidCents='12500',same_total_wrong_allocation:(x:any)=>{x.records[0].paidCents++;x.records[1].paidCents--},wrong_summary:(x:any)=>x.summary.totalOutstandingCents=30000,missing_zero_invoice:(x:any)=>x.records.pop(),unsorted:(x:any)=>x.records.reverse()})){const value=structuredClone(good);change(value);samples.push({name,value,status:'failed'})}
samples.push({name:'missing_output',status:'failed'})
const parent=join(root,'data/goal-acceptance/CP-028/objective');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex'),results=[]
for(const sample of samples){
 const bytes=sample.value===undefined?undefined:Buffer.from(JSON.stringify(sample.value,null,2)),path='analysis/reconciliation.json',artifacts:Artifact[]=bytes?[{id:sample.name,trialId:'fixture',path,kind:'generated',phase:'final',isFinal:true,sha256:hash(bytes),size:bytes.length} as Artifact]:[]
 const input:EvaluatorInput={task:loaded.task,trial:{id:'fixture'} as EvaluatorInput['trial'],criterion:loaded.task.evaluators[0],trace:[],artifacts,readArtifact:async p=>p===path?(bytes??null):loaded.attachments.find(a=>a.asset.path===p)?.content??null}
 const result=await invoiceReconciliationEvaluator.evaluate(input);assert.equal(result.status,sample.status,sample.name)
 if(bytes)writeFileSync(join(output,sample.name+'.json'),bytes)
 results.push({sample:sample.name,expectedStatus:sample.status,actualStatus:result.status,outputSha256:bytes?hash(bytes):null,result})
}
writeFileSync(join(output,'summary.json'),JSON.stringify({source:'controlled-objective-fixtures-not-agent-output',taskId:loaded.task.id,version:loaded.task.version,definitionHash:taskFixtureDefinitionHash(loaded.task),evaluator:{id:invoiceReconciliationEvaluator.id,version:invoiceReconciliationEvaluator.version},results,status:'passed',limitations:['Not a real Agent execution or business publication','No Judge or human annotation claims']},null,2));console.log(output+'\n'+results.length+' objective evaluations matched')
