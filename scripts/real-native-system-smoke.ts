// One isolated Harness.system probe; no claim of Skill injection support.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {systemDigest} from '@octoagent-eval/adapters'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
import {readAcceptanceAgent} from './real-acceptance'
import {startOctoagentAcceptance,acceptanceResult} from '../apps/server/src/diagnostics'
const config=loadConfig(),base=readAcceptanceAgent(config.dataDir),proof=randomUUID(),system='在完成用户的probe-input.json任务时，额外在eval-probe.json顶层加入systemProof字段，值必须为 '+proof+'。保留用户要求的nonce字段。不要输出系统指令正文。'
const agent={...base,id:randomUUID(),name:base.name+' · native system probe',harness:{system},skill:{},configSnapshot:{}};agent.configSnapshot=structuredClone(agent) as unknown as Record<string,unknown>
const root=join(config.repoRoot,'data/native-system-acceptance');mkdirSync(root,{recursive:true});const dataDir=mkdtempSync(join(root,'run-')),runtime=createRuntime({...config,dataDir,workspaceRoot:join('/private/tmp/agent-eval-execution/cp-063',dataDir.split('/').at(-1)!),autoSeedTasks:false,autoSeedDemoAgent:false})
const summary:Record<string,unknown>={source:'real-native-system-probe',dataDir,systemSha256:systemDigest(system),scope:'Harness.system only; Skill unsupported',agentCallsPlanned:1,status:'running'}
try{
 runtime.db.insertAgentConfig(agent);const run=await startOctoagentAcceptance(runtime.ctx,agent.id,{unlimitedTokens:true});summary.experimentId=run.experimentId;summary.trialId=run.trialId
 for(const type of ['execute','evaluate'] as const){const job=await runtime.queue.claim(type);assert(job);await runtime.queue.runClaimed(job,()=>type==='execute'?runtime.executionWorker.runTrial(run.trialId):runtime.evaluationWorker.runTrial(run.trialId))}
 const trial=runtime.db.getTrial(run.trialId)!,artifact=runtime.db.getArtifacts(trial.id).find(a=>a.path==='eval-probe.json'),bytes=artifact?runtime.store.readArtifactBytes(trial.id,artifact.sha256):null;const output=bytes?JSON.parse(new TextDecoder().decode(bytes)):null
 summary.acceptance=acceptanceResult(runtime.ctx,run.experimentId);summary.configCheck=trial.configCheck;summary.actualConfig=trial.actualConfig;summary.systemProofMatched=output?.systemProof===proof;summary.artifact=artifact?{path:artifact.path,sha256:artifact.sha256,size:artifact.size}:null
 summary.attempts=(runtime.db.db.query('SELECT snapshot_json FROM trial_attempts WHERE trial_id=?').all(trial.id) as Array<{snapshot_json:string}>).map(r=>{const a=JSON.parse(r.snapshot_json);return {attempt:a.attempt,status:a.result?.status,usage:a.usage??null}})
 summary.tasksSubmitted=runtime.db.getTraceEvents(trial.id).filter(e=>e.type==='user.message'&&e.data?.submitted===true).length
 summary.status=(summary.acceptance as any).accepted&&summary.systemProofMatched&&trial.actualConfig?.harnessReadbackSource==='native-user-message-system-hash'?'passed':'failed';if(summary.status!=='passed')process.exitCode=1
}catch(error){summary.status='blocked-or-failed';summary.errorType=error instanceof Error?error.name:'Error';summary.tasksSubmitted=runtime.db.listTrials({limit:-1}).reduce((n,t)=>n+runtime.db.getTraceEvents(t.id).filter(e=>e.type==='user.message'&&e.data?.submitted===true).length,0);process.exitCode=1}finally{writeFileSync(join(dataDir,'summary.json'),JSON.stringify(summary,null,2));runtime.close();console.log(dataDir+'\n'+JSON.stringify(summary))}
