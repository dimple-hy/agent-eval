import {createHash} from 'node:crypto'
import type {EvaluationResult} from '@octoagent-eval/protocol'
import type {JudgeClient} from './judge-client'
const auditKey=Symbol('client-http-judge-audit')
interface Call {
 source:'client-http-observation';requestSha256:string|null;httpStatus:number|null;durationMs:number;responseSha256:string|null
 providerResponseId:string|null;model:string|null;totalTokens:number|null;errorType:string|null;responseBytes?:Uint8Array
}
function calls(value:unknown):Call[]{return typeof value==='object'&&value!==null?(value as {[auditKey]?:Call[]})[auditKey]??[]:[]}
const hash=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex')
const safeTokens=(x:unknown):number|null=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null
/** One fetch observer per judge() invocation. Never captures provider config GETs, URLs or headers. */
export function createAuditedJudgeClient(factory:(fetchImpl:typeof fetch)=>JudgeClient,fetchImpl:typeof fetch=fetch):JudgeClient {
 const id=factory(fetchImpl).id
 return {id,async judge(request){
  const records:Call[]=[]
  const observed=Object.assign(async(input:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>{
   const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url),method=init?.method??(input instanceof Request?input.method:'GET')
   if(method.toUpperCase()!=='POST'||!url.pathname.endsWith('/chat/completions'))return fetchImpl(input,init)
   const started=Date.now(),record:Call={source:'client-http-observation',requestSha256:typeof init?.body==='string'?hash(init.body):null,httpStatus:null,durationMs:0,responseSha256:null,providerResponseId:null,model:null,totalTokens:null,errorType:null};records.push(record)
   try{
    const response=await fetchImpl(input,init);record.httpStatus=response.status
    if(response.ok){const bytes=new Uint8Array(await response.clone().arrayBuffer());record.responseBytes=bytes;record.responseSha256=hash(bytes)
     try{const json=JSON.parse(new TextDecoder().decode(bytes));record.providerResponseId=typeof json.id==='string'?json.id:null;record.model=typeof json.model==='string'?json.model:null;record.totalTokens=safeTokens(json.usage?.total_tokens)}catch{/* Raw successful bytes still retained when parsing fails. */}
    }
    return response
   }catch(error){record.errorType=error instanceof Error&&/^[A-Za-z]+Error$/.test(error.name)?error.name:'Error';throw error}
   finally{record.durationMs=Date.now()-started}
  },{preconnect:fetchImpl.preconnect?.bind(fetchImpl)??fetch.preconnect.bind(fetch)})
  try{const output=await factory(observed).judge(request);return {...output,[auditKey]:records}}
  catch(error){const last=records.at(-1);if(last&&!last.errorType)last.errorType=last.httpStatus!==null&&last.httpStatus>=200&&last.httpStatus<300?'JudgeOutputError':'JudgeHTTPError';const safe=new Error('Judge调用或评分解析失败');Object.assign(safe,{[auditKey]:records});throw safe}
 }}
}
/** Archive 2xx original bytes only. Failure bodies/config credentials are deliberately not retained. */
export async function judgeAuditEvidence(value:unknown,save?: (name:string,bytes:Uint8Array,mime:string)=>Promise<string>):Promise<EvaluationResult['evidence']>{
 const evidence:EvaluationResult['evidence']=[]
 for(const [index,record] of calls(value).entries()){
  const {responseBytes,...metadata}=record
  const ref=responseBytes&&save?await save('judge-response-'+(index+1)+'.json',responseBytes,'application/json'):null
  evidence.push({type:'log',ref:'judge-call:'+String(index+1),content:{...metadata,responseRef:ref,providerBillingConfirmed:false,monetaryCost:null}})
  if(ref)evidence.push({type:'file',ref,content:{sha256:record.responseSha256,role:'original-judge-http-response'}})
 }
 return evidence
}
