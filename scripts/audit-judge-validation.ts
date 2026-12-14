import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,realpathSync} from 'node:fs'
import {join,resolve,dirname,relative,isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {calibrationBankSchema,verifyCalibrationBankFiles,createJudgeClientFromEnv} from '@octoagent-eval/evaluator'
import {judgeBankRequest} from './judge-bank-request'
const {values}=parseArgs({options:{method:{type:'string'},summary:{type:'string'}}});assert(values.method&&values.summary)
const root=resolve(import.meta.dir,'..'),hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),methodFile=resolve(values.method),methodBytes=readFileSync(methodFile),method=JSON.parse(methodBytes.toString()),summaryFile=resolve(values.summary),folder=dirname(summaryFile),summaryBytes=readFileSync(summaryFile),summary=JSON.parse(summaryBytes.toString()),bankRoot=join(root,'data/judge-calibration/rendered-bank-v1'),bankBytes=readFileSync(join(bankRoot,'bank.json')),bank=calibrationBankSchema.parse(JSON.parse(bankBytes.toString()))
assert.equal(readFileSync(join(dirname(methodFile),'sha256.txt'),'utf8').trim(),hash(methodBytes));assert.equal(summary.methodSha256,hash(methodBytes));assert.equal(summary.bankSha256,hash(bankBytes));assert.equal(method.bankSha256,hash(bankBytes));assert.deepEqual(verifyCalibrationBankFiles(bank,bankRoot),[]);assert.equal(summary.source,'real-judge-frozen-held-out-validation');assert.equal(summary.model,method.model)
for(const file of method.sourceFiles)assert.equal(hash(readFileSync(join(root,file.path))),file.sha256,'Frozen code changed')
const calibrationBytes=readFileSync(method.calibrationAudit.path);assert.equal(hash(calibrationBytes),method.calibrationAudit.sha256);const calibration=JSON.parse(calibrationBytes.toString())
const ids=new Set<string>(calibration.accepted.flatMap((c:any)=>c.runs.map((r:any)=>r.providerResponseId))),cases:any[]=[],issues:string[]=[];let completed=0,submitted=0
const read=(ref:{path:string;sha256:string},expected:string)=>{assert.equal(ref.path,expected);const path=realpathSync(join(folder,ref.path)),rel=relative(realpathSync(folder),path);assert(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('../'));const bytes=readFileSync(path);assert.equal(hash(bytes),ref.sha256);return bytes}
for(const entry of summary.cases){
 try{
  const row=bank.cases.find(c=>c.id===entry.id);assert(row&&row.split==='validation');assert(method.validationCaseIds.includes(row.id));assert(!cases.some(c=>c.id===row.id));assert(entry.requests>=entry.runs.length&&entry.requests<=3);submitted+=entry.requests
  const runs=[]
  for(let i=0;i<entry.runs.length;i++){
   const run=entry.runs[i],requestBytes=read(run.request,row.id+'-'+(i+1)+'-request.json'),responseBytes=read(run.response,row.id+'-'+(i+1)+'-response.json'),response=JSON.parse(responseBytes.toString()),body=JSON.parse(response.choices[0].message.content),ratingMax=body.ratingMax===undefined?5:body.ratingMax
   assert.equal(response.model,method.providerModel);assert.equal(run.providerModel,response.model);assert.equal(run.providerResponseId,response.id);assert.equal(typeof response.id,'string');assert(response.id.length>0&&!ids.has(response.id));ids.add(response.id)
   assert.equal(run.model,method.model);assert.equal(run.rubricSha256,row.rubric.sha256);assert.deepEqual(run.imageHashes,row.images.map(i=>i.sha256));assert.equal(run.rating,body.rating);assert.equal(run.ratingMax,ratingMax);assert(Number.isFinite(body.rating)&&body.rating>=0&&Number.isFinite(ratingMax)&&ratingMax>0&&body.rating<=ratingMax)
   const total=response.usage?.total_tokens??(typeof response.usage?.prompt_tokens==='number'&&typeof response.usage?.completion_tokens==='number'?response.usage.prompt_tokens+response.usage.completion_tokens:null),tokens=typeof total==='number'&&Number.isFinite(total)&&total>=0?total:null;assert.equal(run.usageTokens,tokens)
   let captured='';const replay=createJudgeClientFromEnv({AI_JUDGE_BASE_URL:'http://local-replay.invalid/v1',AI_JUDGE_API_KEY:'TEST-ONLY-NOT-A-CREDENTIAL',AI_JUDGE_MODEL:method.requestedModel},(async(_url,init)=>{captured=String(init?.body);return Response.json(response)}) as typeof fetch)
   await replay.judge(judgeBankRequest(bankRoot,row));assert.equal(captured,requestBytes.toString(),'Request protocol or evidence changed')
   runs.push({providerResponseId:response.id,grade:5*body.rating/ratingMax,usageTokens:tokens,requestSha256:run.request.sha256,responseSha256:run.response.sha256});completed++
  }
  assert(new Set(runs.map(r=>r.requestSha256)).size<=1)
  const grades=runs.map(r=>r.grade),range=grades.length===3?Math.max(...grades)-Math.min(...grades):null
  cases.push({id:row.id,category:row.category,requests:entry.requests,complete:grades.length===3,grades,range,repeatWithinFrozenTolerance:range===null?null:range<=method.policy.repeatTolerance,runs})
 }catch(error){issues.push(entry.id+': '+(error instanceof Error?error.message:'Invalid evidence'))}
}
assert.equal(summary.llmRequests,submitted);assert.equal(summary.completedRequests,completed)
const parent=join(root,'data/judge-calibration/validation-audits');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-')),all=cases.flatMap(c=>c.runs),known=all.length&&all.every(r=>r.usageTokens!==null)?all.reduce((n,r)=>n+r.usageTokens,0):null
const report={source:'held-out-judge-evidence-audit-not-policy-approval',status:issues.length?'invalid-evidence':'evidence-verified-not-calibrated',methodSha256:hash(methodBytes),summarySha256:hash(summaryBytes),bankSha256:hash(bankBytes),issues,coverage:{plannedCases:20,attemptedCases:summary.cases.length,completeCases:cases.filter(c=>c.complete).length,submittedRequests:submitted,completedRequests:completed,missingCaseIds:method.validationCaseIds.filter((id:string)=>!cases.some(c=>c.id===id&&c.complete))},cases,successfulObservedTokens:known,totalUsageTokens:submitted===completed?known:null,annotations:0,approvalCreated:false,limitations:['Local replay checks protocol only; replay is not a new model call','No human labels, agreement/recognition conclusions or formal approval','Unknown failed-request usage and monetary cost remain unknown']}
writeFileSync(join(output,'summary.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,coverage:report.coverage,successfulObservedTokens:known,issues,output}));if(issues.length)process.exitCode=1
