import {createLegacyDesignEnv as createTestEnv} from './legacy-design-env'
import { serializeTaskYaml } from "@octoagent-eval/task-schema"
import { expect, test } from "bun:test"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { drainQueue } from "./helpers"
import { runPreflight } from "../apps/server/src/preflight"
import { buildExpectedConfig, createExecutionPorts } from "../apps/server/src/ports"

test("正式实验发布约束、归档拦截与调试兼容在后端生效", async () => {
  const env = createTestEnv()
  try {
    const agent = env.runtime.db.listAgentConfigs()[0]!
    const body = {name:"policy",taskVersionIds:["DESIGN-L2-002"],variants:[{label:"A",agentConfigId:agent.id}]}
    expect((await env.request.post("/api/experiments").send(body)).status).toBe(201)
    const formal = await env.request.post("/api/experiments").send({...body,mode:"formal"})
    expect(formal.status).toBe(400)
    expect(formal.body.error.message).toContain("已发布")
    const created = await env.request.post("/api/experiments").send(body)
    env.runtime.db.db.query("INSERT INTO task_metadata(task_id,version,family,status) VALUES ('DESIGN-L2-002',1,'page','archived')").run()
    expect((await env.request.post("/api/experiments").send(body)).status).toBe(400)
    expect((await env.request.post(`/api/experiments/${created.body.experiment.id}/start`)).status).toBe(400)
    expect((await env.request.get("/api/tasks")).body.tasks.find((t:any)=>t.id==="DESIGN-L2-002").status).toBe("archived")
  } finally {env.cleanup()}
})

test("复制明确区分原始快照与最新任务、Agent、评分规则", async () => {
  const env=createTestEnv()
  try {
    const agent=env.runtime.db.listAgentConfigs()[0]!
    const task=env.runtime.db.getTaskVersions("DESIGN-L2-002")[0]!
    const result=await env.request.post("/api/experiments").send({name:"frozen",taskVersionIds:[task.id],variants:[{label:"A",agentConfigId:agent.id}]})
    const original=result.body.experiment
    const updated={...task,version:2,prompt:"new version"}
    env.runtime.db.insertTaskVersion(updated,updated.attachments,updated.evaluators,task.taskSetId!)
    await env.request.patch("/api/agents/"+agent.id).send({name:"new agent name"})
    const snapshot=await env.request.post(`/api/experiments/${original.id}/clone`).send({strategy:"snapshot"})
    const latest=await env.request.post(`/api/experiments/${original.id}/clone`).send({strategy:"latest"})
    expect(snapshot.status).toBe(201)
    expect(snapshot.body.experiment.taskVersions[task.id]).toBe(1)
    expect(snapshot.body.experiment.variants[0].agentConfigSnapshot.name).toBe(agent.name)
    expect(latest.body.experiment.taskVersions[task.id]).toBe(2)
    expect(latest.body.experiment.variants[0].agentConfigSnapshot.name).toBe("new agent name")
    expect((await env.request.post(`/api/experiments/${original.id}/start`)).status).toBe(200)
    expect(env.runtime.db.listTrials({experimentId:original.id})[0]!.taskVersion).toBe(1)
    const invalid=await env.request.post("/api/experiments").send({name:"bad",taskVersionIds:[task.id],taskVersions:{[task.id]:999},variants:[{label:"A",agentConfigId:agent.id}]})
    expect(invalid.status).toBe(400)
  } finally {env.cleanup()}
})

test("每条关键规则必须有缺陷样例，重新验证撤销发布", async () => {
  const env=createTestEnv()
  try {
    const template=env.runtime.db.getTaskVersions("DESIGN-L2-002")[0]!
    const rules=["a","b"].map(key=>({...template.evaluators[0]!,key,evaluatorId:"file-check",isRequired:true,params:{path:key+".txt",check:"exists"}}))
    const task={...template,id:"TWO-RULES",evaluators:rules}
    env.runtime.db.insertTaskVersion(task,task.attachments,rules,task.taskSetId!)
    const body={version:1,good:{"a.txt":"ok","b.txt":"ok"},bad:{"b.txt":"ok"}}
    const incomplete=await env.request.post("/api/tasks/TWO-RULES/fixtures").send(body)
    expect(incomplete.body.verified).toBe(false)
    expect(incomplete.body.uncoveredRules).toEqual(["b"])
    const complete=await env.request.post("/api/tasks/TWO-RULES/fixtures").send({...body,badCases:{missingB:{"a.txt":"ok"}}})
    expect(complete.body.verified).toBe(true)
    for(const status of ["checked","published"]) expect((await env.request.patch("/api/tasks/TWO-RULES/status").send({version:1,status,reviewer:"QA",reason:"覆盖全部关键项"})).status).toBe(200)
    await env.request.post("/api/tasks/TWO-RULES/fixtures").send(body)
    const row=env.runtime.db.db.query("SELECT status FROM task_metadata WHERE task_id='TWO-RULES'").get() as {status:string}
    expect(row.status).toBe("draft")
  } finally {env.cleanup()}
})

