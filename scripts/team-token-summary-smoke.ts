import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {createBuiltinRegistry,createStubJudgeClient} from '@octoagent-eval/evaluator'
import type {Artifact} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {teamTokenSamples} from './team-token-summary-fixtures'
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-068/objective');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),loaded=loadTaskFile(join(root,'benchmarks/dev/insight-INSIGHT-L3-001.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded!;assert(loaded);const {task}=loaded,registry=createBuiltinRegistry({judge:createStubJudgeClient('skip')}),hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex'),results:any[]=[]
for(const s of [...teamTokenSamples(),{name:'missing-output',text:undefined,expected:'failed'}]){const bytes=s.text===undefined?undefined:Buffer.from(s.text),path='analysis/data.json',artifacts:Artifact[]=bytes?[{id:'fixture',trialId:'fixture',kind:'generated',source:'generated',phase:'final',isFinal:true,mime:'application/json',path,sha256:hash(bytes),size:bytes.length}]:[];if(bytes)writeFileSync(join(output,s.name+'.json'),bytes)
 for(const criterion of task.evaluators){const evaluation=await registry.get(criterion.evaluatorId).evaluate({task,trial:{id:'fixture'} as any,criterion,trace:[],artifacts,readArtifact:async p=>p===path?bytes??null:loaded.attachments.find(a=>a.asset.path===p)?.content??null,saveEvidence:async(name,bytes)=>{const digest=hash(Buffer.from(bytes));writeFileSync(join(output,digest),bytes);return digest}});results.push({sample:s.name,key:criterion.key,expected:s.expected,evaluation,matched:evaluation.status===s.expected,outputSha256:bytes?hash(bytes):null});assert.equal(evaluation.status,s.expected,s.name)}}
const summary={source:'offline-objective-fixtures',taskId:task.id,version:task.version,definitionHash:taskFixtureDefinitionHash(task),status:'passed',inputHashes:task.attachments,uncoveredRules:[],modelCalls:0,results};writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log(output+'\n'+JSON.stringify({status:'passed',evaluations:results.length,modelCalls:0}))
