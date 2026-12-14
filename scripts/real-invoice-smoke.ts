import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { randomUUID } from "node:crypto"
import { loadConfig } from "../apps/server/src/config"
import { createRuntime } from "../apps/server/src/runtime"
import { readAcceptanceAgent } from "./real-acceptance"

const {values} = parseArgs({options: {"task-id": {type:"string"}, "base-url": {type:"string"}, "agent-id": {type:"string"}, "unlimited-tokens": {type:"boolean"}}})
const selectedTaskId=values["task-id"]??"INSIGHT-RECONCILE-001"
const scenarios:Record<string,{dataRoot:string;workspaceRoot:string;source:string;module?:"make"|"design"|"studio"}>={
 'INSIGHT-RECONCILE-001':{dataRoot:'data/invoice-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-029',source:'real-octoagent-invoice-reconciliation'},
 'INSIGHT-STOCK-001':{dataRoot:'data/stock-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-040',source:'real-octoagent-inventory-replenishment'},
 'INSIGHT-TIME-UNION-001':{dataRoot:'data/timesheet-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-045',source:'real-octoagent-timesheet-union'},
}
scenarios['MAKE-DEPENDENCY-001']={dataRoot:'data/schedule-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-049',source:'real-octoagent-dependency-schedule',module:'make'}
scenarios['REG-DESIGN-001']={dataRoot:'data/regression-dashboard-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-054',source:'real-octoagent-regression-dashboard',module:'design'}
scenarios['STUDIO-L3-001']={dataRoot:'data/studio-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-059',source:'real-octoagent-studio-table',module:'studio'}
scenarios['INSIGHT-L3-001']={dataRoot:'data/team-token-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-069',source:'real-octoagent-team-token-summary'}
scenarios['DESIGN-L2-002']={dataRoot:'data/landing-page-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-073',source:'real-octoagent-product-landing',module:'design'}
scenarios['INSIGHT-PRORATE-001']={dataRoot:'data/proration-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-077/proration',source:'real-octoagent-subscription-proration'}
scenarios['INSIGHT-TIERED-BILLING-001']={dataRoot:'data/tiered-billing-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-077/tiered',source:'real-octoagent-tiered-billing'}
scenarios['MAKE-QUOTA-001']={dataRoot:'data/quota-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-077/quota',source:'real-octoagent-quota-allocation',module:'make'}
scenarios['MAKE-SLA-001']={dataRoot:'data/sla-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-077/sla',source:'real-octoagent-business-sla',module:'make'}
scenarios['MAKE-RELEASE-CHANGE-001']={dataRoot:'data/release-change-acceptance',workspaceRoot:'/private/tmp/agent-eval-execution/cp-080/release',source:'real-octoagent-two-round-release-change',module:'make'}
const scenario=scenarios[selectedTaskId]
if(!scenario)throw new Error('Choose a supported internal task definition')
const config = loadConfig()
const agent = readAcceptanceAgent(config.dataDir, values["agent-id"])
const root = join(config.repoRoot, scenario.dataRoot)
mkdirSync(root, {recursive:true})
const dataDir = mkdtempSync(join(root,"run-"))
const runtime = createRuntime({...config, dataDir, workspaceRoot:join(scenario.workspaceRoot,dataDir.split("/").at(-1)!), autoSeedDemoAgent:false, autoSeedTasks:true, octoagent:{...config.octoagent,baseURL:values["base-url"]??config.octoagent.baseURL}})
runtime.db.insertAgentConfig(agent)
const insightAgent = {...agent,id:randomUUID(),name:agent.name+(scenario.module==="make"?" · Make验收":scenario.module==="design"?" · Design验收":scenario.module==="studio"?" · Studio验收":" · Insight验收"),capabilities:{...agent.capabilities,module:scenario.module??"insight" as const},configSnapshot:{}}
insightAgent.configSnapshot=structuredClone(insightAgent) as unknown as Record<string,unknown>
runtime.db.insertAgentConfig(insightAgent)
const summary: Record<string,unknown> = {source:scenario.source,startedAt:new Date().toISOString(),dataDir,
  budget:{unlimitedTokens:!!values["unlimited-tokens"],taskTimeoutSeconds:runtime.db.getTaskVersions(selectedTaskId)[0]?.execution.timeoutSeconds??null},workspaceRoot:runtime.store.workspaceRoot,tasks:[selectedTaskId],status:"running",tasksSubmitted:0}
