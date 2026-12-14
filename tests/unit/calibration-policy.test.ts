import { expect, test, spyOn } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { calibrationFixture } from "../calibration-fixture"
import { calibrationAuditMain } from "../../scripts/judge-calibration-audit"
import { loadJudgeCalibration } from "../../apps/server/src/judge-calibration"
import { createVlmJudgeEvaluator } from "@octoagent-eval/evaluator"
import type { EvaluatorInput } from "@octoagent-eval/protocol"
import { createTestEnv } from "../helpers"
import { runPreflight } from "../../apps/server/src/preflight"

// All files and reviewer declarations below are disposable test fixtures, never real approval evidence.
function setup(dir:string) {
  const hash=(bytes:Uint8Array|string)=>createHash("sha256").update(bytes).digest("hex")
  const write=(path:string,bytes:string)=>{writeFileSync(join(dir,path),bytes);return {path,sha256:hash(bytes)}}
  const data=calibrationFixture()
  const rubric=write("rubric.md","test-only rubric")
  for(const row of data.cases) {
    row.rubric=rubric
    row.images=[write(row.id+".png","synthetic-unit-test-bytes:"+row.id)]
    for(const run of row.runs) {
      run.rubricSha256=rubric.sha256
      run.imageHashes=row.images.map(image=>image.sha256)
      run.response=write(run.id+".json",JSON.stringify({rating:run.rating,ratingMax:run.ratingMax}))
    }
  }
  const manifest=join(dir,"manifest.json"),audit=join(dir,"audit.json"),policyPath=join(dir,"policy.json")
  writeFileSync(manifest,JSON.stringify(data))
  expect(calibrationAuditMain(["--input",manifest,"--output",audit])).toBe(0)
  const policy={schemaVersion:1,id:"test-only-policy",judgeId:data.model,rubricHashes:[rubric.sha256],auditReport:{path:"audit.json",sha256:hash(readFileSync(audit))},
    review:{reviewer:"TEST ONLY reviewer",reviewerType:"human",decision:"approved",reason:"synthetic test metadata",at:1}}
  const save=()=>writeFileSync(policyPath,JSON.stringify(policy))
  save()
  return {data,policy,policyPath,manifest,audit,hash,save}
}

test("批准策略复核审计、原材料和逐Rubric独立集，材料变化即撤销准入", () => {
  const dir=mkdtempSync(join(tmpdir(),"judge-policy-"))
  const quiet=spyOn(console,"log").mockImplementation(()=>{})
  try {
    const fixture=setup(dir)
    expect(loadJudgeCalibration(fixture.policyPath).approval?.policyId).toBe("test-only-policy")
    fixture.policy.rubricHashes=["f".repeat(64)];fixture.save()
    expect(loadJudgeCalibration(fixture.policyPath).approval).toBeUndefined()
    fixture.policy.rubricHashes=[fixture.data.cases[0]!.rubric.sha256];fixture.save()
    writeFileSync(join(dir,fixture.data.cases[0]!.images[0]!.path),"changed")
    expect(loadJudgeCalibration(fixture.policyPath).issue).toContain("原始校准材料")
  } finally {quiet.mockRestore();rmSync(dir,{recursive:true,force:true})}
})

