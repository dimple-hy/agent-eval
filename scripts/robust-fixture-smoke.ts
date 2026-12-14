import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'
import {loadTasksInDir} from '@octoagent-eval/task-schema'
import {createBuiltinRegistry,createStubJudgeClient} from '@octoagent-eval/evaluator'
import type {Artifact,EvaluatorInput,EvaluationResult} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
const {values}=parseArgs({options:{output:{type:'string'}}}),root=resolve(import.meta.dir,'../benchmarks')
const {loaded,errors}=loadTasksInDir(root,{assetRoot:root});assert.deepEqual(errors,[])
const fixture=loaded.find(item=>item.task.id==='ROBUST-L3-001'&&item.task.version===3);assert(fixture)
const source=JSON.parse(new TextDecoder().decode(fixture.attachments[0]!.content)) as {records:Array<Record<string,unknown>>}
// Independent fixture construction; unit tests also pin a separate handwritten repair example.
const first=source.records.filter((row,index,all)=>all.findIndex(other=>other.id===row.id)===index)
const cleaned=first.map(row=>({...row,team:typeof row.team==='string'&&row.team.trim()?row.team:'未分配',tokens:typeof row.tokens==='number'&&Number.isFinite(row.tokens)&&row.tokens>=0?row.tokens:0}))
const fixed=first.reduce((count,row,index)=>count+Number(row.team!==cleaned[index]!.team)+Number(row.tokens!==cleaned[index]!.tokens),0)
const stats={total:cleaned.length,duplicatesRemoved:source.records.length-first.length,fixed,remainingInvalid:0}
assert.deepEqual(stats,{total:32,duplicatesRemoved:1,fixed:5,remainingInvalid:0})
const report={...stats,problems:['缺少team','负数tokens','非数字tokens','重复id'],method:'先保留各id首条，再将异常字段修复；保留原始身份和月份。'}
const data='analysis/data.json',reportPath='analysis/report.json'
const good={[data]:JSON.stringify({records:cleaned}),[reportPath]:JSON.stringify(report)}
const files=(rows:unknown[])=>({...good,[data]:JSON.stringify({records:rows})})
const cases=[
 {name:'objective-good',files:good,failed:[]},
 {name:'wrong-later-value-same-count',files:files(cleaned.map((row,index)=>index===10?{...row,tokens:-1}:row)),failed:['cleaned_records_exact']},
 {name:'invented-later-identity',files:files(cleaned.map((row,index)=>index===10?{...row,id:'invented'}:row)),failed:['cleaned_records_exact']},
 {name:'duplicate-same-count',files:files(cleaned.map((row,index)=>index===10?cleaned[11]:row)),failed:['cleaned_records_exact']},
 {name:'lie-fixed-count',files:{...good,[reportPath]:JSON.stringify({...report,fixed:999})},failed:['report_statistics_exact']},
 {name:'string-zero',files:{...good,[reportPath]:JSON.stringify({...report,remainingInvalid:'0'})},failed:['report_statistics_exact']},
 {name:'missing-data',files:{[reportPath]:good[reportPath]!},failed:['cleaned_records_exact','dedup_count','fields_present','manifest_complete']},
 {name:'missing-report',files:{[data]:good[data]!},failed:['report_statistics_exact','report_is_clean','report_total_matches','manifest_complete']},
]
const output=resolve(values.output??join(import.meta.dir,'../data/goal-acceptance/CP-017/robust-fixtures'));mkdirSync(output,{recursive:true})
const registry=createBuiltinRegistry({judge:createStubJudgeClient('skip')}),rules=fixture.task.evaluators.filter(r=>!['vlm-judge','screenshot-judge','trace-metric'].includes(r.evaluatorId))
const results:Array<{sample:string;key:string;evaluatorVersion:string;expected:string;matched:boolean;evaluation:EvaluationResult}>=[]
for(const sample of cases){
 const folder=join(output,sample.name);mkdirSync(folder,{recursive:true})
 const manifest:Array<{path:string;sha256:string;size:number}>=[]
 const artifacts:Artifact[]=Object.entries(sample.files).map(([path,text])=>{const bytes=Buffer.from(text),sha256=createHash('sha256').update(bytes).digest('hex');mkdirSync(resolve(folder,path,'..'),{recursive:true});writeFileSync(join(folder,path),bytes);manifest.push({path,sha256,size:bytes.length});return {id:path,trialId:'fixture',path,kind:'generated',source:'generated',phase:'final',isFinal:true,mime:'application/json',sha256,size:bytes.length}})
 writeFileSync(join(folder,'manifest.json'),JSON.stringify(manifest,null,2))
 for(const criterion of rules){
  const expected=sample.failed.includes(criterion.key)?'failed':'passed',evaluator=registry.get(criterion.evaluatorId)
  const input:EvaluatorInput={task:fixture.task,criterion,trial:{id:'fixture'} as EvaluatorInput['trial'],artifacts,trace:[],readArtifact:async path=>Object.hasOwn(sample.files,path)?Buffer.from((sample.files as Record<string,string>)[path]!):fixture.attachments.find(a=>a.asset.path===path)?.content??null}
  const evaluation=await evaluator.evaluate(input);results.push({sample:sample.name,key:criterion.key,evaluatorVersion:evaluator.version,expected,matched:evaluation.status===expected,evaluation})
 }
}
const uncoveredRules=rules.filter(rule=>rule.isRequired&&!results.some(row=>row.key===rule.key&&row.expected==='failed'&&row.matched)).map(r=>r.key)
const summary={source:'offline-objective-fixtures',taskId:fixture.task.id,version:fixture.task.version,definitionHash:taskFixtureDefinitionHash(fixture.task),status:results.every(r=>r.matched)&&!uncoveredRules.length?'passed':'failed',businessReviewed:false,modelRulesVerified:false,rulesNotRun:fixture.task.evaluators.filter(r=>!rules.includes(r)).map(r=>({key:r.key,evaluatorId:r.evaluatorId})),uncoveredRules,inputHashes:fixture.attachments.map(a=>({path:a.asset.path,sha256:a.asset.sha256})),expectedStatistics:stats,results}
writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({status:summary.status,evaluations:results.length,uncoveredRules,modelRulesVerified:false,output}));if(summary.status!=='passed')process.exitCode=1