const server = runtime.app.listen(0,"127.0.0.1")
const abort = () => {for (const trial of runtime.db.listTrials({limit:-1})) runtime.executionWorker.abort(trial.id)}
process.once("SIGINT",abort)
process.once("SIGTERM",abort)
try {
  await new Promise<void>((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)})
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("HTTP listener unavailable")
  const base = `http://127.0.0.1:${address.port}/api`
  async function post(path:string,body:unknown) {
    const response = await fetch(base+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)})
    const json = await response.json() as {experiment?:{id:string};error?:{code?:string;message:string};checks?:unknown[]}
    if (!response.ok) {summary.failedAPI={path,status:response.status,code:json.error?.code,message:json.error?.message,checks:json.checks}; throw new Error(`Business API ${path}: HTTP ${response.status}`)}
    return json
  }
  const experiments: Array<{taskId:string;experimentId:string;agentId:string}> = []
  summary.experiments=experiments
  for (const [taskId,selected] of [[selectedTaskId,insightAgent]] as const) {
    const created = await post("/experiments",{name:"真实业务验收 · "+taskId,mode:"debug",type:"single",taskVersionIds:[taskId],repeatCount:1,
      budget:values["unlimited-tokens"]?{unlimitedTokens:true}:{},variants:[{label:"real",agentConfigId:selected.id}]})
    const experimentId = created.experiment!.id
    experiments.push({taskId,experimentId,agentId:selected.id})
    await post(`/experiments/${experimentId}/start`,{})
    for (let i=0;i<20;i++) {
      const job = await runtime.queue.claim()
      if (!job) {if ((await runtime.queue.stats()).pending) {await Bun.sleep(300);continue} break}
      const trialId=String(job.payload.trialId)
      console.log(`Real business ${job.type}: ${trialId}`)
      await runtime.queue.runClaimed(job,()=>job.type==="execute"?runtime.executionWorker.runTrial(trialId):runtime.evaluationWorker.runTrial(trialId))
    }
  }
  const trials = runtime.db.listTrials({limit:-1})
  const results=trials.map(trial=>{
    const rows=runtime.db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1").get(trial.id) as {id:string;report_json:string}|null
    const report=rows?JSON.parse(rows.report_json):null
    const attempts=runtime.db.db.query("SELECT snapshot_json FROM trial_attempts WHERE trial_id=? ORDER BY attempt_no").all(trial.id) as Array<{snapshot_json:string}>
    return {trialId:trial.id,taskId:trial.taskVersionId,taskVersion:trial.taskVersion,coverage:runtime.db.getTaskVersion(trial.taskVersionId,trial.taskVersion)?.coverage,status:trial.status,configCheck:trial.configCheck,actualConfig:trial.actualConfig,
      evaluationRunId:rows?.id,verdict:report?.verdict,formal:report?.formal,score:report?.score,evidenceCoverage:report?.coverage,
      rules:report?.records.map((row:{key:string;evaluation:{status:string}})=>({key:row.key,status:row.evaluation.status})),
      attempts:attempts.map(row=>{const a=JSON.parse(row.snapshot_json);return {attempt:a.attempt,status:a.result?.status,usage:a.usage??null}}),
      artifacts:runtime.db.getArtifacts(trial.id).map(artifact=>({path:artifact.path,sha256:artifact.sha256,size:artifact.size})),
      submitted:runtime.db.getTraceEvents(trial.id).filter(event=>event.type==="user.message" && event.data?.submitted===true).length}
  })
  summary.results=results
  summary.tasksSubmitted=results.reduce((sum,row)=>sum+row.submitted,0)
  summary.status=results.length===1 && results.every(row=>row.verdict==="passed" && row.formal)?"passed":"failed"
  if(summary.status!=="passed")process.exitCode=1
} catch(error) {
  summary.status="blocked-or-failed"
  summary.errorType=error instanceof Error?error.name:"Error"
  summary.tasksSubmitted=runtime.db.listTrials({limit:-1}).reduce((sum,trial)=>sum+runtime.db.getTraceEvents(trial.id).filter(event=>event.type==="user.message" && event.data?.submitted===true).length,0)
  process.exitCode=1
} finally {
  process.removeListener("SIGINT",abort)
  process.removeListener("SIGTERM",abort)
  await new Promise<void>(resolve=>server.close(()=>resolve()))
  runtime.close()
  summary.finishedAt=new Date().toISOString()
  writeFileSync(join(dataDir,"summary.json"),JSON.stringify(summary,null,2))
  console.log(`Business acceptance: ${summary.status}\nEvidence: ${join(dataDir,"summary.json")}`)
}
