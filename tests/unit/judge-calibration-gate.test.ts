import { expect, test } from "bun:test"
import { judgeTask } from "../../apps/server/src/judgment"
import { computeTrialScore, DEFAULT_SCORING_PROFILE } from "@octoagent-eval/scoring"
import type { AcceptanceCriterion, CriterionEvaluation, TaskVersion, Trial } from "@octoagent-eval/protocol"

function judgment(calibration?: unknown, status: "passed" | "failed" = "passed") {
  const criterion: AcceptanceCriterion={key:"visual",name:"视觉质量",evaluatorId:"vlm-judge",metricId:"Q03",weight:1,isRequired:true,params:{rubricText:"test"}}
  const record: CriterionEvaluation={key:"visual",required:true,evaluation:{id:"e",trialId:"t",evaluatorId:"vlm-judge",evaluatorVersion:"1",status},
    observations:[{evaluationId:"e",metricId:"Q03",rawValue:status==="passed"?5:0,scale:{kind:"rating",ratingMax:5}}],
    evidence:[{evaluationId:"e",observationId:"e",type:"reason",ref:"judge:provider:p:vision",content:{judgeModel:"provider:p:vision",rubricHash:"a".repeat(64),calibration}}]}
  const score=computeTrialScore("t",record.observations,DEFAULT_SCORING_PROFILE,{passScore:70})
  return judgeTask({id:"t",status:"done",configCheck:"ok"} as Trial,{evaluators:[criterion]} as TaskVersion,DEFAULT_SCORING_PROFILE,score,[record])
}

test("真实模型未批准校准时保留参考观测，但不产生正式视觉判定", () => {
  const result=judgment()
  expect(result.formal).toBe(false)
  expect(result.verdict).toBe("unverified")
  expect(result.coverage).toBe(0)
  expect(result.explanation.reasons.some(reason=>reason.code==="judge-calibration")).toBe(true)
  expect(judgment(undefined,"failed").verdict).toBe("unverified")
})

test("正式覆盖需要有效的批准策略ID、审计哈希与匹配的模型/Rubric", () => {
  const approved={status:"approved",policyId:"policy-1",auditSha256:"b".repeat(64),judgeId:"provider:p:vision",rubricHash:"a".repeat(64)}
  expect(judgment(approved).verdict).toBe("passed")
  expect(judgment(approved,"failed").verdict).toBe("failed")
  for (const change of [{policyId:""},{auditSha256:""},{judgeId:"different"},{rubricHash:"c".repeat(64)}]) expect(judgment({...approved,...change}).formal).toBe(false)
})