test("预检识别错误服务、鉴权失败和模型不匹配", async () => {
  const env=createTestEnv()
  try {
    env.runtime.config.octoagent.baseURL="http://octo.test"
    const created=await env.request.post("/api/agents").send({name:"real",adapter:"octoagent",modelProviderId:"p",modelId:"m",capabilities:{module:"external"}})
    const agent=created.body.agent
    const draft={taskVersionIds:["DESIGN-L2-002"],variants:[{label:"real",agentConfigId:agent.id}]}
    const unauthorized=await runPreflight(env.runtime.ctx,draft,(async()=>new Response("",{status:401})) as unknown as typeof fetch)
    expect(unauthorized.ok).toBe(false)
    expect(unauthorized.checks.some(c=>c.message.includes("鉴权失败"))).toBe(true)
    const html=await runPreflight(env.runtime.ctx,draft,(async()=>new Response("<html>wrong app</html>")) as unknown as typeof fetch)
    expect(html.ok).toBe(false)
    const valid=await runPreflight(env.runtime.ctx,draft,(async(url: Parameters<typeof fetch>[0])=>Response.json(String(url).endsWith("/provider")?{all:[{id:"p",models:{m:{}}}]}:{})) as unknown as typeof fetch)
    expect(valid.ok).toBe(true)
    expect(valid.checks.some(c=>c.key==="octoagent.readback" && c.status==="warning")).toBe(true)
    const badModel=await runPreflight(env.runtime.ctx,draft,(async()=>Response.json({})) as unknown as typeof fetch)
    expect(badModel.ok).toBe(false)
  } finally {env.cleanup()}
})

test("关联复验固定原任务版本，禁止未关联实验关闭问题", async () => {
  const env=createTestEnv()
  try {
    const agents=env.runtime.db.listAgentConfigs()
    const normal=agents.find(a=>a.name==="Demo Agent·正常")!, broken=agents.find(a=>a.name==="Demo Agent·执行失败")!
    const created=await env.request.post("/api/experiments").send({name:"regression",type:"ab",taskVersionIds:["DESIGN-L2-002"],variants:[{label:"A",agentConfigId:normal.id},{label:"B",agentConfigId:broken.id}]})
    const id=created.body.experiment.id
    await env.request.post(`/api/experiments/${id}/start`)
    await drainQueue(env.runtime)
    const comparison=await env.request.get(`/api/analysis/experiments/${id}/compare`)
    const pair=comparison.body.pairs[0]
    const reg=await env.request.post("/api/regressions").send({baselineId:pair.baselineId,candidateId:pair.candidateId,reason:"执行退化"})
    let row=(await env.request.get("/api/regressions")).body.items[0]
    await env.request.patch(`/api/regressions/${reg.body.id}`).send({status:"in_progress",actor:"QA",reason:"修复",expectedUpdatedAt:row.updated_at})
    row=(await env.request.get("/api/regressions")).body.items[0]
    const retest=await env.request.post(`/api/regressions/${row.id}/retest`).send({agentConfigId:normal.id,expectedUpdatedAt:row.updated_at})
    expect(retest.status).toBe(201)
    expect(retest.body.experiment.taskVersions).toEqual({"DESIGN-L2-002":1})
    expect(retest.body.experiment.variants).toHaveLength(1)
    expect((await env.request.post(`/api/regressions/${row.id}/retest`).send({expectedUpdatedAt:row.updated_at})).status).toBe(409)
    await env.request.post(`/api/experiments/${retest.body.experiment.id}/start`)
    await drainQueue(env.runtime)
    row=(await env.request.get("/api/regressions")).body.items[0]
    const close={status:"closed",actor:"QA",reason:"原任务全部通过",expectedUpdatedAt:row.updated_at,experimentId:id}
    expect((await env.request.patch(`/api/regressions/${row.id}`).send(close)).status).toBe(400)
    expect((await env.request.patch(`/api/regressions/${row.id}`).send({...close,experimentId:retest.body.experiment.id})).status).toBe(200)
    const trial=env.runtime.db.listTrials({experimentId:retest.body.experiment.id})[0]!
    const detail=await env.request.get(`/api/trials/${trial.id}`)
    const report=await env.request.get(`/api/evaluation-runs/${detail.body.evaluationRuns[0].id}`)
    expect(report.body.explanation.formula).toContain("综合分")
    expect(report.body.explanation.reasons).toEqual([])
  } finally {env.cleanup()}
})

