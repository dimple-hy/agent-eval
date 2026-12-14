import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {createBuiltinRegistry,createStubJudgeClient} from '@octoagent-eval/evaluator'
import type {Artifact} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {cohortSamples,type CohortKind} from './business-cohort-fixtures'
export const businessCohort=[
 {kind:'proration',id:'INSIGHT-PRORATE-001',file:'insight-subscription-proration'},
 {kind:'tiered',id:'INSIGHT-TIERED-BILLING-001',file:'insight-tiered-billing'},
 {kind:'quota',id:'MAKE-QUOTA-001',file:'make-quota-allocation'},
 {kind:'sla',id:'MAKE-SLA-001',file:'make-business-sla'},
] as const
// Entry guard keeps the cohort metadata import free of writes or evaluation side effects.
if(import.meta.main){
 const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-076/objective');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),sha=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex'),registry=createBuiltinRegistry({judge:createStubJudgeClient('skip')}),tasks:any[]=[]
 for(const spec of businessCohort){const loaded=loadTaskFile(join(root,'benchmarks/dev/'+spec.file+'.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded);assert.equal(loaded.task.id,spec.id);const folder=join(output,spec.kind);mkdirSync(folder);const results:any[]=[]
 for(const sample of [...cohortSamples(spec.kind as CohortKind),{name:'missing-output',text:undefined,expected:'failed'}]){const bytes=sample.text===undefined?undefined:Buffer.from(sample.text),path='analysis/result.json',artifacts:Artifact[]=bytes?[{id:'fixture',trialId:'fixture',path,kind:'generated',source:'generated',phase:'final',isFinal:true,mime:'application/json',sha256:sha(bytes),size:bytes.length}]:[];if(bytes)writeFileSync(join(folder,sample.name+'.json'),bytes)
 for(const criterion of loaded.task.evaluators){const evaluation=await registry.get(criterion.evaluatorId).evaluate({task:loaded.task,trial:{id:'TEST ONLY fixture'} as any,criterion,trace:[],artifacts,readArtifact:async p=>p===path?bytes??null:loaded.attachments.find(a=>a.asset.path===p)?.content??null});const expected=sample.expected;results.push({sample:sample.name,key:criterion.key,expected,matched:evaluation.status===expected,evaluatorVersion:registry.get(criterion.evaluatorId).version,evaluation,outputSha256:bytes?sha(bytes):null});assert.equal(evaluation.status,expected,spec.kind+'/'+sample.name)}}
 const summary={source:'offline-objective-fixtures',taskId:loaded.task.id,version:1,definitionHash:taskFixtureDefinitionHash(loaded.task),inputHashes:loaded.task.attachments,status:'passed',uncoveredRules:[],modelCalls:0,results};const file=join(folder,'summary.json');writeFileSync(file,JSON.stringify(summary,null,2));tasks.push({taskId:spec.id,kind:spec.kind,path:file,sha256:sha(Buffer.from(JSON.stringify(summary,null,2))),evaluations:results.length});console.log(spec.id+': '+results.length+' controlled evaluations matched')}
 writeFileSync(join(output,'summary.json'),JSON.stringify({source:'internal-business-cohort-objective',status:'passed',modelCalls:0,tasks,totalEvaluations:tasks.reduce((n,t)=>n+t.evaluations,0)},null,2));console.log(output)
}
