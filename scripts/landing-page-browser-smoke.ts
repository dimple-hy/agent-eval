import assert from 'node:assert/strict'
import {parseArgs} from 'node:util'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {createBuiltinRegistry,createStubJudgeClient,probeBrowser} from '@octoagent-eval/evaluator'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {landingCases} from './landing-page-fixtures'
const {values}=parseArgs({options:{output:{type:'string'},'historical-real':{type:'string'}}});const root=resolve(import.meta.dir,'..'),output=resolve(values.output??join(root,'data/goal-acceptance/CP-074/browser'));mkdirSync(output,{recursive:true})
const loaded=loadTaskFile(join(root,'benchmarks/dev/design-DESIGN-L2-002.yaml'),{taskSetId:'dev',assetRoot:join(root,'benchmarks')}).loaded;assert(loaded);assert.equal(loaded.task.version,3)
assert((await probeBrowser()).ok,'Chrome unavailable')
const registry=createBuiltinRegistry({judge:createStubJudgeClient('skip')}),rules=loaded.task.evaluators.filter(r=>!['vlm-judge','trace-metric'].includes(r.evaluatorId)),results:any[]=[]
const samples=[...landingCases,...(values['historical-real']?[{name:'historical-real-v2-artifact',html:readFileSync(resolve(values['historical-real']),'utf8'),failed:[] as string[]}]:[])]
for(const sample of samples){writeFileSync(join(output,sample.name+'.html'),sample.html)
 for(const criterion of rules){const sha256=createHash('sha256').update(sample.html).digest('hex'),expected=sample.failed.includes(criterion.key)||sample.name==='missing'?'failed':'passed'
 const input:EvaluatorInput={task:loaded.task,criterion,trial:{id:'fixture'} as any,trace:[],artifacts:sample.html?[{id:'html',trialId:'fixture',path:'index.html',sha256,size:Buffer.byteLength(sample.html),kind:'generated',phase:'final',isFinal:true} as Artifact]:[],readArtifact:async path=>path==='index.html'&&sample.html?Buffer.from(sample.html):null,saveEvidence:async(name,b)=>{const file=sample.name+'-'+criterion.key+'-'+name;writeFileSync(join(output,file),b);return file}}
 const evaluation=await registry.get(criterion.evaluatorId).evaluate(input);results.push({sample:sample.name,key:criterion.key,expected,matched:evaluation.status===expected,sha256,evaluatorVersion:registry.get(criterion.evaluatorId).version,evaluation})
 }}
const uncoveredRules=rules.filter(r=>r.isRequired&&!results.some(x=>x.key===r.key&&x.expected==='failed'&&x.matched)).map(r=>r.key),passed=results.every(x=>x.matched)&&!uncoveredRules.length
writeFileSync(join(output,'summary.json'),JSON.stringify({source:'real-browser-controlled-fixtures',status:passed?'passed':'failed',taskId:loaded.task.id,version:loaded.task.version,definitionHash:taskFixtureDefinitionHash(loaded.task),inputHashes:loaded.task.attachments,uncoveredRules,results,notRun:[],limitations:['Controlled fixture, not real Agent output','Explicit visual conformance is not a beauty score','Historical v2 artifact is not a formal v3 Agent trial','No Judge calibration or business publication claimed']},null,2));console.log(JSON.stringify({status:passed?'passed':'failed',evaluations:results.length,uncoveredRules,failed:results.filter(x=>!x.matched).map(x=>({sample:x.sample,key:x.key,actual:x.evaluation.status})),output}));if(!passed)process.exitCode=1
