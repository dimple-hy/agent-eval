import { describe, expect, test } from "bun:test"
import { OctoAgentAdapter, OctoAgentClient } from "@octoagent-eval/adapters"
import type { AdapterEvent, AdapterSessionSpec, RuntimeAdapter } from "@octoagent-eval/adapters"
import type { TaskVersion, AgentConfig } from "@octoagent-eval/protocol"
import { compareConfig } from "@octoagent-eval/execution-worker"

const agent: AgentConfig = {
  id: "agent-1",
  name: "被测 Agent",
  kind: "agent",
  adapter: "octoagent",
  modelId: "gpt-4o",
  harness: {},
  skill: {},
  capabilities: {
    agent: "被测 Agent",
    module: "external",
    multiTurn: true,
    fileInput: true,
    imageInput: false,
    streamingEvents: true,
    contextMetrics: true,
    configInjection: true,
    faultInjection: false,
    crossSession: false,
  },
  configSnapshot: {},
  version: 1,
  createdAt: 0,
}

const task: TaskVersion = {
  id: "T-1",
  version: 1,
  name: "任务",
  module: "design",
  difficulty: "L1",
  critical: false,
  prompt: "生成 index.html",
  execution: { mode: "api", repeat: 1, timeoutSeconds: 600, maxInfraRetries: 1, interaction: "scripted" },
  budget: { tokens: 1000, targetDurationSeconds: 60 },
  expected: { requiredOutputs: [] },
  scoring: { profile: "default-v1", passScore: 70, evidenceCoverageRequired: true },
  evaluators: [],
  attachments: [],
  taskSetId: "dev",
  createdAt: 0,
}

function makeSpec(over: Partial<AdapterSessionSpec> = {}): { spec: AdapterSessionSpec; events: AdapterEvent[] } {
  const events: AdapterEvent[] = []
  const spec: AdapterSessionSpec = {
    trialId: "trial-1",
    workspaceDir: "/tmp/w",
    task,
    agent,
    variables: {},
    expectedConfig: { agent: "被测 Agent", model: "gpt-4o" },
    inputManifest: { "a.json": "sha" },
    emit: (e) => events.push(e),
    signal: new AbortController().signal,
    ...over,
  }
  return { spec, events }
}

