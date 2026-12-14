import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {verifyJudgeSignoffInventory,calibrationBankSchema,calibrationSchema} from '@octoagent-eval/evaluator'
const {values}=parseArgs({options:{package:{type:'string'},output:{type:'string'}}});assert(values.package)
const root=resolve(values.package),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');assert.deepEqual(verifyJudgeSignoffInventory(root),[])
const inventory=JSON.parse(readFileSync(join(root,'inventory.json'),'utf8')),files=new Map<string,string>(inventory.files.map((f:any)=>[f.path,f.sha256]))
const read=(ref:{path:string;sha256:string})=>{assert.equal(files.get(ref.path),ref.sha256);const bytes=readFileSync(join(root,ref.path));assert.equal(hash(bytes),ref.sha256);return bytes}
const evidence=JSON.parse(readFileSync(join(root,'evidence.json'),'utf8'));assert.equal(evidence.source,'collected-real-judge-evidence-awaiting-human-annotations');assert.equal(evidence.status,'awaiting-independent-human-annotations-consensus-and-approval');assert.equal(evidence.annotationsCreated,0);assert.equal(evidence.approvalCreated,false);assert.equal(calibrationSchema.safeParse(evidence).success,false)
const bank=calibrationBankSchema.parse(JSON.parse(read(evidence.originalBank).toString()));assert.equal(evidence.originalBank.sha256,evidence.bankSha256);assert.equal(evidence.cases.length,30)
const method=JSON.parse(read(evidence.method).toString()),cal=JSON.parse(read(evidence.calibrationAudit).toString()),val=JSON.parse(read(evidence.validationSummary).toString()),audit=JSON.parse(read(evidence.validationAudit).toString())
assert.equal(method.bankSha256,evidence.bankSha256);assert.equal(method.model,evidence.model);assert.equal(method.providerModel,evidence.providerModel);assert.deepEqual(method.policy,evidence.policy);assert.equal(method.calibrationAudit.sha256,evidence.calibrationAudit.sha256);assert.equal(val.methodSha256,evidence.method.sha256);assert.equal(audit.summarySha256,evidence.validationSummary.sha256);assert.equal(audit.methodSha256,evidence.method.sha256);assert.deepEqual(cal.issues,[]);assert.deepEqual(audit.issues,[]);assert(Date.parse(method.at)<Date.parse(val.startedAt))
for(const source of method.sourceFiles){const copied=evidence.sourceFiles.find((s:any)=>s.sourcePath===source.path);assert(copied);assert.equal(copied.file.sha256,source.sha256);read(copied.file)}
const providerIds=new Set<string>(),caseIds=new Set<string>();let usage=0,known=true,calibrationCases=0,validationCases=0
for(const row of evidence.cases){
 assert(!caseIds.has(row.id));caseIds.add(row.id);assert.equal(row.annotations.length,0)
 const original=bank.cases.find(c=>c.id===row.id);assert(original)
 for(const key of ['taskId','taskVersion','taskDefinitionHash','family','split','category','hardFailure','context'])assert.equal(row[key],(original as any)[key])
 row.split==='calibration'?calibrationCases++:validationCases++
 assert.equal(row.images.length,original.images.length);row.images.forEach((ref:any,i:number)=>{assert.equal(ref.sha256,original.images[i]!.sha256);read(ref)})
 for(const key of ['rubric','candidate','task','capture']){assert.equal(row[key].sha256,(original as any)[key].sha256);read(row[key])}
 const rubric=read(row.rubric).toString(),task=JSON.parse(read(row.task).toString());assert.equal(row.runs.length,3)
 const requestHashes=new Set<string>()
 for(const run of row.runs){
  const body=JSON.parse(read(run.request).toString()),raw=JSON.parse(read(run.response).toString()),grade=JSON.parse(raw.choices[0].message.content),ratingMax=grade.ratingMax===undefined?5:grade.ratingMax
  assert.equal(run.model,evidence.model);assert.equal(run.rubricSha256,row.rubric.sha256);assert.deepEqual(run.imageHashes,row.images.map((i:any)=>i.sha256));assert.equal(raw.model,evidence.providerModel);assert.equal(raw.id,run.providerResponseId);assert.equal(typeof raw.id,'string');assert(raw.id.length>0&&!providerIds.has(raw.id));providerIds.add(raw.id)
  assert.equal(grade.rating,run.rating);assert.equal(ratingMax,run.ratingMax);assert(Number.isFinite(grade.rating)&&grade.rating>=0&&Number.isFinite(ratingMax)&&ratingMax>0&&grade.rating<=ratingMax)
  assert.equal(body.model,method.requestedModel);assert.equal(body.temperature,method.request.temperature)
  const parts=body.messages.filter((m:any)=>m.role==='user').flatMap((m:any)=>Array.isArray(m.content)?m.content:[]),text=parts.filter((p:any)=>p.type==='text').map((p:any)=>p.text).join('\n'),images=parts.filter((p:any)=>p.type==='image_url')
  assert(text.includes(task.prompt.slice(0,4000))&&text.includes(rubric)&&text.includes(row.context));assert.equal(images.length,row.images.length)
  images.forEach((p:any,i:number)=>{assert(p.image_url.url.startsWith('data:image/png;base64,'));assert.equal(hash(Buffer.from(p.image_url.url.slice('data:image/png;base64,'.length),'base64')),row.images[i].sha256)})
  const total=raw.usage?.total_tokens??(typeof raw.usage?.prompt_tokens==='number'&&typeof raw.usage?.completion_tokens==='number'?raw.usage.prompt_tokens+raw.usage.completion_tokens:null),tokens=typeof total==='number'&&Number.isFinite(total)&&total>=0?total:null;assert.equal(run.usageTokens,tokens);if(tokens===null)known=false;else usage+=tokens
  requestHashes.add(run.request.sha256)
 }
 assert.equal(requestHashes.size,1)
}
assert.equal(calibrationCases,10);assert.equal(validationCases,20);assert.equal(providerIds.size,90)
let failedRequests=0
for(const attempt of evidence.failedAttempts){const failed=JSON.parse(read(attempt.summary).toString());assert.equal(failed.status,'failed-stopped');assert.equal(failed.bankSha256,evidence.bankSha256);const originalCase=evidence.cases.find((c:any)=>c.id===failed.caseId);assert(originalCase);assert.equal(failed.completedRequests,0);failedRequests+=failed.llmRequests;assert.equal(attempt.requests.length,failed.llmRequests);for(const ref of attempt.requests){read(ref);assert.equal(ref.sha256,originalCase.runs[0].request.sha256)}}
assert.equal(evidence.counts.submittedRequests,90+failedRequests);assert.equal(evidence.counts.successfulRequests,90);assert.equal(evidence.counts.successfulObservedTokens,known?usage:null);assert.equal(evidence.counts.totalUsageTokens,null);assert.equal(evidence.counts.monetaryCost,null)
for(const name of ['reviewer-1-blank.json','reviewer-2-blank.json']){const form=JSON.parse(readFileSync(join(root,'reviewer-materials',name),'utf8'));assert.equal(form.bankSha256,evidence.bankSha256);assert.equal(form.reviewer,null);assert.equal(form.reviewerType,null);assert.equal(form.independent,null);assert.equal(form.annotations.length,30);assert.equal(new Set(form.annotations.map((a:any)=>a.id)).size,30);for(const label of form.annotations){assert(caseIds.has(label.id));assert.equal(label.grade,null);assert.equal(label.reason,'')}}
const report={status:'integrity-verified-awaiting-human-labels',files:files.size,calibrationCases,validationCases,successfulResponses:providerIds.size,submittedRequests:90+failedRequests,successfulObservedTokens:known?usage:null,totalUsageTokens:null,annotations:0,approvalCreated:false,inventorySha256:hash(readFileSync(join(root,'inventory.json'))),limitations:['Integrity and declared lineage only; no human identity or provider billing authentication','No agreement accuracy, consensus or formal policy approval']}
if(values.output)writeFileSync(resolve(values.output),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