test("审计cached就绪标记不能覆盖合成/损坏材料，AI签审不冒充人工批准", () => {
  const dir=mkdtempSync(join(tmpdir(),"judge-policy-invalid-"))
  const quiet=spyOn(console,"log").mockImplementation(()=>{})
  try {
    const fixture=setup(dir)
    const base=JSON.parse(readFileSync(fixture.policyPath,"utf8"))
    writeFileSync(fixture.policyPath,JSON.stringify({...base,review:{...base.review,reviewerType:"ai"}}))
    expect(loadJudgeCalibration(fixture.policyPath).approval).toBeUndefined()
    fixture.save()
    fixture.data.source="synthetic-test"
    writeFileSync(fixture.manifest,JSON.stringify(fixture.data))
    const audit=JSON.parse(readFileSync(fixture.audit,"utf8"))
    audit.inputSha256=fixture.hash(readFileSync(fixture.manifest))
    writeFileSync(fixture.audit,JSON.stringify(audit))
    fixture.policy.auditReport.sha256=fixture.hash(readFileSync(fixture.audit));fixture.save()
    expect(loadJudgeCalibration(fixture.policyPath).approval).toBeUndefined()
    writeFileSync(fixture.audit,"tampered")
    expect(loadJudgeCalibration(fixture.policyPath).issue).toContain("哈希不符")
  } finally {quiet.mockRestore();rmSync(dir,{recursive:true,force:true})}
})

test("评价器只将匹配模型和实际Rubric的批准策略附加到证据", async () => {
  const rubric="test-only rubric",rubricHash=createHash("sha256").update(rubric).digest("hex")
  const judge={id:"openai:vision-v1",judge:async()=>({rating:5,ratingMax:5,rationale:"test",issues:[],confidence:"high" as const})}
  const evaluator=createVlmJudgeEvaluator({judge,judgeCalibration:{policyId:"test-only",judgeId:judge.id,rubricHashes:[rubricHash],auditSha256:"a".repeat(64)}})
  const input:EvaluatorInput={task:{id:"test",version:1,name:"test",prompt:"test",module:"design",difficulty:"L1",critical:false,expected:{requiredOutputs:[]},attachments:[],evaluators:[],
    execution:{mode:"api",repeat:1,timeoutSeconds:10,maxInfraRetries:0,interaction:"single-turn"},budget:{tokens:1000,targetDurationSeconds:10},
    scoring:{profile:"default-v1",passScore:70,evidenceCoverageRequired:true}},trial:{id:"t"} as EvaluatorInput["trial"],trace:[],artifacts:[],
    criterion:{key:"visual",name:"视觉",evaluatorId:"vlm-judge",weight:1,isRequired:true,params:{rubricText:rubric}}}
  const result=await evaluator.evaluate(input)
  expect((result.evidence[0]?.content as {calibration:{status:string}}).calibration.status).toBe("approved")
  input.criterion!.params.rubricText="changed"
  expect(((await evaluator.evaluate(input)).evidence[0]?.content as {calibration:{status:string}}).calibration.status).toBe("unverified")
})

test("未批准Judge的正式预检失败且不调用模型，客观任务不受此门禁影响", async () => {
  const env=createTestEnv()
  try {
    const template=env.runtime.db.getTaskVersions("DESIGN-L2-002")[0]!
    const task={...template,id:"UNCALIBRATED",evaluators:[{key:"visual",name:"视觉",evaluatorId:"vlm-judge" as const,metricId:"Q03",weight:1,isRequired:true,params:{rubricText:"test"}}]}
    env.runtime.db.insertTaskVersion(task,task.attachments,task.evaluators,"dev")
    env.runtime.db.db.query("INSERT INTO task_metadata(task_id,version,family,status) VALUES (?,?,?,'published')").run(task.id,task.version,"test-only")
    let calls=0
    const result=await runPreflight(env.runtime.ctx,{mode:"formal",taskVersionIds:[task.id],variants:[{label:"A",agentConfigId:env.runtime.db.listAgentConfigs()[0]!.id}]},
      (async()=>{calls++;throw new Error("must not call")}) as unknown as typeof fetch)
    expect(result.ok).toBe(false)
    expect(result.checks.find(check=>check.key==="judge.calibration")?.status).toBe("failed")
    expect(calls).toBe(0)
    const objective=await runPreflight(env.runtime.ctx,{taskVersionIds:[template.id],variants:[{label:"A",agentConfigId:env.runtime.db.listAgentConfigs()[0]!.id}]})
    expect(objective.checks.some(check=>check.key==="judge.calibration")).toBe(false)
  } finally {env.cleanup()}
})