describe("OctoAgent 适配器(HTTP 桥接)", () => {
  test("同一消息从空parts流式补全时保留工具起止和最终文本，重复轮询不重复计数", async () => {
    let polls = 0
    const fetchImpl = (async (url: Parameters<typeof fetch>[0],init?:RequestInit) => {
      const path=new URL(String(url)).pathname
      if(path==="/session" && init?.method==="POST")return Response.json({id:"stream"})
      if(path.endsWith("/prompt_async"))return new Response(null,{status:204})
      if(path==="/session/status")return Response.json({stream:{type:"idle"}})
      if(path.endsWith("/message")) {
        polls++
        return Response.json([{info:{id:"streaming-message",role:"assistant",...(polls>=4?{finish:"stop"}:{})},parts:polls===1?[]:[
          {id:"text",type:"text",text:polls>=4?"全部完成":"正在"},
          {id:"tool",callID:"call-1",type:"tool",tool:"write",state:{status:polls>=4?"completed":"running",input:{path:"index.html"}}},
        ]}])
      }
      return new Response(null,{status:404})
    }) as typeof fetch
    const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:"http://stream.test",fetchImpl}),{pollIntervalMs:1})
    const {spec,events}=makeSpec()
    expect((await adapter.run(spec)).status).toBe("completed")
    expect(events.filter(event=>event.type==="tool.start")).toHaveLength(1)
    expect(events.filter(event=>event.type==="tool.end")).toHaveLength(1)
    expect(events.filter(event=>event.type==="assistant.message").map(event=>event.data?.text)).toEqual(["全部完成"])
    expect(events.find(event=>event.type==="tool.end")?.data?.callId).toBe("call-1")
  })
  test("无增强metrics时从每条原生assistant回读模型，未知字段不从期望配置补齐", async () => {
    async function run(infos: Array<Record<string, unknown>>) {
      const fetchImpl = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const path = new URL(String(url)).pathname
        if (path === "/session" && init?.method === "POST") return Response.json({id:"native"})
        if (path.endsWith("/prompt_async")) return new Response(null, {status:204})
        if (path.endsWith("/message")) return Response.json(infos.map((info, i) => ({info: {id:"m"+i,role:"assistant",finish:"stop",...info},parts:[]})))
        if (path === "/session/status") return Response.json({native:{type:"idle"}})
        return new Response(null, {status:404})
      }) as typeof fetch
      const adapter = new OctoAgentAdapter(new OctoAgentClient({baseURL:"http://native.test",fetchImpl}), {pollIntervalMs:1})
      const {spec,events} = makeSpec({expectedConfig:{model:"chosen",modelProviderId:"provider"}})
      return {result:await adapter.run(spec),events,spec}
    }
    const native = await run([{modelID:"chosen",providerID:"provider",agent:"octo_ai"}])
    expect(native.result.actualConfig).toEqual({model:"chosen",modelProviderId:"provider",runtimeAgent:"octo_ai",readbackSource:"native-assistant-metadata"})
    expect(compareConfig(native.spec.expectedConfig,native.result.actualConfig)).toBe("ok")
    expect(native.events.some(event=>event.type==="config.readback")).toBe(true)
    const different = await run([{modelID:"different",providerID:"provider"}])
    expect(compareConfig(different.spec.expectedConfig,different.result.actualConfig)).toBe("config-mismatch")
    const missing = await run([{}])
    expect(missing.result.actualConfig).toBeUndefined()
    const partial = await run([{modelID:"chosen",providerID:"provider"},{}])
    expect(partial.result.actualConfig).toBeUndefined()
    const mixed = await run([{modelID:"chosen",providerID:"provider"},{modelID:"other",providerID:"provider"}])
    expect(mixed.result.actualConfig?.observedModels).toHaveLength(2)
    expect(compareConfig(mixed.spec.expectedConfig,mixed.result.actualConfig)).toBe("config-mismatch")
    expect(compareConfig({...native.spec.expectedConfig,harness:{enabled:true}},native.result.actualConfig)).toBe("config-mismatch")
  })
  test("正常完成:创建会话 → prompt → 轮询消息 → 会话导出 → 指标回读", async () => {
    const handler = {
      async fetch(req: Request) {
        const p = new URL(req.url).pathname
        if (req.method === "POST" && p === "/session") {
          return Response.json({ id: "sess-1" })
        }
        if (req.method === "POST" && p === "/session/sess-1/prompt_async") {
          return new Response(null, { status: 204 })
        }
        if (req.method === "GET" && p === "/session/sess-1/message") {
          return Response.json([
            {
              id: "m1",
              role: "assistant",
              finish_reason: "end_turn",
              parts: [{ type: "text", text: "任务完成,已生成 index.html" }],
            },
          ])
        }
        if (req.method === "POST" && p === "/session/sess-1/export") {
          return Response.json({ ok: true })
        }
        if (req.method === "GET" && p === "/eval/task/trial-1/metrics") {
          return Response.json({ tokens: 1234, tool_calls: 2, config: { agent: "被测 Agent", model: "gpt-4o" } })
        }
        return new Response("not found", { status: 404 })
      },
    }

    {
      const adapter: RuntimeAdapter = new OctoAgentAdapter(
        new OctoAgentClient({ baseURL: "http://runtime.test", apiKey: "test-key", fetchImpl: ((url, init) => handler.fetch(new Request(url as string, init))) as typeof fetch }),
        { pollIntervalMs: 5 },
      )
      const { spec, events } = makeSpec()
      const result = await adapter.run(spec)

      expect(result.status).toBe("completed")
      expect(result.actualConfig).toEqual({ agent: "被测 Agent", model: "gpt-4o" })
      expect(result.usage?.tokens).toBe(1234)
      expect(result.usage?.toolCalls).toBe(2)

      const types = events.map((e) => e.type)
      expect(types).toContain("session.start")
      expect(types).toContain("assistant.message")
      expect(types).toContain("session.end")
    }
  })

  test("中止:信号中止后返回 aborted 并调用 abort 接口", async () => {
    let abortCalled = 0
    const handler = {
      async fetch(req: Request) {
        const p = new URL(req.url).pathname
        if (req.method === "POST" && p === "/session") return Response.json({ id: "sess-2" })
        if (req.method === "POST" && p === "/session/sess-2/prompt_async") return new Response(null, { status: 204 })
        if (req.method === "GET" && p === "/session/sess-2/message") return Response.json([])
        if (req.method === "POST" && p === "/session/sess-2/abort") {
          abortCalled += 1
          return new Response(null, { status: 204 })
        }
        return new Response("not found", { status: 404 })
      },
    }

    {
      const controller = new AbortController()
      const adapter: RuntimeAdapter = new OctoAgentAdapter(
        new OctoAgentClient({ baseURL: "http://runtime.test", fetchImpl: ((url, init) => handler.fetch(new Request(url as string, init))) as typeof fetch }),
        { pollIntervalMs: 20, idlePollsBeforeDone: 100 },
      )
      const { spec, events } = makeSpec({ signal: controller.signal })
      const timer = setTimeout(() => controller.abort(), 150)

      const result = await adapter.run(spec)
      clearTimeout(timer)

      expect(result.status).toBe("aborted")
      expect(abortCalled).toBeGreaterThan(0)
      expect(events.find(event=>event.type==="session.end")?.data?.remoteAbortAcknowledged).toBe(true)
    }
  })
})

