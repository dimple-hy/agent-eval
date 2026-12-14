import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {calibrationBankSchema,createJudgeClientFromEnv} from '@octoagent-eval/evaluator'
import {judgeBankRequest} from './judge-bank-request'
const root=resolve(import.meta.dir,'..'),bankRoot=join(root,'data/judge-calibration/rendered-bank-v1'),bank=calibrationBankSchema.parse(JSON.parse(readFileSync(join(bankRoot,'bank.json'),'utf8'))),audit=JSON.parse(readFileSync(join(root,'data/judge-calibration/pilot-audits/run-fkS7ym/summary.json'),'utf8')),results=[]
for(const pilot of audit.accepted){
 const row=bank.cases.find(c=>c.id===pilot.caseId);assert(row)
 const folder=join(root,'data/judge-calibration/repetition-pilots',pilot.directory),original=readFileSync(join(folder,'run-1-request.json'),'utf8'),raw=JSON.parse(readFileSync(join(folder,'run-1-response.json'),'utf8'));let captured=''
 const client=createJudgeClientFromEnv({AI_JUDGE_BASE_URL:'http://local-replay.invalid/v1',AI_JUDGE_API_KEY:'TEST-ONLY-NOT-A-CREDENTIAL',AI_JUDGE_MODEL:audit.requestedModels[0]},(async(_input,init)=>{captured=String(init?.body);return Response.json(raw)}) as typeof fetch)
 await client.judge(judgeBankRequest(bankRoot,row));assert.equal(captured,original,'Shared request differs from original: '+row.id)
 results.push({id:row.id,originalRequestSha256:createHash('sha256').update(original).digest('hex'),byteIdentical:true})
}
assert.equal(results.length,10);writeFileSync(join(root,'data/goal-acceptance/CP-037/request-parity.json'),JSON.stringify({source:'local-request-replay-not-new-model-calls',modelCalls:0,results},null,2));console.log('10 historical request bodies reproduced byte-for-byte; zero network calls')
