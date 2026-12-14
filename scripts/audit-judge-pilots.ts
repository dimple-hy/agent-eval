import assert from 'node:assert/strict'
import {readFileSync,readdirSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {calibrationBankSchema,verifyCalibrationBankFiles} from '@octoagent-eval/evaluator'
const root=resolve(import.meta.dir,'..'),bankRoot=join(root,'data/judge-calibration/rendered-bank-v1'),bankBytes=readFileSync(join(bankRoot,'bank.json')),bank=calibrationBankSchema.parse(JSON.parse(bankBytes.toString())),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
assert.deepEqual(verifyCalibrationBankFiles(bank,bankRoot),[])
const pilots=join(root,'data/judge-calibration/repetition-pilots'),accepted:any[]=[],excluded:any[]=[],providerIds=new Set<string>(),issues:string[]=[]
for(const directory of readdirSync(pilots,{withFileTypes:true}).filter(d=>d.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
 const folder=join(pilots,directory.name)
 try{
  const summaryBytes=readFileSync(join(folder,'summary.json')),summary=JSON.parse(summaryBytes.toString())
  if(summary.status!=='three-real-responses-recorded-not-calibrated'){excluded.push({directory:directory.name,status:summary.status??'unknown',llmRequests:summary.llmRequests??null,completedRequests:summary.completedRequests??null,errorType:summary.errorType??null});continue}
  assert.equal(summary.source,'real-judge-repetition-pilot');assert.equal(summary.bankSha256,hash(bankBytes));assert.equal(summary.runs.length,3);assert.equal(summary.llmRequests,3)
  const row=bank.cases.find(c=>c.id===summary.caseId);assert(row);assert.equal(row.split,'calibration');assert.equal(summary.rubricSha256,row.rubric.sha256)
  const runs=[]
  for(let n=1;n<=3;n++){
   const run=summary.runs[n-1],responseBytes=readFileSync(join(folder,'run-'+n+'-response.json')),requestBytes=readFileSync(join(folder,'run-'+n+'-request.json')),raw=JSON.parse(responseBytes.toString()),body=JSON.parse(raw.choices[0].message.content)
   const request=JSON.parse(requestBytes.toString()),parts=request.messages.filter((m:any)=>m.role==='user').flatMap((m:any)=>Array.isArray(m.content)?m.content:[]),text=parts.filter((p:any)=>p.type==='text').map((p:any)=>p.text).join('\n'),images=parts.filter((p:any)=>p.type==='image_url').map((p:any)=>p.image_url.url)
   const task=JSON.parse(readFileSync(join(bankRoot,row.task.path),'utf8')),rubric=readFileSync(join(bankRoot,row.rubric.path),'utf8')
   assert(text.includes(task.prompt.slice(0,4000)));assert(text.includes(rubric));assert(text.includes(row.context));assert.equal(images.length,row.images.length)
   images.forEach((url:string,i:number)=>{assert(url.startsWith('data:image/png;base64,'));assert.equal(hash(Buffer.from(url.slice('data:image/png;base64,'.length),'base64')),row.images[i]!.sha256)})
   const ratingMax=body.ratingMax===undefined?5:body.ratingMax
   assert.equal(run.response.path,'run-'+n+'-response.json');assert.equal(run.response.sha256,hash(responseBytes));assert.equal(run.requestSha256,hash(requestBytes));assert.equal(run.rating,body.rating);assert.equal(run.ratingMax,ratingMax);assert(Number.isFinite(body.rating)&&body.rating>=0&&Number.isFinite(ratingMax)&&ratingMax>0&&body.rating<=ratingMax)
   assert.equal(run.providerModel,raw.model);assert.equal(typeof raw.model,'string');assert.equal(typeof request.model,'string');assert(request.model.length>0);assert.equal(run.model,summary.model);assert.equal(run.rubricSha256,row.rubric.sha256);assert.deepEqual(run.imageHashes,row.images.map(i=>i.sha256))
   assert.equal(run.providerResponseId,raw.id);assert.equal(typeof raw.id,'string');assert(raw.id.length>0);assert(!providerIds.has(raw.id),'Repeated provider response ID');providerIds.add(raw.id)
   const usage=raw.usage?.total_tokens??(typeof raw.usage?.prompt_tokens==='number'&&typeof raw.usage?.completion_tokens==='number'?raw.usage.prompt_tokens+raw.usage.completion_tokens:null)
   const usageTokens=typeof usage==='number'&&Number.isFinite(usage)&&usage>=0?usage:null;assert.equal(run.usageTokens,usageTokens)
   runs.push({requestedModel:request.model,providerModel:raw.model,providerResponseId:raw.id,rating:body.rating,ratingMax,ratingMaxSource:body.ratingMax===undefined?'protocol-default-5':'response',usageTokens,requestSha256:hash(requestBytes),responseSha256:hash(responseBytes)})
  }
  assert.equal(new Set(runs.map(r=>r.requestSha256)).size,1)
  accepted.push({directory:directory.name,summarySha256:hash(summaryBytes),caseId:row.id,model:summary.model,category:row.category,hardFailure:row.hardFailure,runs,normalizedGrades:runs.map(r=>5*r.rating/r.ratingMax)})
 }catch(error){issues.push(directory.name+': '+(error instanceof Error?error.message:'Invalid evidence'))}
}
const modelVariants=[...new Set(accepted.map(c=>c.model))],requestedModels=[...new Set(accepted.flatMap(c=>c.runs.map((r:any)=>r.requestedModel)))],providerModels=[...new Set(accepted.flatMap(c=>c.runs.map((r:any)=>r.providerModel)))]
if(modelVariants.length>1||requestedModels.length>1||providerModels.length>1)issues.push('Judge model drift across pilot calls')
const cases=new Set(accepted.map(r=>r.caseId)),allRuns=accepted.flatMap(c=>c.runs),parent=join(root,'data/judge-calibration/pilot-audits');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-'))
const report={source:'real-judge-pilot-evidence-audit',status:issues.length?'invalid-evidence':'verified-partial-evidence-not-calibrated',bankSha256:hash(bankBytes),modelVariants,requestedModels,providerModels,accepted,excluded,issues,coverage:{plannedCalibrationCases:bank.cases.filter(c=>c.split==='calibration').length,completedUniqueCalibrationCases:cases.size,completedRequests:allRuns.length,validationCasesCalled:0,missingCalibrationCaseIds:bank.cases.filter(c=>c.split==='calibration'&&!cases.has(c.id)).map(c=>c.id)},usageScope:'verified-successful-pilot-runs-only',overallUsageTokens:excluded.some(e=>typeof e.llmRequests==='number'&&e.llmRequests>0)?null:allRuns.length&&allRuns.every(r=>r.usageTokens!==null)?allRuns.reduce((n,r)=>n+r.usageTokens,0):null,usageTokens:allRuns.length&&allRuns.every(r=>r.usageTokens!==null)?allRuns.reduce((n,r)=>n+r.usageTokens,0):null,limitations:['Partial real calls only; no annotation, consensus or approved policy created','Controlled cases are not real Agent outputs','Original request and response hashes checked; no provider billing authentication','Unknown money cost remains unknown']}
writeFileSync(join(output,'summary.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,coverage:report.coverage,usageTokens:report.usageTokens,issues,output}));if(issues.length)process.exitCode=1