test("取消请求保留远端HTTP确认，失败或连接异常不冒充已确认", async () => {
  for(const status of [204,500]) {
    const client=new OctoAgentClient({baseURL:"http://abort.test",fetchImpl:(async()=>new Response(null,{status})) as unknown as typeof fetch})
    expect(await client.abort("s","/isolated")).toBe(status===204)
  }
  const missing=new OctoAgentClient({baseURL:"http://abort.test",fetchImpl:(async()=>{throw new Error("test-only")}) as unknown as typeof fetch})
  expect(await missing.abort("s","/isolated")).toBe(false)
})

test("Token 预算按消息累计且不重复计数，超限会中止远端会话", async () => {
  let aborts=0
  const fetchImpl=(async (input: Parameters<typeof fetch>[0])=>{
    const path=new URL(String(input)).pathname
    if(path==='/session') return Response.json({id:'budget'})
    if(path.endsWith('/abort')) {aborts++;return Response.json({})}
    if(path.endsWith('/status')) return Response.json({budget:{type:'busy'}})
    if(path.endsWith('/message')) return Response.json([
      {id:'one',role:'assistant',tokens:{input:40,output:20}},
      {id:'two',role:'assistant',tokens:{total:60}},
    ])
    return Response.json({})
  }) as unknown as typeof fetch
  const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://runtime.test',fetchImpl}),{pollIntervalMs:1})
  const {spec}=makeSpec({tokenBudget:100})
  const result=await adapter.run(spec)
  expect(result.status).toBe('budget-exceeded')
  expect(result.usage?.tokens).toBe(120)
  expect(aborts).toBe(1)
})

test("无可信结束信号的长期静默不判为成功，取消请求保留工作目录", async () => {
  let abortDirectory:string|null=null
  const fetchImpl=(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const path=new URL(String(input)).pathname
    if(path==='/session') return Response.json({id:'idle'})
    if(path.endsWith('/message')) return Response.json([])
    if(path.endsWith('/abort')) abortDirectory=new Headers(init?.headers).get('x-opencode-directory')
    return Response.json({})
  }) as unknown as typeof fetch
  const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://runtime.test',fetchImpl}),{pollIntervalMs:1,hardIdlePollsBeforeDone:2})
  const {spec}=makeSpec()
  const result=await adapter.run(spec)
  expect(result.status).toBe('failed')
  expect(result.agentError?.kind).toBe('infra_error')
  expect(abortDirectory as string | null).toBe(spec.workspaceDir)
})

test('未完成消息的占位0用量保持未知，终止消息真实0与流式正用量分别保留',async()=>{
 async function run(tokens:unknown,finish?:string,role='assistant'){
  const fetchImpl=(async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
   const path=new URL(String(url)).pathname
   if(path==='/session'&&init?.method==='POST')return Response.json({id:'usage'})
   if(path.endsWith('/prompt_async'))return new Response(null,{status:204})
   if(path==='/session/status')return Response.json({usage:{type:'idle'}})
   if(path.endsWith('/message'))return Response.json([{info:{id:'m',role,tokens,...(finish?{finish}:{})},parts:[]}])
   if(path.endsWith('/abort'))return new Response(null,{status:204})
   return new Response(null,{status:404})
  }) as typeof fetch
  const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://usage.test',fetchImpl}),{pollIntervalMs:1,hardIdlePollsBeforeDone:2,idlePollsBeforeDone:1})
  return adapter.run(makeSpec().spec)
 }
 expect((await run({input:0,output:0})).usage?.tokens).toBeUndefined()
 expect((await run({total:0},'stop')).usage?.tokens).toBe(0)
 expect((await run({input:3,output:2})).usage?.tokens).toBe(5)
 expect((await run({total:-1},'stop')).usage?.tokens).toBeUndefined()
 expect((await run({total:2},undefined,'user')).usage?.tokens).toBeUndefined()
})

