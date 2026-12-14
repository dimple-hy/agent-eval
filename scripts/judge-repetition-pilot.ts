import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {parseArgs} from 'node:util'
import {calibrationBankSchema,verifyCalibrationBankFiles,createJudgeClientFromEnv} from '@octoagent-eval/evaluator'
import {judgeBankRequest} from './judge-bank-request'
import {loadConfig} from '../apps/server/src/config'
const {values}=parseArgs({options:{bank:{type:'string'},case:{type:'string'},run:{type:'boolean'},'request-timeout-seconds':{type:'string'}}})
const requestTimeoutSeconds=Number(values['request-timeout-seconds']??60)
assert(Number.isInteger(requestTimeoutSeconds)&&requestTimeoutSeconds>=1&&requestTimeoutSeconds<=180,'Request timeout must be an integer from 1 to 180 seconds')
const root=resolve(import.meta.dir,'..'),bankFile=resolve(values.bank??join(root,'data/judge-calibration/rendered-bank-v1/bank.json')),bankRoot=dirname(bankFile),bankBytes=readFileSync(bankFile),bank=calibrationBankSchema.parse(JSON.parse(bankBytes.toString()))
assert.deepEqual(verifyCalibrationBankFiles(bank,bankRoot),[])
const row=values.case?bank.cases.find(c=>c.id===values.case):bank.cases.find(c=>c.split==='calibration'&&c.category==='obvious-good');assert(row)
assert.equal(row.split,'calibration','Do not use held-out validation cases while preparing the method')
const config=loadConfig(),hash=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const parent=join(root,'data/judge-calibration/repetition-pilots');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-'))
const summary:Record<string,unknown>={source:'real-judge-repetition-pilot',status:values.run?'running':'planned-not-run',bankFile,bankSha256:hash(bankBytes),caseId:row.id,rubricSha256:row.rubric.sha256,requestTimeoutSeconds,plannedRequests:3,llmRequests:0,providerConfigRequests:0,completedRequests:0,runs:[],startedAt:new Date().toISOString(),annotationsCreated:0,policyCreated:false}
let current=0
const receipts:Array<{index:number;providerResponseId:string|null;providerModel:string|null;usageTokens:number|null;path:string;sha256:string;requestSha256:string;httpStatus:number}>=[]
const fetchImpl=(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
 const url=new URL(String(input)),chat=init?.method==='POST'&&url.pathname.endsWith('/chat/completions')
 let requestSha256=''
 if(chat){
  assert.equal(typeof init?.body,'string')
  const body=String(init!.body);JSON.parse(body);requestSha256=hash(body)
  writeFileSync(join(output,'run-'+current+'-request.json'),body)
  summary.llmRequests=Number(summary.llmRequests)+1
 }else summary.providerConfigRequests=Number(summary.providerConfigRequests)+1
 const response=await fetch(input,chat?{...init,signal:AbortSignal.timeout(requestTimeoutSeconds*1000)}:init)
 if(chat){
  const statuses=(summary.httpStatuses??[]) as number[];statuses.push(response.status);summary.httpStatuses=statuses
  if(response.ok){
   const raw=await response.clone().json() as any
   if(Array.isArray(raw.choices)&&typeof raw.choices[0]?.message?.content==='string'){
    const bytes=JSON.stringify(raw,null,2),path='run-'+current+'-response.json'
    writeFileSync(join(output,path),bytes)
    const usage=raw.usage,total=usage?.total_tokens??(typeof usage?.prompt_tokens==='number'&&typeof usage?.completion_tokens==='number'?usage.prompt_tokens+usage.completion_tokens:null)
    receipts.push({index:current,providerResponseId:typeof raw.id==='string'?raw.id:response.headers.get('x-request-id'),providerModel:typeof raw.model==='string'?raw.model:null,usageTokens:typeof total==='number'&&Number.isFinite(total)&&total>=0?total:null,path,sha256:hash(bytes),requestSha256,httpStatus:response.status})
   }
  }
 }
 return response
}) as typeof fetch
const client=createJudgeClientFromEnv({AI_JUDGE_BASE_URL:config.judge.baseURL,AI_JUDGE_API_KEY:config.judge.apiKey,AI_JUDGE_MODEL:config.judge.model,AI_JUDGE_PROVIDER_CONFIG_URL:config.judge.providerConfigURL,AI_JUDGE_PROVIDER_ID:config.judge.providerId,AI_JUDGE_STUB_MODE:'skip'},fetchImpl)
summary.model=client.id
try{
 assert(!/stub/.test(client.id),'A real configured Judge is required')
 if(values.run){
  const request=judgeBankRequest(bankRoot,row)
  const runs=[]
  for(current=1;current<=3;current++){
   const judged=await client.judge(request),receipt=receipts.find(r=>r.index===current);assert(receipt,'Missing original successful response evidence')
   runs.push({id:randomUUID(),idSource:'client-generated-local-run-id',providerResponseId:receipt.providerResponseId,model:client.id,providerModel:receipt.providerModel,rubricSha256:row.rubric.sha256,imageHashes:row.images.map(i=>i.sha256),response:{path:receipt.path,sha256:receipt.sha256},requestSha256:receipt.requestSha256,rating:judged.rating,ratingMax:judged.ratingMax,usageTokens:receipt.usageTokens})
   summary.runs=runs;summary.completedRequests=runs.length;console.log('Completed real Judge request '+current)
  }
  assert.equal(new Set(runs.map(r=>r.requestSha256)).size,1,'Repeated inputs changed')
  const grades=runs.map(r=>5*r.rating/r.ratingMax);summary.normalizedGrades=grades;summary.range=Math.max(...grades)-Math.min(...grades)
  const ids=runs.map(r=>r.providerResponseId).filter(Boolean);summary.providerIdsUnique=ids.length===3?new Set(ids).size===3:null
  summary.usageTokens=runs.every(r=>r.usageTokens!==null)?runs.reduce((n,r)=>n+r.usageTokens!,0):null
  summary.status='three-real-responses-recorded-not-calibrated'
 }
}catch(error){summary.status='failed-stopped';summary.errorType=error instanceof Error?error.name:'Error';process.exitCode=1}
finally{summary.receipts=receipts;summary.finishedAt=new Date().toISOString();summary.limitations=['Single calibration case only; not 30-case calibration or independent validation','No reviewer labels, agreement statistics, business approval or policy generated','Same JudgeClient system protocol; candidate source and declared capture context supplied as evidence','Local run IDs are not provider invocation IDs; missing provider IDs stay null','No credentials or request headers recorded; upstream error bodies never saved'];writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log('Judge repetition pilot: '+summary.status+'\nEvidence: '+join(output,'summary.json'))}
