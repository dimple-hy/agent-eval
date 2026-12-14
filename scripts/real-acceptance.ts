import { Database } from "bun:sqlite"
import { connect } from "node:net"
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import type { AgentConfig } from "@octoagent-eval/protocol"
import { loadConfig } from "../apps/server/src/config"
import { createRuntime, type Runtime } from "../apps/server/src/runtime"
import { AcceptanceError, acceptanceResult, startOctoagentAcceptance } from "../apps/server/src/diagnostics"

/** Read-only: never migrates or changes the user's configured database. */
export function readAcceptanceAgent(dataDir:string,agentId?:string):AgentConfig {
  const file=join(dataDir,"eval.db")
  if(!existsSync(file)) throw new Error("No configured database. Register an OctoAgent in the platform first.")
  const db=new Database(file,{readonly:true})
  try {
    const rows=db.query("SELECT * FROM agent_configs WHERE adapter='octoagent'").all() as Array<Record<string,unknown>>
    const selected=agentId ? rows.find(row=>row.id===agentId) : rows.length===1 ? rows[0] : undefined
    if(!selected) throw new Error(agentId ? "Selected OctoAgent does not exist." : "Select exactly one real OctoAgent with --agent-id; names do not determine adapter type.")
    const agent:AgentConfig={id:String(selected.id),name:String(selected.name),kind:String(selected.kind),adapter:"octoagent",
      modelProviderId:selected.model_provider_id ? String(selected.model_provider_id) : undefined,
      modelId:selected.model_id ? String(selected.model_id) : undefined,
      harness:JSON.parse(String(selected.harness_json)),skill:JSON.parse(String(selected.skill_json)),
      capabilities:JSON.parse(String(selected.capabilities_json)),version:Number(selected.version),createdAt:Number(selected.created_at),configSnapshot:{}}
    agent.configSnapshot=structuredClone(agent) as unknown as Record<string,unknown>
    return agent
  } finally {db.close()}
}

export async function probeAcceptanceConnection(endpoint:URL):Promise<{ok:boolean;code?:string}> {
  return new Promise(resolve=>{
    const socket=connect({host:endpoint.hostname,port:Number(endpoint.port || (endpoint.protocol === "https:" ? 443 : 80))})
    let settled=false
    const finish=(result:{ok:boolean;code?:string})=>{if(settled)return;settled=true;socket.destroy();resolve(result)}
    socket.setTimeout(5000,()=>finish({ok:false,code:"ETIMEDOUT"}))
    socket.once("connect",()=>finish({ok:true}))
    socket.once("error",(error:NodeJS.ErrnoException)=>finish({ok:false,code:error.code ?? "CONNECT_FAILED"}))
  })
}

