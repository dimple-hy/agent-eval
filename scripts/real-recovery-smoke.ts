import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { Database } from "bun:sqlite"
import { loadConfig } from "../apps/server/src/config"
import { readAcceptanceAgent } from "./real-acceptance"

const {values}=parseArgs({options:{"base-url":{type:"string"},"agent-id":{type:"string"},"unlimited-tokens":{type:"boolean"}}})
const config=loadConfig(),remoteBase=values["base-url"]??config.octoagent.baseURL
assert(remoteBase,"Configure OctoAgent URL")
const agent=readAcceptanceAgent(config.dataDir,values["agent-id"])
const root=join(config.repoRoot,"data/recovery-acceptance")
mkdirSync(root,{recursive:true})
const dataDir=mkdtempSync(join(root,"run-"))
const port=await new Promise<number>((resolve,reject)=>{const probe=createServer();probe.once("error",reject);probe.listen(0,"127.0.0.1",()=>{
  const address=probe.address();assert(address && typeof address!=="string");probe.close(()=>resolve(address.port))})})
const base=`http://127.0.0.1:${port}/api`
const children:ReturnType<typeof Bun.spawn>[]=[]
const events:unknown[]=[]
const summary:Record<string,unknown>={source:"real-octoagent-process-recovery",startedAt:new Date().toISOString(),dataDir,status:"running",events,tasksSubmitted:0}
let workspace:string|undefined,sessionId:string|undefined,trialId:string|undefined
function start() {
  const child=Bun.spawn([process.execPath,"run","apps/server/src/index.ts"],{cwd:config.repoRoot,
    env:{...process.env,PORT:String(port),EVAL_DATA_DIR:dataDir,AUTO_SEED_TASKS:"false",AUTO_SEED_DEMO_AGENT:"false",OCTOAGENT_BASE_URL:remoteBase},
    stdout:Bun.file(join(dataDir,`platform-${children.length}.log`)),stderr:Bun.file(join(dataDir,`platform-${children.length}.stderr.log`))})
  children.push(child);events.push({action:"start-owned-platform",pid:child.pid,at:Date.now()});return child
}
async function wait<T>(label:string,read:()=>Promise<T|undefined>,timeout=15000,interval=100):Promise<T> {
  const end=Date.now()+timeout
  while(Date.now()<end){const value=await read();if(value!==undefined)return value;await Bun.sleep(interval)}
  throw new Error(label)
}
async function api(path:string,body?:unknown) {
  const response=await fetch(base+path,{signal:AbortSignal.timeout(10000),...(body===undefined?{}:{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})})
  assert(response.ok,"Platform HTTP failed: "+path)
  return response.json() as Promise<any>
}
async function ready(){await wait("platform readiness",async()=>{try{return (await api("/health")).ok?true:undefined}catch{return undefined}})}
async function remote(path:string,method="GET") {
  assert(workspace)
  const response=await fetch(remoteBase!.replace(/\/$/,"")+path,{method,signal:AbortSignal.timeout(5000),headers:{"x-opencode-directory":workspace,
    ...(config.octoagent.apiKey?{authorization:"Bearer "+config.octoagent.apiKey}:{})}})
  assert(response.ok,"Remote observation HTTP failed")
  return method==="GET"?response.json() as Promise<any>:{httpStatus:response.status}
}
async function sessions(){const rows=await remote("/session?directory="+encodeURIComponent(workspace!));assert(Array.isArray(rows));return rows.filter((row:{directory?:string})=>row.directory===workspace)}
async function remoteStatus(){const states=await remote("/session/status");assert(states && typeof states==="object" && !Array.isArray(states));return states[sessionId!]?.type??(!Object.hasOwn(states,sessionId!)?"not-listed":"unknown")}
try {
  summary.phase="platform-start"
  let server=start();await ready()
  const selected=await api("/agents",{name:"真实恢复验收",kind:"agent",adapter:"octoagent",modelProviderId:agent.modelProviderId,modelId:agent.modelId,
    harness:agent.harness,skill:agent.skill,capabilities:agent.capabilities})
  const run=await api("/diagnostics/octoagent/acceptance",{agentConfigId:selected.agent.id,unlimitedTokens:values["unlimited-tokens"]===true})
  trialId=run.trialId;summary.trialId=trialId;summary.experimentId=run.experimentId
  summary.phase="remote-busy"
  await wait("real submission",async()=>{
    const detail=await api(`/trials/${trialId}`)
    workspace=detail.trial.workspaceDir
    return detail.traceEvents.some((event:{type:string;data?:{submitted?:boolean}})=>event.type==="user.message" && event.data?.submitted)?true:undefined
  })
  const before=await sessions();assert.equal(before.length,1);sessionId=before[0].id
  assert.equal(typeof sessionId,"string")
  summary.sessionHash=createHash("sha256").update(sessionId!).digest("hex")
  summary.remoteBefore=await wait("busy",async()=>await remoteStatus()==="busy"?"busy":undefined)
  summary.phase="platform-kill"
  server.kill("SIGKILL");await server.exited
  events.push({action:"SIGKILL-owned-platform",pid:server.pid,at:Date.now()})
  server=start();await ready()
  summary.phase="natural-lease-expiry"
  console.log("Real session was busy; owned platform killed and restarted. Waiting for natural 60-second lease expiry.")
  const detail=await wait("lease recovery",async()=>{const value=await api(`/trials/${trialId}`);return value.trial.evaluatedAt?value:undefined},85000,500)
  assert.equal(detail.trial.status,"failed")
  assert.equal(detail.trial.agentError?.kind,"infra_error")
  assert.match(detail.trial.agentError?.message??"",/远端会话状态未知/)
  assert.equal(detail.attempts.length,1)
  assert.equal(detail.attempts[0].result.status,"failed")
  assert.equal(detail.attempts[0].usage,undefined)
  assert.equal(detail.evaluationRuns.length,1)
  const report=await api(`/evaluation-runs/${detail.evaluationRuns[0].id}`)
  assert.equal(report.verdict,"unverified")
  assert.equal(report.formal,false)
  const after=await sessions();assert.equal(after.length,1);assert.equal(after[0].id,sessionId)
  const health=await api("/health")
  assert.equal(health.workers.queue.pending,0);assert.equal(health.workers.queue.active,0)
  const db=new Database(join(dataDir,"eval.db"),{readonly:true})
  try {
    const jobs=db.query("SELECT type,status,attempts FROM jobs WHERE json_extract(payload_json,'$.trialId')=? ORDER BY created_at").all(trialId!)
    summary.jobs=jobs
    assert.equal(jobs.filter((row:any)=>row.type==="execute").length,1)
    assert.equal((jobs.find((row:any)=>row.type==="execute") as {attempts:number}).attempts,1)
    summary.tasksSubmitted=(db.query("SELECT count(*) n FROM trace_events WHERE trial_id=? AND type='user.message' AND json_extract(data_json,'$.submitted')=1").get(trialId!) as {n:number}).n
    assert.equal(summary.tasksSubmitted,1)
  } finally {db.close()}
  summary.localStatus=detail.trial.status;summary.verdict=report.verdict;summary.formal=report.formal;summary.evaluationRunId=detail.evaluationRuns[0].id
  summary.usage=null
  const output=join(workspace!,"eval-probe.json")
  summary.unarchivedOutput=existsSync(output)?{found:true,sha256:createHash("sha256").update(readFileSync(output)).digest("hex")}:{found:false}
  summary.preservedTraceCounts=Object.fromEntries([...new Set(detail.traceEvents.map((event:{type:string})=>event.type))].map(type=>[String(type),detail.traceEvents.filter((event:{type:string})=>event.type===type).length]))
  summary.status="passed"
} catch(error) {summary.status="failed";summary.errorType=error instanceof Error?error.name:"Error";process.exitCode=1}
finally {
  if(sessionId && workspace) {
    try {
      const state=await remoteStatus();summary.remoteAfterRecovery=state
      if(state==="busy"||state==="retry") {await remote(`/session/${encodeURIComponent(sessionId)}/abort`,"POST");summary.remoteCleanup="abort-acknowledged"}
      summary.remoteAfterCleanup=await wait("remote cleanup",async()=>{const value=await remoteStatus();return value==="idle"||value==="not-listed"?value:undefined})
    } catch {summary.remoteCleanup="unverified";summary.status="failed";process.exitCode=1}
  }
  for(const child of children)if(child.exitCode===null && child.signalCode===null){child.kill("SIGTERM");await child.exited;events.push({action:"stop-owned-platform",pid:child.pid,at:Date.now()})}
  summary.finishedAt=new Date().toISOString()
  writeFileSync(join(dataDir,"summary.json"),JSON.stringify(summary,null,2))
  console.log(`Real process recovery: ${summary.status}\nEvidence: ${join(dataDir,"summary.json")}`)
}