test('原生assistant明确终止错误在idle时立即收敛，不保存上游错误正文',async()=>{
 let polls=0
 const fetchImpl=(async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  const path=new URL(String(url)).pathname
  if(path==='/session'&&init?.method==='POST')return Response.json({id:'native-error'})
  if(path.endsWith('/prompt_async'))return new Response(null,{status:204})
  if(path==='/session/status')return Response.json({'native-error':{type:'idle'}})
  if(path.endsWith('/message')){polls++;return Response.json([{info:{id:'m',role:'assistant',tokens:{input:0,output:0},error:{name:'UnknownError',data:{message:'private upstream body'}}},parts:[]}])}
  if(path.endsWith('/abort'))return new Response(null,{status:204})
  return new Response(null,{status:404})
 }) as typeof fetch
 const {spec,events}=makeSpec(),adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://native-error.test',fetchImpl}),{pollIntervalMs:1,hardIdlePollsBeforeDone:3})
 const result=await adapter.run(spec)
 expect(result.status).toBe('failed');expect(result.agentError?.kind).toBe('infra_error')
 expect(result.usage?.tokens).toBeUndefined();expect(polls).toBe(1)
 expect(JSON.stringify({result,events})).not.toContain('private upstream body')
 expect(events.find(e=>e.type==='session.end')?.data?.reason).toBe('native-assistant-error')
})

test('原生服务仍busy或retry时不把旧错误当终态，后续完成消息仍可收敛',async()=>{
 let polls=0,aborts=0
 const fetchImpl=(async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  const path=new URL(String(url)).pathname
  if(path==='/session'&&init?.method==='POST')return Response.json({id:'retry-error'})
  if(path.endsWith('/prompt_async'))return new Response(null,{status:204})
  if(path==='/session/status')return Response.json({'retry-error':{type:polls===0?'retry':'idle'}})
  if(path.endsWith('/message')){polls++;return Response.json([{info:{id:'old',role:'assistant',error:{name:'UnknownError'},tokens:{input:0,output:0}},parts:[]},...(polls>1?[{info:{id:'new',role:'assistant',finish:'stop',tokens:{input:2,output:1}},parts:[]}]:[])])}
  if(path.endsWith('/abort')){aborts++;return new Response(null,{status:204})}
  return new Response(null,{status:404})
 }) as typeof fetch
 const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://retry-error.test',fetchImpl}),{pollIntervalMs:1,idlePollsBeforeDone:1})
 const result=await adapter.run(makeSpec().spec)
 expect(result.status).toBe('completed');expect(result.usage?.tokens).toBe(3);expect(aborts).toBe(0)
})

test('取消保留已观测部分Token但不将其标成完整总用量',async()=>{
 const controller=new AbortController();let messages=0
 const fetchImpl=(async(input:RequestInfo|URL)=>{const path=new URL(String(input)).pathname
  if(path==='/session')return Response.json({id:'partial'})
  if(path.endsWith('/prompt_async'))return new Response(null,{status:204})
  if(path==='/session/status')return Response.json({partial:{type:'busy'}})
  if(path.endsWith('/message')){messages++;setTimeout(()=>controller.abort(),5);return Response.json([{info:{id:'a',role:'assistant',finish:'tool-calls',tokens:{total:42}},parts:[]}])}
  if(path.endsWith('/abort'))return new Response(null,{status:204})
  return Response.json({})
 }) as typeof fetch
 const adapter=new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://partial.test',fetchImpl}),{pollIntervalMs:20})
 const {spec}=makeSpec({signal:controller.signal});const result=await adapter.run(spec)
 expect(messages).toBeGreaterThan(0);expect(result.status).toBe('aborted');expect(result.usage?.tokens).toBeUndefined()
 expect((result.usage as {observedTokens?:number}|undefined)?.observedTokens).toBe(42)
})
