import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {calibrationBankSchema,verifyCalibrationBankFiles,calibrationSchema} from '@octoagent-eval/evaluator'
const root=resolve(import.meta.dir,'..'),bankRoot=join(root,'data/judge-calibration/rendered-bank-v1'),hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),bankBytes=readFileSync(join(bankRoot,'bank.json')),bank=calibrationBankSchema.parse(JSON.parse(bankBytes.toString()))
assert.deepEqual(verifyCalibrationBankFiles(bank,bankRoot),[])
const methodBytes=readFileSync(join(root,'data/judge-calibration/method-freezes/run-wBuorY/method.json')),method=JSON.parse(methodBytes.toString()),calBytes=readFileSync(method.calibrationAudit.path),cal=JSON.parse(calBytes.toString()),valBytes=readFileSync(join(root,'data/judge-calibration/validation-runs/run-W42TuO/summary.json')),val=JSON.parse(valBytes.toString()),valAuditBytes=readFileSync(join(root,'data/judge-calibration/validation-audits/run-GkbLBh/summary.json')),valAudit=JSON.parse(valAuditBytes.toString())
assert.equal(hash(bankBytes),method.bankSha256);assert.equal(hash(calBytes),method.calibrationAudit.sha256);assert.equal(val.methodSha256,hash(methodBytes));assert.equal(valAudit.summarySha256,hash(valBytes));assert.deepEqual(cal.issues,[]);assert.deepEqual(valAudit.issues,[]);assert.equal(cal.coverage.completedRequests,30);assert.equal(valAudit.coverage.completedRequests,60)
const parent=join(root,'data/judge-calibration/signoff-packages');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-'));mkdirSync(join(output,'blobs'));mkdirSync(join(output,'reviewer-materials'))
const files=new Map<string,{path:string;sha256:string;size:number}>()
const save=(bytes:Buffer|string,extension:string)=>{const b=Buffer.from(bytes),sha256=hash(b),path='blobs/'+sha256+extension;if(!existsSync(join(output,path)))writeFileSync(join(output,path),b);files.set(path,{path,sha256,size:b.length});return {path,sha256}}
const checked=(path:string,expected:string,extension:string)=>{const bytes=readFileSync(path);assert.equal(hash(bytes),expected);return save(bytes,extension)}
const copyMaterial=(ref:{path:string;sha256:string},extension:string)=>checked(join(bankRoot,ref.path),ref.sha256,extension)
const cases=[],providerIds=new Set<string>();let observed=0,known=true
for(const row of bank.cases){
 const materials={images:row.images.map(r=>copyMaterial(r,'.png')),rubric:copyMaterial(row.rubric,'.md'),candidate:copyMaterial(row.candidate,'.txt'),task:copyMaterial(row.task,'.json'),capture:copyMaterial(row.capture,'.json')}
 let runs:any[],folder:string
 if(row.split==='calibration'){const record=cal.accepted.find((r:any)=>r.caseId===row.id);assert(record);folder=join(root,'data/judge-calibration/repetition-pilots',record.directory);const bytes=readFileSync(join(folder,'summary.json'));assert.equal(hash(bytes),record.summarySha256);const summary=JSON.parse(bytes.toString());runs=summary.runs;save(bytes,'.json')}
 else{folder=join(root,'data/judge-calibration/validation-runs/run-W42TuO');runs=val.cases.find((r:any)=>r.id===row.id)?.runs;assert(runs)}
 assert.equal(runs.length,3)
 const copied=runs.map((run:any,i:number)=>{
  const request=row.split==='calibration'?{path:'run-'+(i+1)+'-request.json',sha256:run.requestSha256}:run.request,response=run.response
  const requestRef=checked(join(folder,request.path),request.sha256,'.json'),responseRef=checked(join(folder,response.path),response.sha256,'.json'),raw=JSON.parse(readFileSync(join(folder,response.path),'utf8')),grade=JSON.parse(raw.choices[0].message.content)
  assert.equal(run.providerResponseId,raw.id);assert(!providerIds.has(raw.id));providerIds.add(raw.id);assert.equal(raw.model,method.providerModel);assert.equal(run.rating,grade.rating);assert.equal(run.ratingMax,grade.ratingMax===undefined?5:grade.ratingMax)
  if(typeof run.usageTokens==='number')observed+=run.usageTokens;else known=false
  return {...run,request:requestRef,response:responseRef}
 })
 cases.push({...row,...materials,runs:copied})
}
assert.equal(providerIds.size,90)
const sources=method.sourceFiles.map((ref:any)=>({sourcePath:ref.path,file:checked(join(root,ref.path),ref.sha256,ref.path.endsWith('.ts')?'.ts':'.txt')}))
const failedRoot=join(root,'data/judge-calibration/repetition-pilots/run-ptkV7e'),failedBytes=readFileSync(join(failedRoot,'summary.json')),failed=JSON.parse(failedBytes.toString());assert.equal(failed.status,'failed-stopped');assert.equal(failed.completedRequests,0)
const evidence={schemaVersion:1,source:'collected-real-judge-evidence-awaiting-human-annotations',status:'awaiting-independent-human-annotations-consensus-and-approval',bankSha256:hash(bankBytes),originalBank:save(bankBytes,'.json'),model:method.model,providerModel:method.providerModel,policy:method.policy,method:save(methodBytes,'.json'),sourceFiles:sources,calibrationAudit:save(calBytes,'.json'),validationSummary:save(valBytes,'.json'),validationAudit:save(valAuditBytes,'.json'),failedAttempts:[{summary:save(failedBytes,'.json'),requests:[save(readFileSync(join(failedRoot,'run-1-request.json')),'.json')]}],cases,annotationsCreated:0,approvalCreated:false,counts:{calibrationCases:10,validationCases:20,successfulRequests:90,submittedRequests:90+failed.llmRequests,successfulObservedTokens:known?observed:null,totalUsageTokens:null,monetaryCost:null},limitations:['No human labels, consensus, agreement accuracy or policy approval generated','Reviewer identities remain declarations; this archive cannot authenticate humans or provider billing','Give each independent reviewer only reviewer-materials, without Judge results in evidence.json','Frozen request-source snapshots included; runtime dependencies and remote Harness are not a self-contained environment','Original failed request retained; successful observed usage is not a complete bill']}
assert.equal(calibrationSchema.safeParse(evidence).success,false)
const put=(path:string,bytes:Buffer|string)=>{const b=Buffer.from(bytes);writeFileSync(join(output,path),b);files.set(path,{path,sha256:hash(b),size:b.length})}
put('evidence.json',JSON.stringify(evidence,null,2))
for(const name of ['review.html','reviewer-1-blank.json','reviewer-2-blank.json'])put('reviewer-materials/'+name,readFileSync(join(bankRoot,name)))
put('reviewer-materials/README.txt','只把本目录分别交给两位独立评审。请勿查看另一评审分数或evidence.json模型结果。身份、类型和独立性均由本人填写，原空白表不预填分数。AI标签不得记为人工。完成后保留各自原JSON导出，分歧须另行合议。\n')
put('README.txt','本包是等待人工标注与签审的真实模型证据，未获正式准入。evidence.json含30案例90响应、原始失败和冻结方法；reviewer-materials为盲评材料。原始材料按内容哈希存放blobs。不要把此包当已校准manifest，calibrationSchema将拒绝它。\n')
const inventory=JSON.stringify({source:'judge-signoff-package-inventory',status:'pending-human-review-not-approved',files:[...files.values()].sort((a,b)=>a.path.localeCompare(b.path))},null,2);writeFileSync(join(output,'inventory.json'),inventory);writeFileSync(join(output,'inventory.sha256'),hash(inventory)+'\n');console.log(JSON.stringify({output,files:files.size,counts:evidence.counts,inventorySha256:hash(inventory),approvalCreated:false}))
