import { expect, test } from "bun:test"
import { traceMetricEvaluator } from "@octoagent-eval/evaluator"
import type { EvaluatorInput, TraceEvent } from "@octoagent-eval/protocol"
import { createTestEnv, drainQueue } from "../helpers"
import { createEvaluationPorts } from "../../apps/server/src/ports"

test("原生工具按callId计数，完成状态先被观察到也不漏计，起止及重复轮询不重复计数", async () => {
  const rows: Array<[TraceEvent["type"], string | undefined]> = [["tool.start","a"],["tool.end","a"],["tool.end","a"],["tool.end","b"],["tool.start",undefined]]
  const trace = rows.map(([type,callId],seq) => ({trialId:"t",traceId:"trace",seq,ts:seq,type,data:{callId}}))
  const result = await traceMetricEvaluator.evaluate({trace, task:{} as EvaluatorInput["task"], trial:{id:"t"} as EvaluatorInput["trial"], artifacts:[],
    criterion:{key:"calls",name:"工具调用",evaluatorId:"trace-metric",isRequired:false,weight:1,params:{source:"tool_calls"}}})
  expect(result.status).toBe("passed")
  expect(result.observations[0]?.rawValue).toBe(3)
})

test("实际尝试用量优先于估算，未知用量不填0，合法观测0仍保留", async () => {
  const input: EvaluatorInput = {task:{budget:{tokens:150000}} as EvaluatorInput["task"],trial:{id:"t"} as EvaluatorInput["trial"],artifacts:[],trace:[],
    criterion:{key:"tokens",name:"Token",evaluatorId:"trace-metric",isRequired:false,weight:1,params:{source:"estimated_tokens"}}}
  expect((await traceMetricEvaluator.evaluate(input)).status).toBe("skipped")
  const observed=await traceMetricEvaluator.evaluate({...input,observedTokens:269728})
  expect(observed.observations[0]?.rawValue).toBe(269728)
  expect(observed.evidence[0]?.ref).toBe("usage:observed_tokens")
  expect((await traceMetricEvaluator.evaluate({...input,observedTokens:0})).observations[0]?.rawValue).toBe(0)
  expect((await traceMetricEvaluator.evaluate({...input,observedTokens:NaN})).status).toBe("skipped")
})

test("评价读取全部已启动尝试的真实Token，有任一次未知则总量保持未知", async () => {
  const env=createTestEnv()
  try {
    const agent=env.runtime.db.listAgentConfigs().find(row=>row.adapter==="demo" && row.name==="Demo Agent·正常")!
    const created=await env.request.post("/api/experiments").send({name:"observed-usage",taskVersionIds:["DESIGN-L2-002"],variants:[{label:"A",agentConfigId:agent.id}]})
    const id=created.body.experiment.id
    await env.request.post(`/api/experiments/${id}/start`)
    await drainQueue(env.runtime)
    const trial=env.runtime.db.listTrials({experimentId:id})[0]!
    const {db,queue,store}=env.runtime
    const ports=createEvaluationPorts({db,queue,store})
    expect((await ports.loadEvaluationBundle(trial.id))?.observedTokens).toBe(4200)
    db.db.query("INSERT INTO trial_attempts VALUES (?,?,?)").run(trial.id,2,JSON.stringify({startedAt:1,usage:{tokens:300}}))
    expect((await ports.loadEvaluationBundle(trial.id))?.observedTokens).toBe(4500)
    db.db.query("INSERT INTO trial_attempts VALUES (?,?,?)").run(trial.id,3,JSON.stringify({startedAt:2}))
    expect((await ports.loadEvaluationBundle(trial.id))?.observedTokens).toBeUndefined()
    db.db.query("UPDATE trial_attempts SET snapshot_json=? WHERE trial_id=? AND attempt_no=3").run(JSON.stringify({result:{status:"budget-exceeded"}}),trial.id)
    expect((await ports.loadEvaluationBundle(trial.id))?.observedTokens).toBe(4500)
  } finally {env.cleanup()}
})
