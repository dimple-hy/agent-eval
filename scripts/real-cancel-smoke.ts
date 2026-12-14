import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { loadConfig } from "../apps/server/src/config"
import { createRuntime } from "../apps/server/src/runtime"
import { startOctoagentAcceptance } from "../apps/server/src/diagnostics"
import { readAcceptanceAgent } from "./real-acceptance"

const {values}=parseArgs({options:{"base-url":{type:"string"},"agent-id":{type:"string"},"unlimited-tokens":{type:"boolean"},"budget-fault":{type:"boolean"}}})
assert(!(values["budget-fault"] && values["unlimited-tokens"]),"Fault cap and unlimited tokens are mutually exclusive")
const config=loadConfig(),baseURL=values["base-url"]??config.octoagent.baseURL
assert(baseURL,"Configure OctoAgent URL")
const agent=readAcceptanceAgent(config.dataDir,values["agent-id"])
const root=join(config.repoRoot,values["budget-fault"]?"data/budget-acceptance":"data/cancellation-acceptance")
mkdirSync(root,{recursive:true})
const dataDir=mkdtempSync(join(root,"run-"))
const runtime=createRuntime({...config,dataDir,autoSeedDemoAgent:false,autoSeedTasks:false,octoagent:{...config.octoagent,baseURL}})
runtime.db.insertAgentConfig(agent)
const server=runtime.app.listen(0,"127.0.0.1")
const summary:Record<string,unknown>={source:values["budget-fault"]?"real-octoagent-budget-fault":"real-octoagent-cancellation",startedAt:new Date().toISOString(),dataDir,status:"running",tasksSubmitted:0}
let executing:Promise<void>|undefined,trialId:string|undefined
async function wait<T>(label:string,read:()=>Promise<T|undefined>,timeout=10000):Promise<T> {
  const end=Date.now()+timeout
  while(Date.now()<end){const value=await read();if(value!==undefined)return value;await Bun.sleep(100)}
  throw new Error(label)
}
const abort=()=>{if(trialId)runtime.executionWorker.abort(trialId)}
process.once("SIGINT",abort);process.once("SIGTERM",abort)
try {
  summary.phase="listener"
  await new Promise<void>((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)})
  summary.phase="preflight"
  const run=await startOctoagentAcceptance(runtime.ctx,agent.id,{unlimitedTokens:values["unlimited-tokens"]})
  trialId=run.trialId
  summary.experimentId=run.experimentId;summary.trialId=trialId
  const job=await runtime.queue.claim("execute")
  assert(job)
  executing=runtime.queue.runClaimed(job,()=>runtime.executionWorker.runTrial(run.trialId))
  summary.phase="submitted"
  await wait("submission",async()=>runtime.db.getTraceEvents(run.trialId).some(event=>event.type==="user.message" && event.data?.submitted===true)?true:undefined)
  const directory=runtime.db.getTrial(run.trialId)!.workspaceDir!
  const headers={"x-opencode-directory":directory,...(config.octoagent.apiKey?{authorization:"Bearer "+config.octoagent.apiKey}:{})}
  async function remote(path:string) {
    const response=await fetch(baseURL!.replace(/\/$/,"")+path,{headers,signal:AbortSignal.timeout(5000)})
    assert(response.ok,"Remote observation HTTP failed")
    return response.json() as Promise<unknown>
  }
  const rows=await remote("/session?directory="+encodeURIComponent(directory))
  assert(Array.isArray(rows),"Session list protocol")
  const sessions=rows.filter((row:{directory?:string})=>row.directory===directory)
  assert.equal(sessions.length,1,"Fresh workspace must have exactly one remote session")
  const sessionId=sessions[0].id as string
  assert.equal(typeof sessionId,"string")
  summary.sessionHash=createHash("sha256").update(sessionId).digest("hex")
  async function status() {
    const states=await remote("/session/status")
    assert(states && typeof states==="object" && !Array.isArray(states),"Status protocol")
    const entry=(states as Record<string,{type?:string}>)[sessionId]
    return entry?.type??(!Object.hasOwn(states,sessionId)?"not-listed":"unknown")
  }
  summary.phase="remote-busy"
  summary.remoteBefore=await wait("busy",async()=>await status()==="busy"?"busy":undefined)
  if(values["budget-fault"]) {
    summary.fault={observedTokenCap:10000,scope:"this isolated fault experiment only",hardProviderLimit:false,normalExperiments:"unlimited when explicitly selected"}
  } else {
  const address=server.address()
  assert(address && typeof address!=="string")
  const response=await fetch(`http://127.0.0.1:${address.port}/api/experiments/${run.experimentId}/stop`,
    {method:"POST",headers:{"content-type":"application/json"},body:"{}",signal:AbortSignal.timeout(10000)})
  summary.stopHTTPStatus=response.status
  assert(response.ok,"Platform stop failed")
  }
  summary.phase="local-settlement"
  await executing
  const trial=runtime.db.getTrial(run.trialId)!
  assert.equal(trial.status,values["budget-fault"]?"budget-exceeded":"aborted")
  const ack=runtime.db.getTraceEvents(run.trialId).find(event=>event.type==="session.end")?.data?.remoteAbortAcknowledged
  summary.remoteAbortAcknowledged=ack??null
  assert.equal(ack,true,"Remote HTTP abort acknowledgement missing")
  const evaluation=await runtime.queue.claim("evaluate")
  assert(evaluation)
  await runtime.queue.runClaimed(evaluation,()=>runtime.evaluationWorker.runTrial(run.trialId))
  assert(runtime.db.getTrial(run.trialId)?.evaluatedAt)
  assert.equal(runtime.db.getExperiment(run.experimentId)?.status,values["budget-fault"]?"completed":"stopped")
  summary.phase="remote-settlement"
  summary.remoteAfter=await wait("remote idle",async()=>{const value=await status();return value==="idle"||value==="not-listed"?value:undefined})
  const attempts=runtime.db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=?").all(run.trialId) as Array<{snapshot_json:string}>
  assert.equal(attempts.length,1)
  summary.attempts=attempts.map(row=>{const value=JSON.parse(row.snapshot_json);return {attempt:value.attempt,status:value.result?.status,usage:value.usage??null}})
  if(values["budget-fault"]) {
    const attempt=JSON.parse(attempts[0]!.snapshot_json)
    assert(typeof attempt.usage?.tokens==="number" && attempt.usage.tokens>10000,"Must actually observe exceeded tokens")
    const end=runtime.db.getTraceEvents(run.trialId).find(event=>event.type==="session.end")
    assert.equal(end?.data?.status,"budget-exceeded")
    assert.equal(end?.data?.tokens,attempt.usage.tokens)
    summary.observedTokens=attempt.usage.tokens
  }
  summary.localTrialStatus=runtime.db.getTrial(run.trialId)?.status
  summary.experimentStatus=runtime.db.getExperiment(run.experimentId)?.status
  summary.evaluationRuns=runtime.db.db.query("SELECT id,created_at FROM evaluation_runs WHERE trial_id=?").all(run.trialId)
  summary.idleContract="Native SessionStatus removes idle entries; this session was observed busy before stop, then no longer listed after acknowledged abort."
  summary.status="passed"
} catch(error) {
  summary.status="failed";summary.errorType=error instanceof Error?error.name:"Error";process.exitCode=1
} finally {
  abort()
  await executing?.catch(()=>{})
  if(trialId)summary.tasksSubmitted=runtime.db.getTraceEvents(trialId).filter(event=>event.type==="user.message" && event.data?.submitted===true).length
  process.removeListener("SIGINT",abort);process.removeListener("SIGTERM",abort)
  await new Promise<void>(resolve=>server.close(()=>resolve()))
  runtime.close()
  summary.finishedAt=new Date().toISOString()
  writeFileSync(join(dataDir,"summary.json"),JSON.stringify(summary,null,2))
  console.log(`Real cancellation: ${summary.status}\nEvidence: ${join(dataDir,"summary.json")}`)
}
