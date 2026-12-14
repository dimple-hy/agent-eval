import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { loadConfig } from "../apps/server/src/config"
import { createRuntime } from "../apps/server/src/runtime"

const {values} = parseArgs({options:{"data-dir":{type:"string"}}})
if (!values["data-dir"]) throw new Error("Specify an isolated business acceptance --data-dir")
const dataDir = resolve(values["data-dir"])
const source = JSON.parse(readFileSync(join(dataDir,"summary.json"),"utf8"))
assert.equal(source.source,"real-octoagent-business")
assert.equal(resolve(source.dataDir),dataDir)
const runtime = createRuntime({...loadConfig(),dataDir},{seed:false})
const summary: Record<string,unknown> = {source:"real-business-reevaluation",startedAt:new Date().toISOString(),dataDir,executionCalls:0,status:"running"}
try {
  const trials=runtime.db.listTrials({limit:-1})
  assert.equal(trials.length,2)
  const attempts=JSON.stringify(runtime.db.db.query("SELECT * FROM trial_attempts ORDER BY trial_id,attempt_no").all())
  const historical=runtime.db.db.query("SELECT * FROM evaluation_runs ORDER BY rowid").all() as Array<{id:string;report_json:string}>
  const results=[]
  for(const trial of trials) {
    assert.equal(trial.status,"done")
    const task=runtime.db.getTaskVersion(trial.taskVersionId,trial.taskVersion)!
    assert(!task.evaluators.some(rule=>rule.evaluatorId.includes("judge")),"This command must not submit model calls")
    await runtime.evaluationWorker.runTrial(trial.id)
    const row=runtime.db.db.query("SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1").get(trial.id) as {id:string;report_json:string}
    const report=JSON.parse(row.report_json)
    results.push({trialId:trial.id,taskId:trial.taskVersionId,taskVersion:trial.taskVersion,evaluationRunId:row.id,
      verdict:report.verdict,formal:report.formal,score:report.score,coverage:report.coverage,
      records:report.records.map((record:{key:string;evaluation:{status:string;evaluatorVersion:string};evidence:Array<{ref:string;content?:unknown}>})=>({key:record.key,status:record.evaluation.status,
        evaluatorVersion:record.evaluation.evaluatorVersion,evidence:record.evidence.filter(item=>item.ref.startsWith("usage:")).map(item=>({ref:item.ref,content:item.content}))}))})
  }
  for(const old of historical) {
    const current=runtime.db.db.query("SELECT report_json FROM evaluation_runs WHERE id=?").get(old.id) as {report_json:string}
    assert.equal(current.report_json,old.report_json,"Historical evaluation changed")
  }
  assert.equal(JSON.stringify(runtime.db.db.query("SELECT * FROM trial_attempts ORDER BY trial_id,attempt_no").all()),attempts,"Execution attempts changed")
  summary.historicalEvaluations=historical.map(row=>({id:row.id,sha256:createHash("sha256").update(row.report_json).digest("hex"),preserved:true}))
  summary.results=results
  summary.status=results.every(row=>row.verdict==="passed" && row.formal)?"passed":"failed"
  if(summary.status!=="passed")process.exitCode=1
} catch(error) {
  summary.status="failed"
  summary.errorType=error instanceof Error?error.name:"Error"
  process.exitCode=1
} finally {
  runtime.close()
  summary.finishedAt=new Date().toISOString()
  writeFileSync(join(dataDir,"reevaluation-summary.json"),JSON.stringify(summary,null,2))
  console.log(`Business reevaluation: ${summary.status}\nEvidence: ${join(dataDir,"reevaluation-summary.json")}`)
}
