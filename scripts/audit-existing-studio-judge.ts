// One explicit evaluator-only real call on existing artifacts. Never executes Agent or publishes.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
const root=resolve(import.meta.dir,'..'),dataDir=join(root,'data/studio-acceptance/run-p5DzNO'),source=JSON.parse(readFileSync(join(dataDir,'summary.json'),'utf8'));assert.equal(source.source,'real-octoagent-studio-table');assert.equal(source.results.length,1)
const parent=join(root,'data/goal-acceptance/CP-060/real-audit');mkdirSync(parent,{recursive:true});const folder=mkdtempSync(join(parent,'run-')),hash=(b:string|Uint8Array)=>createHash('sha256').update(b).digest('hex')
const runtime=createRuntime({...loadConfig(),dataDir,workspaceRoot:source.workspaceRoot},{seed:false}),trialId=source.results[0].trialId
try{
 const trial=runtime.db.getTrial(trialId)!;assert.equal(trial.status,'done');assert.equal(trial.configCheck,'ok');assert.equal(trial.taskVersionId,'STUDIO-L3-001');assert.equal(trial.taskVersion,2)
 const before=runtime.db.db.query('SELECT id,report_json FROM evaluation_runs ORDER BY rowid').all() as Array<{id:string;report_json:string}>,attempts=JSON.stringify(runtime.db.db.query('SELECT * FROM trial_attempts ORDER BY attempt_no').all())
 assert(!runtime.db.db.query("SELECT id FROM evidence WHERE ref LIKE 'judge-call:%' LIMIT 1").get(),'This real audit already ran; do not repeat')
 await runtime.evaluationWorker.runTrial(trialId)
 const row=runtime.db.db.query('SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1').get(trialId) as {id:string;report_json:string};assert(!before.some(r=>r.id===row.id));const report=JSON.parse(row.report_json)
 const calls=report.records.flatMap((r:any)=>r.evidence.filter((e:any)=>e.ref.startsWith('judge-call:')).map((e:any)=>e.content));assert.equal(calls.length,1)
 const call=calls[0];assert.equal(call.httpStatus,200);assert(call.responseRef);const responseHash=call.responseRef.split('/').at(-1),response=runtime.store.readEvidence(trialId,responseHash)!;assert(response);assert.equal(hash(response.bytes),call.responseSha256)
 const raw=JSON.parse(new TextDecoder().decode(response.bytes));assert.equal(call.providerResponseId,raw.id);assert.equal(call.model,raw.model);assert.equal(call.totalTokens,Number.isSafeInteger(raw.usage?.total_tokens)?raw.usage.total_tokens:null)
 for(const old of before)assert.equal((runtime.db.db.query('SELECT report_json FROM evaluation_runs WHERE id=?').get(old.id) as {report_json:string}).report_json,old.report_json)
 assert.equal(JSON.stringify(runtime.db.db.query('SELECT * FROM trial_attempts ORDER BY attempt_no').all()),attempts);assert.equal(report.formal,false)
 const summary={status:'real-judge-audit-verified-formal-still-unverified',dataDir,trialId,newEvaluationRunId:row.id,executionCalls:0,judgeHttpAttemptsObserved:calls.length,calls,historicalEvaluations:before.map(r=>({id:r.id,sha256:hash(r.report_json),preserved:true})),attemptsPreserved:true,verdict:report.verdict,formal:report.formal,combinedUsageTokens:null,monetaryCost:null,limitations:['New evaluator call, not provider billing confirmation','Old CP059 Judge usage still unknown; no backfill','Not a formal calibration approval or Agent retest']}
 writeFileSync(join(folder,'summary.json'),JSON.stringify(summary,null,2));console.log(folder+'\n'+JSON.stringify(summary))
}finally{runtime.close()}