test("真实接入验收通过真实适配器管线验证随机输入，缺配置回读不得冒充通过", async () => {
  const env=createTestEnv()
  const originalFetch=globalThis.fetch
  try {
    env.runtime.config.octoagent.baseURL="http://octo.test"
    const created=await env.request.post("/api/agents").send({name:"acceptance",adapter:"octoagent",modelProviderId:"p",modelId:"m",capabilities:{module:"external"}})
    const agent=env.runtime.db.getAgentConfig(created.body.agent.id)!
    let configAvailable=false
    globalThis.fetch=(async(input: Parameters<typeof fetch>[0],init?: RequestInit)=>{
      const path=new URL(String(input)).pathname
      const directory=new Headers(init?.headers).get("x-opencode-directory")!
      if(path==="/provider") return Response.json({all:[{id:"p",models:{m:{}}}]})
      if(path==="/session" && init?.method==="POST") return Response.json({id:"s-accept"})
      if(path.endsWith("/prompt_async")) {
        const data=readFileSync(join(directory,"probe-input.json"),"utf8")
        writeFileSync(join(directory,"eval-probe.json"),data)
        return new Response(null,{status:204})
      }
      if(path.endsWith("/message")) return Response.json([{id:"a",role:"assistant",finish_reason:"stop",parts:[{type:"text",text:"完成"}]}])
      if(path.endsWith("/metrics")) return Response.json(configAvailable?{config:buildExpectedConfig(agent,{})}:{})
      return Response.json({})
    }) as unknown as typeof fetch
    const run=await env.request.post("/api/diagnostics/octoagent/acceptance").send({agentConfigId:agent.id})
    expect(run.status).toBe(201)
    await drainQueue(env.runtime)
    let result=(await env.request.get("/api/diagnostics/acceptance")).body.items[0]
    expect(result.stages.artifacts).toBe(true)
    expect(result.accepted).toBe(false)
    expect(result.stages.config).toBe("config-unverified")
    configAvailable=true
    const second=await env.request.post("/api/diagnostics/octoagent/acceptance").send({agentConfigId:agent.id,unlimitedTokens:true})
    expect(second.status).toBe(201)
    expect(env.runtime.db.getExperiment(second.body.experimentId)?.budget.unlimitedTokens).toBe(true)
    const ports = createExecutionPorts({db: env.runtime.db, queue: env.runtime.queue, store: env.runtime.store})
    expect((await ports.loadExecutionBundle(second.body.trialId))?.budget.tokens).toBeUndefined()
    await drainQueue(env.runtime)
    result=(await env.request.get("/api/diagnostics/acceptance")).body.items[0]
    expect(result.accepted).toBe(true)
  } finally {globalThis.fetch=originalFetch;env.cleanup()}
}, 15000)


test("来源任务编辑保留归档附件与来源，新版本回到草稿且不影响已发布旧版本", async () => {
  const env=createTestEnv()
  try {
    const template=env.runtime.db.getTaskVersions("DESIGN-L2-002")[0]!
    const task={...template,id:"SOURCE-EDIT",attachments:[{path:"assets/import-only.txt",sha256:"",size:1}]}
    const imported=await env.request.post('/api/benchmarks/import').send({source:{id:"source-edit",repository:"https://example.com/source",revision:"1",license:"internal",mode:"adapted"},taskSetId:"source-edit",tasks:[{yaml:serializeTaskYaml(task),originalId:"original-1",family:"family-1",assets:[{path:task.attachments[0]!.path,base64:Buffer.from('input').toString('base64')}]}]})
    expect(imported.status).toBe(201)
    env.runtime.db.db.query("UPDATE task_metadata SET status='published' WHERE task_id='SOURCE-EDIT'").run()
    const yaml=(await env.request.get('/api/tasks/SOURCE-EDIT/yaml')).body.yaml
    const edit=await env.request.put('/api/tasks/SOURCE-EDIT').send({yaml})
    expect(edit.status).toBe(201)
    expect(edit.body.version).toBe(2)
    const rows=env.runtime.db.db.query("SELECT version,status,source_id FROM task_metadata WHERE task_id='SOURCE-EDIT' ORDER BY version").all()
    expect(rows).toEqual([{version:1,status:'published',source_id:'source-edit'},{version:2,status:'draft',source_id:'source-edit'}])
    const versions=(await env.request.get('/api/tasks?allVersions=true')).body.tasks.filter((t:any)=>t.id==='SOURCE-EDIT')
    expect(versions).toHaveLength(2)
    expect(versions.find((t:any)=>t.version===1).status).toBe('published')
  } finally {env.cleanup()}
})