export async function realAcceptanceMain(argv=process.argv.slice(2)):Promise<number> {
  const {values}=parseArgs({args:argv,options:{"base-url":{type:"string"},"agent-id":{type:"string"},"unlimited-tokens":{type:"boolean"},help:{type:"boolean"}},strict:true})
  if(values.help) {
    console.log("bun run test:octoagent --base-url URL [--agent-id ID] [--unlimited-tokens]\nRuns ONE real file-readback task (120s, 10000 observed tokens by default; --unlimited-tokens disables that cap). Uses a fresh isolated directory; never resets platform data.")
    return 0
  }
  const config=loadConfig()
  const root=join(config.repoRoot,"data","acceptance")
  mkdirSync(root,{recursive:true})
  const dataDir=mkdtempSync(join(root,"run-"))
  const summaryFile=join(dataDir,"summary.json")
  const summary:Record<string,unknown>={schemaVersion:1,source:"real-octoagent",startedAt:new Date().toISOString(),status:"blocked",tasksSubmitted:0,dataDir}
  summary.budget={maxDurationSeconds:120, ...(values["unlimited-tokens"] ? {unlimitedTokens:true} : {tokens:10000})}
  let runtime:Runtime|undefined
  let activeTrialId:string|undefined
  const cancel=()=>{if(activeTrialId) runtime?.executionWorker.abort(activeTrialId)}
  try {
    const baseURL=values["base-url"] ?? config.octoagent.baseURL
    if(!baseURL) throw new Error("Set OCTOAGENT_BASE_URL or --base-url.")
    const endpoint=new URL(baseURL)
    if(!["http:","https:"].includes(endpoint.protocol)) throw new Error("Only HTTP/HTTPS endpoints are supported.")
    summary.endpoint=endpoint.origin
    const agent=readAcceptanceAgent(config.dataDir,values["agent-id"])
    summary.agent={id:agent.id,name:agent.name,adapter:agent.adapter,provider:agent.modelProviderId,model:agent.modelId}
    const connection=await probeAcceptanceConnection(endpoint)
    summary.connection=connection
    if(!connection.ok) {
      summary.phase="connection"
      summary.reason=connection.code === "EPERM" || connection.code === "EACCES" ? "Execution environment denied the connection. No model task was submitted." : "TCP connection failed. No model task was submitted."
      return 2
    }
    runtime=createRuntime({...config,dataDir,autoSeedDemoAgent:false,autoSeedTasks:false,octoagent:{...config.octoagent,baseURL}})
    runtime.db.insertAgentConfig(agent)
    const run=await startOctoagentAcceptance(runtime.ctx,agent.id,{unlimitedTokens:values["unlimited-tokens"]})
    activeTrialId=run.trialId
    summary.experimentId=run.experimentId
    summary.trialId=run.trialId
    process.once("SIGINT",cancel)
    process.once("SIGTERM",cancel)
    console.log("Running one real acceptance task: " + run.trialId)
    for(const type of ["execute","evaluate"] as const) {
      const job=await runtime.queue.claim(type)
      if(!job) throw new Error("Expected acceptance job is missing: " + type)
      await runtime.queue.runClaimed(job,()=>type === "execute" ? runtime!.executionWorker.runTrial(run.trialId) : runtime!.evaluationWorker.runTrial(run.trialId))
    }
    const result=acceptanceResult(runtime.ctx,run.experimentId)
    const trace=runtime.db.getTraceEvents(run.trialId)
    summary.tasksSubmitted=trace.some(e=>e.type === "user.message" && e.data?.submitted === true) ? 1 : 0
    summary.sessionsCreated=trace.some(e=>e.type === "session.start") ? 1 : 0
    summary.traceCounts=Object.fromEntries([...new Set(trace.map(event=>event.type))].map(type=>[type,trace.filter(event=>event.type===type).length]))
    const actual=runtime.db.getTrial(run.trialId)?.actualConfig
    summary.configReadback={source:actual?.readbackSource??null,model:actual?.model??null,provider:actual?.modelProviderId??null,runtimeAgent:actual?.runtimeAgent??null}
    summary.attemptUsage=(runtime.db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=? ORDER BY attempt_no").all(run.trialId) as Array<{snapshot_json:string}>)
      .map(row=>{const attempt=JSON.parse(row.snapshot_json);return {attempt:attempt.attempt,usage:attempt.usage??null}})
    summary.result=result
    const row=runtime.db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1").get(run.trialId) as {id:string;report_json:string}|null
    const report=row ? JSON.parse(row.report_json) : null
    summary.evaluationRunId=row?.id
    summary.nonceCheck=report?.records?.map((record:{key:string;evaluation:{status:string}})=>({key:record.key,status:record.evaluation.status})) ?? []
    summary.artifacts=runtime.db.getArtifacts(run.trialId).map(a=>({path:a.path,sha256:a.sha256,size:a.size}))
    summary.status=result?.accepted ? "passed" : result?.verdict === "unverified" ? "unverified" : "failed"
    summary.phase="evaluation"
    return result?.accepted ? 0 : 1
  } catch(error) {
    if(error instanceof AcceptanceError) {
      summary.phase="preflight"
      summary.checks=error.preflight?.checks
      summary.reason=error.message
    } else {
      summary.phase=summary.phase ?? "setup-or-execution"
      // Arbitrary upstream errors may contain credentials; keep details in the isolated runtime only.
      summary.reason="Acceptance could not complete; check the selected Agent, endpoint, and isolated runtime records."
      summary.errorType=error instanceof Error ? error.name : "Error"
    }
    if(activeTrialId && runtime) summary.tasksSubmitted=runtime.db.getTraceEvents(activeTrialId).some(e=>e.type === "user.message" && e.data?.submitted === true) ? 1 : 0
    summary.status=summary.tasksSubmitted ? "failed" : "blocked"
    return summary.tasksSubmitted ? 1 : 2
  } finally {
    process.removeListener("SIGINT",cancel)
    process.removeListener("SIGTERM",cancel)
    summary.finishedAt=new Date().toISOString()
    writeFileSync(summaryFile,JSON.stringify(summary,null,2))
    runtime?.close()
    console.log("Acceptance: " + summary.status + "\nEvidence: " + summaryFile)
  }
}

if(import.meta.main) process.exitCode=await realAcceptanceMain()
