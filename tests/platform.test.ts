import {createLegacyDesignEnv as createTestEnv} from './legacy-design-env'
import { afterAll, beforeAll, expect, test } from "bun:test"
import { drainQueue, type TestEnv } from "./helpers"
import { serializeTaskYaml } from "@octoagent-eval/task-schema"
import { browserParamsSchema, createOpenAIJudgeClient } from "@octoagent-eval/evaluator"
import { pairedStatistics } from "../apps/server/src/reports"
let env: TestEnv
beforeAll(() => {env=createTestEnv()})
afterAll(() => env.cleanup())

test("来源导入是原子的，重复版本与附件缺失被拒绝", async () => {
  const task=env.runtime.db.getTaskVersions("DESIGN-L2-002")[0]!
  const body={source:{id:"internal-qa-v1",repository:"https://example.com/internal",revision:"v1",license:"internal",mode:"internal"},taskSetId:"qa",tasks:[{yaml:serializeTaskYaml({...task,id:"QA-IMPORT"}),originalId:task.id,family:"qa-page"}]}
  expect((await env.request.post('/api/benchmarks/import').send(body)).status).toBe(201)
  expect((await env.request.post('/api/benchmarks/import').send(body)).status).toBe(400)
  const broken={...body,tasks:[{...body.tasks[0]!,yaml:serializeTaskYaml({...task,id:"QA-MISSING",attachments:[{path:"missing.png",sha256:"",size:1}]})}]}
  expect((await env.request.post('/api/benchmarks/import').send(broken)).status).toBe(400)
  expect(env.runtime.db.getTaskVersions("QA-MISSING")).toHaveLength(0)
})

test("任务发布需正反例验证和具名审核", async () => {
  const task=env.runtime.db.getTaskVersions("QA-IMPORT")[0]!
  const body={version:1,status:"published",reviewer:"QA",reason:"验收"}
  expect((await env.request.patch('/api/tasks/QA-IMPORT/status').send(body)).status).toBe(409)
  const good={'index.html':'<html><title>OctoAgent</title><body>OctoAgent</body></html>'}
  const verified=await env.request.post('/api/tasks/QA-IMPORT/fixtures').send({version:task.version,good,bad:{}})
  expect(verified.status).toBe(200)
  expect(verified.body.verified).toBe(true)
  expect((await env.request.patch('/api/tasks/QA-IMPORT/status').send({...body,status:'checked'})).status).toBe(200)
  expect((await env.request.patch('/api/tasks/QA-IMPORT/status').send(body)).status).toBe(200)
  expect((await env.request.get('/api/benchmarks')).body.published).toBe(1)
})

test("并发启动、正式报表、复评历史、复核冲突和回归流转", async () => {
  const agents=env.runtime.db.listAgentConfigs()
  const normal=agents.find(a=>a.name==='Demo Agent·正常')!, missing=agents.find(a=>a.name==='Demo Agent·执行失败')!
  const created=await env.request.post('/api/experiments').send({name:'workflow',type:'ab',taskVersionIds:['DESIGN-L2-002'],repeatCount:2,
    variants:[{label:'A',agentConfigId:normal.id},{label:'B',agentConfigId:missing.id}]})
  const id=created.body.experiment.id
  const starts=await Promise.all([env.request.post('/api/experiments/'+id+'/start'),env.request.post('/api/experiments/'+id+'/start')])
  expect(starts.map(r=>r.body.trialCount)).toEqual([4,4])
  await drainQueue(env.runtime)
  const comparison=await env.request.get('/api/analysis/experiments/'+id+'/compare')
  expect(comparison.body.variants[0].formalResults.passed).toBe(2)
  expect(comparison.body.variants[1].formalResults.passed).toBe(0)
  const baseline=await env.request.post('/api/baselines').send({experimentId:id,variantId:created.body.experiment.variants[0].id})
  expect(baseline.status).toBe(201)
  const pair=comparison.body.pairs[0]
  const reg=await env.request.post('/api/regressions').send({baselineId:pair.baselineId,candidateId:pair.candidateId,reason:'遗漏产物'})
  expect(reg.status).toBe(200)
  const records=await env.request.get('/api/regressions')
  const row=records.body.items.find((r:any)=>r.id===reg.body.id)
  const moved=await env.request.patch('/api/regressions/'+row.id).send({status:'in_progress',actor:'QA',reason:'修复',expectedUpdatedAt:row.updated_at})
  expect(moved.status).toBe(200)
  expect((await env.request.patch('/api/regressions/'+row.id).send({status:'closed',actor:'QA',reason:'修复',expectedUpdatedAt:row.updated_at})).status).toBe(409)
  const detail=await env.request.get('/api/trials/'+pair.baselineId)
  const run=detail.body.evaluationRuns[0].id
  const evidence=await env.request.get('/api/evaluation-runs/'+run)
  const body={reviewer:'QA',verdict:'failed',reason:'人工检查',evidenceId:evidence.body.records[0].evidence[0].id}
  expect((await env.request.post('/api/evaluation-runs/'+run+'/reviews').send(body)).status).toBe(201)
  expect((await env.request.post('/api/evaluation-runs/'+run+'/reviews').send(body)).status).toBe(409)
  expect((await env.request.post('/api/trials/'+pair.baselineId+'/reevaluate').send({mode:'recompute',sourceId:run})).status).toBe(201)
  expect((await env.request.get('/api/trials/'+pair.baselineId)).body.evaluationRuns.length).toBe(3)
  expect((await env.request.get('/api/analysis/experiments/'+id+'/compare')).body.pairs).toHaveLength(2)
})

test("图片 Judge 确实发送 image_url，按任务而非重复次数汇总", async () => {
  let sent:any
  const judge=createOpenAIJudgeClient({baseURL:'https://judge.test',model:'vision',fetchImpl:(async (_url,options)=>{
    sent=JSON.parse(options!.body as string)
    return Response.json({choices:[{message:{content:JSON.stringify({rating:4,ratingMax:5,rationale:'ok',confidence:'high'})}}]})
  }) as typeof fetch})
  await judge.judge({task:env.runtime.db.getTaskVersions('DESIGN-L2-002')[0]!,evidenceSummary:'页面',images:[{label:'候选',url:'data:image/png;base64,AA=='}]})
  expect(sent.messages[1].content.some((part:any)=>part.type==='image_url')).toBe(true)
  expect(browserParamsSchema.safeParse({steps:[{action:'click'}]}).success).toBe(false)
  const stats=pairedStatistics([{task:'a',version:1,delta:10},{task:'a',version:1,delta:10},{task:'b',version:1,delta:-10}])
  expect(stats[0]!.tasks).toBe(2)
  expect(stats[0]!.mean).toBe(0)
})

test("构建页面、资源与业务深链可通过正常应用入口读取", async () => {
  const root=await env.request.get('/')
  expect(root.status).toBe(200)
  expect(root.text).toContain('id="app"')
  const asset=root.text.match(/src="([^"]+\.js)"/)?.[1]
  expect(asset).toBeDefined()
  const script=await env.request.get(asset!)
  expect(script.status).toBe(200)
  expect(String(script.headers['content-type'])).toContain('javascript')
  expect((await env.request.get('/regressions')).text).toContain('id="app"')
  expect((await env.request.get('/benchmarks')).text).toContain('id="app"')
  expect((await env.request.get('/api/operations')).body.usage.tokens).toBeGreaterThanOrEqual(0)
})