test("表单定义转换与新附件上传生成不可变版本，路径穿越被拒绝", async () => {
  const env=createTestEnv()
  try {
    const yaml=(await env.request.get('/api/tasks/DESIGN-L2-002/yaml')).body.yaml
    const parsed=await env.request.post('/api/tasks/definition').send({yaml})
    expect(parsed.status).toBe(200)
    const definition=parsed.body.definition
    definition.input.attachments=['new-input.txt']
    definition.input.prompt='读取附件并生成页面'
    const serialized=await env.request.post('/api/tasks/definition').send({definition})
    expect(serialized.status).toBe(200)
    const result=await env.request.put('/api/tasks/DESIGN-L2-002').send({yaml:serialized.body.yaml,assets:[{path:'new-input.txt',base64:Buffer.from('new input').toString('base64')}]})
    expect(result.status).toBe(201)
    const task=env.runtime.db.getTaskVersion('DESIGN-L2-002',2)!
    expect(Buffer.from(env.runtime.store.readAsset(task.attachments[0]!.sha256)!).toString()).toBe('new input')
    expect(env.runtime.db.getTaskVersion('DESIGN-L2-002',1)!.attachments).toHaveLength(0)
    definition.input.attachments=['../outside.txt']
    const unsafe=await env.request.post('/api/tasks/definition').send({definition})
    expect((await env.request.put('/api/tasks/DESIGN-L2-002').send({yaml:unsafe.body.yaml})).status).toBe(400)
    expect((await env.request.post('/api/tasks/definition').send({definition:{}})).status).toBe(400)
  } finally {env.cleanup()}
})

test("整场预算包含此前执行，额度耗尽的后续任务不再调用 Agent", async () => {
  const env=createTestEnv()
  try {
    const agent=env.runtime.db.listAgentConfigs().find(a=>a.name==='Demo Agent·正常')!
    const created=await env.request.post('/api/experiments').send({name:'budget',taskVersionIds:['DESIGN-L2-002'],repeatCount:2,budget:{totalTokens:100},variants:[{label:'A',agentConfigId:agent.id}]})
    expect(created.status).toBe(201)
    const id=created.body.experiment.id
    await env.request.post('/api/experiments/'+id+'/start')
    await drainQueue(env.runtime)
    const trials=env.runtime.db.listTrials({experimentId:id,limit:-1})
    expect(trials.every(t=>t.status==='budget-exceeded')).toBe(true)
    expect(trials.filter(t=>env.runtime.db.getTraceEvents(t.id).some(e=>e.type==='session.start'))).toHaveLength(1)
    const detail=await env.request.get('/api/experiments/'+id)
    expect(detail.body.experiment.budgetState.totalRemaining).toBe(0)
    expect(detail.body.experiment.budgetState.usedTokens).toBe(4200)
    const missingPrice=await env.request.post('/api/experiments').send({name:'bad-budget',taskVersionIds:['DESIGN-L2-002'],budget:{maxCost:1},variants:[{label:'A',agentConfigId:agent.id}]})
    expect(missingPrice.status).toBe(400)
  } finally {env.cleanup()}
})

test("报告导出转义HTML并保留数值，趋势隔离调试实验及不同任务版本", async () => {
  const env=createTestEnv()
  try {
    const agent=env.runtime.db.listAgentConfigs().find(a=>a.name==='Demo Agent·正常')!
    await env.request.patch('/api/agents/'+agent.id).send({harness:{apiKey:'export-secret'}})
    const created=await env.request.post('/api/experiments').send({name:'<img src=x onerror=alert(1)>',taskVersionIds:['DESIGN-L2-002'],budget:{tokens:10000},variants:[{label:'A',agentConfigId:agent.id}]})
    const id=created.body.experiment.id
    await env.request.post('/api/experiments/'+id+'/start')
    await drainQueue(env.runtime)
    const json=await env.request.get('/api/experiments/'+id+'/report?format=json')
    expect(json.status).toBe(200)
    expect(json.text).not.toContain('export-secret')
    expect(json.body.experiment.budget.tokens).toBe(10000)
    expect(json.body.trials[0].report.records.length).toBeGreaterThan(0)
    const html=await env.request.get('/api/experiments/'+id+'/report?format=html')
    expect(html.text).toContain('&lt;img')
    expect(html.text).not.toContain('<img src=x')
    expect((await env.request.get('/api/insights')).body.points).toHaveLength(0)
    const template=env.runtime.db.getTaskVersion('DESIGN-L2-002',1)!
    env.runtime.db.insertTaskVersion({...template,version:2},[],template.evaluators,template.taskSetId!)
    const latest=await env.request.post('/api/experiments/'+id+'/clone').send({strategy:'latest'})
    await env.request.post('/api/experiments/'+latest.body.experiment.id+'/start')
    await drainQueue(env.runtime)
    const insights=(await env.request.get('/api/insights?includeDebug=true')).body
    expect(insights.points).toHaveLength(2)
    expect(new Set(insights.points.map((p:any)=>p.scopeHash)).size).toBe(2)
    expect(insights.coverage.some((c:any)=>c.module==='design' && c.tasks>0)).toBe(true)
  } finally {env.cleanup()}
})
