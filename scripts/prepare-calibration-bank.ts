import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {loadTasksInDir} from '@octoagent-eval/task-schema'
import {inspectBrowser,type CalibrationManifest} from '@octoagent-eval/evaluator'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
import {calibrationCasePlans} from './calibration-case-bank'
import {calibrationReviewPage,type BlindCalibrationCase} from './calibration-review-page'
const {values}=parseArgs({options:{output:{type:'string'}}}),root=resolve(import.meta.dir,'..'),output=resolve(values.output??join(root,'data/judge-calibration/rendered-bank-v1'))
assert(!existsSync(output)||readdirSync(output).length===0,'Use a new output directory; frozen banks are never overwritten')
mkdirSync(output,{recursive:true})
const sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const rubricBytes=readFileSync(join(root,'rubrics/design-quality.md'));writeFileSync(join(output,'rubric.md'),rubricBytes)
const {loaded,errors}=loadTasksInDir(join(root,'benchmarks'),{assetRoot:join(root,'benchmarks')});assert.deepEqual(errors,[])
assert.equal(calibrationCasePlans.length,30)
type FrozenFile={path:string;sha256:string}
type CaseMaterial=Pick<CalibrationManifest['cases'][number],'id'|'taskId'|'taskVersion'|'family'|'split'|'category'|'hardFailure'|'images'|'rubric'> & {taskDefinitionHash:string;candidate:FrozenFile;task:FrozenFile;capture:FrozenFile;context:string;annotations:never[];runs:never[]}
const families={calibration:new Set<string>(),validation:new Set<string>()},images=new Set<string>(),cases:CaseMaterial[]=[],blind:BlindCalibrationCase[]=[]
for(const plan of calibrationCasePlans){
 const task=loaded.find(x=>x.task.id===plan.taskId)!.task,htmlHash=sha(plan.html),id=sha(JSON.stringify([task.id,task.version,plan.category,htmlHash,plan.context])).slice(0,16),dir=join(output,'cases',id)
 mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'candidate.html.txt'),plan.html);writeFileSync(join(dir,'task.json'),JSON.stringify(task,null,2))
 const imagePath='cases/'+id+'/image.png'
 const report=await inspectBrowser({task,criterion:{key:'capture',name:'capture',evaluatorId:'render-check',weight:1,isRequired:false,params:{path:'index.html',steps:plan.steps,viewports:[{width:1280,height:900}]}},trial:{id} as EvaluatorInput['trial'],artifacts:[],trace:[],readArtifact:async p=>p==='index.html'?Buffer.from(plan.html):null,saveEvidence:async(_name,bytes)=>{writeFileSync(join(output,imagePath),bytes);return imagePath}},'render-check')
 assert.deepEqual(report.errors,[]);assert(report.steps.every(x=>x.passed));assert.equal(report.screenshots.length,1)
 const imageHash=sha(readFileSync(join(output,imagePath)));assert(!images.has(imageHash),'Duplicate image evidence');images.add(imageHash);families[plan.split].add(plan.family)
 writeFileSync(join(dir,'capture.json'),JSON.stringify({context:plan.context,executedSteps:plan.steps,report},null,2))
 cases.push({id,taskId:task.id,taskVersion:task.version,taskDefinitionHash:taskFixtureDefinitionHash(task),family:plan.family,split:plan.split,category:plan.category,hardFailure:plan.hardFailure,images:[{path:imagePath,sha256:imageHash}],rubric:{path:'rubric.md',sha256:sha(rubricBytes)},candidate:{path:'cases/'+id+'/candidate.html.txt',sha256:htmlHash},task:{path:'cases/'+id+'/task.json',sha256:sha(readFileSync(join(dir,'task.json')))},capture:{path:'cases/'+id+'/capture.json',sha256:sha(readFileSync(join(dir,'capture.json')))},context:plan.context,annotations:[],runs:[]})
 blind.push({id,taskName:task.name,taskPrompt:task.prompt,context:plan.context,image:imagePath,candidateHtml:plan.html})
 console.log('Captured '+id)
}
assert.equal(cases.filter(c=>c.split==='calibration').length,10);assert.equal(cases.filter(c=>c.split==='validation').length,20)
for(const family of families.calibration)assert(!families.validation.has(family),'Family crosses split')
const bank={schemaVersion:1,source:'rendered-calibration-candidate-materials',status:'awaiting-independent-annotations-and-real-judge-runs',rubricFrozenBeforeRendering:true,rubricSha256:sha(rubricBytes),cases,limitations:['Controlled authored HTML, not actual Agent output','No real Judge calls or reviewer identities/grades generated','One calibration family and two held-out validation families; no cross-split image hash reuse','No calibration approval policy generated']}
const bytes=JSON.stringify(bank,null,2);writeFileSync(join(output,'bank.json'),bytes)
const bankSha256=sha(bytes),forms=[1,2].map(n=>({schemaVersion:1,source:'annotation-form',bankSha256,reviewer:null,reviewerType:null,independent:null,annotations:cases.map(c=>({id:c.id,grade:null,reason:''}))}))
for(let i=0;i<forms.length;i++)writeFileSync(join(output,'reviewer-'+(i+1)+'-blank.json'),JSON.stringify(forms[i],null,2))
writeFileSync(join(output,'review.html'),calibrationReviewPage({bankSha256,rubricText:rubricBytes.toString('utf8'),cases:blind.sort((a,b)=>a.id.localeCompare(b.id))}))
writeFileSync(join(output,'summary.json'),JSON.stringify({status:'materials-rendered-not-calibrated',output,bankSha256,total:cases.length,calibration:10,validation:20,distinctImages:images.size,families:{calibration:[...families.calibration],validation:[...families.validation]},reviewerGrades:0,judgeCalls:0,policyCreated:false},null,2))
console.log('30 materials rendered; annotations and real Judge calls remain missing')
