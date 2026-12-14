import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,readdirSync,existsSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {parseArgs} from 'node:util'
import {calibrationBankSchema,verifyCalibrationBankFiles,createJudgeClientFromEnv} from '@octoagent-eval/evaluator'
import {loadConfig} from '../apps/server/src/config'
import {judgeBankRequest} from './judge-bank-request'
const {values}=parseArgs({options:{method:{type:'string'},run:{type:'boolean'},case:{type:'string',multiple:true}}});assert(values.method,'Supply the frozen method file')
const root=resolve(import.meta.dir,'..'),hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),methodFile=resolve(values.method),methodBytes=readFileSync(methodFile),method=JSON.parse(methodBytes.toString()),methodHash=hash(methodBytes)
assert.equal(readFileSync(join(dirname(methodFile),'sha256.txt'),'utf8').trim(),methodHash);assert.equal(method.source,'frozen-judge-validation-method-not-approved-policy');assert.equal(method.approvalCreated,false)
const required=['scripts/judge-validation-run.ts','scripts/judge-bank-request.ts','packages/evaluator/src/judge-client.ts']
for(const path of required)assert(method.sourceFiles.some((f:any)=>f.path===path),'Missing frozen implementation: '+path)
for(const ref of method.sourceFiles){assert(!ref.path.startsWith('/')&&!ref.path.split('/').includes('..'));assert.equal(hash(readFileSync(join(root,ref.path))),ref.sha256,'Frozen code changed: '+ref.path)}
const bankRoot=join(root,'data/judge-calibration/rendered-bank-v1'),bankBytes=readFileSync(join(bankRoot,'bank.json')),bank=calibrationBankSchema.parse(JSON.parse(bankBytes.toString()));assert.equal(hash(bankBytes),method.bankSha256);assert.deepEqual(verifyCalibrationBankFiles(bank,bankRoot),[])
assert.equal(method.request.repeats,3);assert.equal(method.request.temperature,0);assert.equal(method.request.requestTimeoutSeconds,120);assert.equal(method.rubricSha256,bank.rubricSha256)
const validation=bank.cases.filter(c=>c.split==='validation');assert.deepEqual(method.validationCaseIds,validation.map(c=>c.id));assert.equal(validation.length,20)
const selected=values.case?validation.filter(c=>values.case!.includes(c.id)):validation;if(values.case)assert.equal(selected.length,new Set(values.case).size);assert(selected.length)
const parent=join(root,'data/judge-calibration/validation-runs');mkdirSync(parent,{recursive:true})
if(values.run)for(const entry of readdirSync(parent,{withFileTypes:true}).filter(e=>e.isDirectory())){const path=join(parent,entry.name,'summary.json');if(!existsSync(path))continue;const previous=JSON.parse(readFileSync(path,'utf8'));if(previous.methodSha256===methodHash)for(const c of previous.cases??[])if(c.requests>0)assert(!selected.some(row=>row.id===c.id),'Do not duplicate an attempted validation case: '+c.id)}
const output=mkdtempSync(join(parent,'run-')),summary:any={source:'real-judge-frozen-held-out-validation',status:values.run?'running':'planned-not-run',methodSha256:methodHash,bankSha256:hash(bankBytes),model:method.model,plannedRequests:selected.length*3,llmRequests:0,completedRequests:0,cases:[],annotationsCreated:0,approvalCreated:false,startedAt:new Date().toISOString(),limitations:['Held-out model calls only; no human agreement or approved policy','Unknown usage or money remains unknown','No rubric or threshold changes after viewing validation outcomes','Failed requests retained and not silently retried']}
const save=()=>writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));save()
let current:any,index=0,receipt:any;const ids=new Set<string>()
const config=loadConfig(),fetchImpl=(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
 const chat=init?.method==='POST'&&new URL(String(input)).pathname.endsWith('/chat/completions');if(!chat)return fetch(input,init)
 assert(current);assert.equal(typeof init?.body,'string');const request=JSON.parse(String(init!.body));assert.equal(request.model,method.requestedModel);assert.equal(request.temperature,method.request.temperature)
 const requestPath=current.id+'-'+index+'-request.json';writeFileSync(join(output,requestPath),String(init!.body));current.requests++;summary.llmRequests++;save()
 const response=await fetch(input,{...init,signal:AbortSignal.timeout(120000)});current.httpStatuses.push(response.status);save()
 if(response.ok){const raw=await response.clone().json() as any;assert(Array.isArray(raw.choices)&&typeof raw.choices[0]?.message?.content==='string','Missing successful Judge response');current.providerModelObserved=typeof raw.model==='string'?raw.model:null;assert.equal(raw.model,method.providerModel);assert.equal(typeof raw.id,'string');assert(raw.id.length>0&&!ids.has(raw.id));ids.add(raw.id)
  const bytes=JSON.stringify(raw,null,2),responsePath=current.id+'-'+index+'-response.json';writeFileSync(join(output,responsePath),bytes)
  const total=raw.usage?.total_tokens??(typeof raw.usage?.prompt_tokens==='number'&&typeof raw.usage?.completion_tokens==='number'?raw.usage.prompt_tokens+raw.usage.completion_tokens:null)
  receipt={providerResponseId:raw.id,providerModel:raw.model,request:{path:requestPath,sha256:hash(String(init!.body))},response:{path:responsePath,sha256:hash(bytes)},usageTokens:typeof total==='number'&&Number.isFinite(total)&&total>=0?total:null}
 }
 return response
}) as typeof fetch
const client=createJudgeClientFromEnv({AI_JUDGE_BASE_URL:config.judge.baseURL,AI_JUDGE_API_KEY:config.judge.apiKey,AI_JUDGE_MODEL:config.judge.model,AI_JUDGE_PROVIDER_CONFIG_URL:config.judge.providerConfigURL,AI_JUDGE_PROVIDER_ID:config.judge.providerId,AI_JUDGE_STUB_MODE:'skip'},fetchImpl);assert.equal(client.id,method.model)
try{
 if(values.run){for(const row of selected){current={id:row.id,requests:0,httpStatuses:[],runs:[]};summary.cases.push(current);save();const request=judgeBankRequest(bankRoot,row)
  for(index=1;index<=3;index++){receipt=undefined;const judged=await client.judge(request);assert(receipt);current.runs.push({id:randomUUID(),idSource:'client-generated-local-run-id',model:client.id,rubricSha256:row.rubric.sha256,imageHashes:row.images.map(i=>i.sha256),rating:judged.rating,ratingMax:judged.ratingMax,...receipt});summary.completedRequests++;save();console.log('Validation response '+summary.completedRequests+'/'+summary.plannedRequests)}
  assert.equal(new Set(current.runs.map((r:any)=>r.request.sha256)).size,1)
 }summary.status='real-validation-responses-collected-not-calibrated'}
}catch(error){summary.status='failed-stopped';summary.errorType=error instanceof Error?error.name:'Error';process.exitCode=1}
finally{summary.finishedAt=new Date().toISOString();const runs=summary.cases.flatMap((c:any)=>c.runs);summary.successfulObservedTokens=runs.length&&runs.every((r:any)=>r.usageTokens!==null)?runs.reduce((n:number,r:any)=>n+r.usageTokens,0):null;summary.totalUsageTokens=summary.llmRequests===summary.completedRequests?summary.successfulObservedTokens:null;save();console.log(summary.status+'\n'+output)}
