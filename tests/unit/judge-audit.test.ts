import {test,expect} from 'bun:test'
import {createAuditedJudgeClient,createOpenAIJudgeClient,createJudgeClientFromEnv,judgeAuditEvidence} from '@octoagent-eval/evaluator'
const rating={rating:4,ratingMax:5,rationale:'TEST',issues:[],confidence:'high'},req={task:{name:'TEST',prompt:'TEST ONLY'} as any,evidenceSummary:'TEST ONLY'},raw=(tokens:unknown=17)=>JSON.stringify({id:'TEST-response',model:'TEST-backend',usage:{total_tokens:tokens},choices:[{message:{content:JSON.stringify(rating)}}]})
const factory=(f:typeof fetch)=>createOpenAIJudgeClient({baseURL:'https://judge.test/v1',apiKey:'TEST-SECRET-HEADER',model:'TEST-model',fetchImpl:f})
test('原请求/评分不变，原响应字节及用量独立归档，不存headers',async()=>{
 let body='';const response=raw(),client=createAuditedJudgeClient(factory,(async(_url:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>{body=String(init?.body);return new Response(response)}) as unknown as typeof fetch)
 const output=await client.judge(req);let originalBody='';const original=await factory((async(_url:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>{originalBody=String(init?.body);return new Response(response)}) as unknown as typeof fetch).judge(req);expect(body).toBe(originalBody);expect(JSON.parse(JSON.stringify(output))).toEqual(original);expect(JSON.parse(JSON.stringify(output))).toEqual(rating)
 const saved:Uint8Array[]=[],e=await judgeAuditEvidence(output,async(_n,b)=>{saved.push(b);return 'TEST-response-ref'}),log=e[0]!.content as any
 expect(log.totalTokens).toBe(17);expect(log.providerResponseId).toBe('TEST-response');expect(log.providerBillingConfirmed).toBe(false);expect(Buffer.from(saved[0]!).toString()).toBe(response)
 const {createHash}=await import('node:crypto');expect(log.requestSha256).toBe(createHash('sha256').update(body).digest('hex'));expect(JSON.stringify(e)).not.toContain('TEST-SECRET-HEADER')
})
test('未知/非法总量保留null，真实0不变0以外也不推断金额',async()=>{
 for(const [tokens,expected] of [[undefined,null],[-1,null],[1.5,null],['17',null],[0,0]] as const){const c=createAuditedJudgeClient(factory,(async()=>new Response(tokens===undefined?JSON.stringify({choices:[{message:{content:JSON.stringify(rating)}}]}):raw(tokens))) as unknown as typeof fetch),e=await judgeAuditEvidence(await c.judge(req));expect((e[0]!.content as any).totalTokens).toBe(expected);expect((e[0]!.content as any).monetaryCost).toBeNull()}
})
test('HTTP失败及网络错误不保存敏感错误正文，2xx评分解析失败仍保存原响应用量',async()=>{
 for(const [response,expectedStatus,expectedTokens,files] of [[new Response('TEST-SECRET-ERROR',{status:401}),401,null,0],[new Response(JSON.stringify({usage:{total_tokens:9},choices:[]})),200,9,1]] as const){const c=createAuditedJudgeClient(factory,(async()=>response) as unknown as typeof fetch);let error:unknown;try{await c.judge(req)}catch(e){error=e};expect(String(error)).not.toContain('TEST-SECRET-ERROR');const saved:Uint8Array[]=[],e=await judgeAuditEvidence(error,async(_n,b)=>{saved.push(b);return 'TEST-ref'});expect((e[0]!.content as any).httpStatus).toBe(expectedStatus);expect((e[0]!.content as any).totalTokens).toBe(expectedTokens);expect(saved).toHaveLength(files)}
 const c=createAuditedJudgeClient(factory,(async()=>{throw new TypeError('TEST-SECRET-NETWORK')}) as unknown as typeof fetch);let error;try{await c.judge(req)}catch(e){error=e};expect(String(error)).not.toContain('TEST-SECRET-NETWORK');expect((await judgeAuditEvidence(error))[0]!.content).toMatchObject({httpStatus:null,totalTokens:null,errorType:'TypeError'})
})
test('提供方配置GET不入归档，并行调用不会串用响应或用量',async()=>{
 const env={AI_JUDGE_PROVIDER_CONFIG_URL:'http://127.0.0.1:54705/config',AI_JUDGE_PROVIDER_ID:'TEST',AI_JUDGE_MODEL:'TEST-model'},fetchImpl=(async(url:any,init:any)=>String(url).endsWith('/config')?new Response(JSON.stringify({provider:{TEST:{options:{baseURL:'https://judge.test/v1',apiKey:'TEST-CONFIG-SECRET'}}}})):new Response(raw(JSON.parse(init.body).messages[1].content[0].text.includes('alpha')?21:34))) as unknown as typeof fetch
 const c=createAuditedJudgeClient(f=>createJudgeClientFromEnv(env,f),fetchImpl),outputs=await Promise.all([c.judge({...req,evidenceSummary:'alpha'}),c.judge({...req,evidenceSummary:'beta'})])
 const logs=await Promise.all(outputs.map(o=>judgeAuditEvidence(o)));expect(logs.map(e=>(e[0]!.content as any).totalTokens)).toEqual([21,34]);expect(logs.every(e=>e.length===1)).toBe(true);expect(JSON.stringify(logs)).not.toContain('TEST-CONFIG-SECRET')
})

test('评价器成功及评分解析失败都持久化调用证据，校准门禁保持不批准',async()=>{
 const {createBuiltinRegistry,createStubJudgeClient}=await import('@octoagent-eval/evaluator')
 for(const valid of [true,false]){
 const c=createAuditedJudgeClient(factory,(async()=>new Response(valid?raw():JSON.stringify({usage:{total_tokens:12},choices:[]}))) as unknown as typeof fetch),evaluator=createBuiltinRegistry({judge:c}).get('vlm-judge'),saved:Uint8Array[]=[]
 const result=await evaluator.evaluate({task:{...req.task,expected:{}},trial:{},criterion:{params:{rubricText:'TEST'}},trace:[],artifacts:[],saveEvidence:async(_n:string,b:Uint8Array)=>{saved.push(b);return 'TEST-archive'}} as any)
 expect(evaluator.version).toBe('1.3.0');expect(result.status).toBe(valid?'passed':'skipped');expect(saved).toHaveLength(1);expect(result.evidence.some(e=>e.ref==='judge-call:1')).toBe(true)
 if(valid)expect((result.evidence.find(e=>e.type==='reason')!.content as any).calibration.status).toBe('unverified')
 }
})
