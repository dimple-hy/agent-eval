import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {inventoryReplenishmentEvaluator} from '@octoagent-eval/evaluator'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {inventorySamples} from './inventory-replenishment-fixtures'
const root=resolve(import.meta.dir,'..'),loaded=loadTaskFile(join(root,'benchmarks/dev/insight-inventory-replenishment.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded)
const parent=join(root,'data/goal-acceptance/CP-039/objective');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');const results:Array<{sample:string;key:string;expected:string;matched:boolean;outputSha256:string|null;evaluation:Awaited<ReturnType<typeof inventoryReplenishmentEvaluator.evaluate>>}>=[]
for(const sample of [...inventorySamples(),{name:'missing_output',text:undefined,expected:'failed'}]){
 const bytes=sample.text===undefined?undefined:Buffer.from(sample.text),path='analysis/replenishment.json'
 const artifacts:Artifact[]=bytes?[{id:sample.name,trialId:'fixture',path,kind:'generated',phase:'final',isFinal:true,sha256:hash(bytes),size:bytes.length} as Artifact]:[]
 const input:EvaluatorInput={task:loaded.task,trial:{id:'fixture'} as EvaluatorInput['trial'],criterion:loaded.task.evaluators[0],trace:[],artifacts,readArtifact:async p=>p===path?bytes??null:loaded.attachments.find(a=>a.asset.path===p)?.content??null}
 const evaluation=await inventoryReplenishmentEvaluator.evaluate(input),matched=evaluation.status===sample.expected;assert(matched,sample.name)
 if(bytes)writeFileSync(join(output,sample.name+'.json'),bytes)
 results.push({sample:sample.name,key:loaded.task.evaluators[0]!.key,expected:sample.expected,matched,outputSha256:bytes?hash(bytes):null,evaluation})
}
const uncoveredRules=loaded.task.evaluators.filter(r=>r.isRequired&&!results.some(x=>x.key===r.key&&x.expected==='failed'&&x.matched)).map(r=>r.key);assert.deepEqual(uncoveredRules,[])
writeFileSync(join(output,'summary.json'),JSON.stringify({source:'offline-objective-fixtures',status:'passed',taskId:loaded.task.id,version:loaded.task.version,definitionHash:taskFixtureDefinitionHash(loaded.task),inputHashes:loaded.task.attachments.map(a=>({path:a.path,sha256:a.sha256})),evaluatorVersions:{[inventoryReplenishmentEvaluator.id]:inventoryReplenishmentEvaluator.version},uncoveredRules,results,limitations:['Controlled fixtures, not real Agent output or publication','No Judge or human review claimed']},null,2));console.log(output+'\n'+results.length+' objective evaluations matched')
