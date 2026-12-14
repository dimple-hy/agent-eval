import { expect, test } from "bun:test"
import { createJudgeClientFromEnv, resolveJudgeConnection } from "@octoagent-eval/evaluator"
import type { TaskVersion } from "@octoagent-eval/protocol"
import { createTestEnv } from "../helpers"

test("Judge在内存解析本机凭据引用，逐次读取轮换凭据且不进入身份或错误文本", async () => {
  let calls = 0
  const sent: string[] = []
  const fetchImpl = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (String(url).endsWith("/config")) return Response.json({provider:{p:{options:{baseURL:"https://judge.test/v1",apiKey:"test-only-"+(++calls)}}}})
    sent.push(new Headers(init?.headers).get("authorization")!)
    return Response.json({choices:[{message:{content:JSON.stringify({rating:4,ratingMax:5,rationale:"test",issues:[],confidence:"high"})}}]})
  }) as typeof fetch
  const client = createJudgeClientFromEnv({AI_JUDGE_PROVIDER_CONFIG_URL:"http://127.0.0.1:5000/config",AI_JUDGE_PROVIDER_ID:"p",AI_JUDGE_MODEL:"vision"},fetchImpl)
  for (let i=0;i<2;i++) expect((await client.judge({task:{name:"test",prompt:"test"} as TaskVersion,evidenceSummary:"test"})).rating).toBe(4)
  expect(sent).toEqual(["Bearer test-only-1","Bearer test-only-2"])
  expect(client.id).toBe("provider:p:vision")
  const failed = createJudgeClientFromEnv({AI_JUDGE_BASE_URL:"https://judge.test",AI_JUDGE_MODEL:"vision"},
    (async()=>new Response("upstream contains test-only-secret",{status:401})) as unknown as typeof fetch)
  await expect(failed.judge({task:{name:"test",prompt:"test"} as TaskVersion,evidenceSummary:"test"})).rejects.toThrow("AI Judge HTTP 401")
})

test("凭据引用拒绝远程配置端点、缺配置及非HTTP模型地址", async () => {
  await expect(resolveJudgeConnection({providerConfigURL:"https://remote.test/config",providerId:"p",model:"m"})).rejects.toThrow("local HTTP")
  await expect(resolveJudgeConnection({providerConfigURL:"http://localhost/config",providerId:"p",model:"m"},
    (async()=>Response.json({provider:{p:{options:{baseURL:"file:///tmp/target",apiKey:"test"}}}})) as unknown as typeof fetch)).rejects.toThrow("HTTP/HTTPS")
  await expect(resolveJudgeConnection({providerConfigURL:"http://localhost/config",providerId:"p",model:"m"},
    (async()=>Response.json({})) as unknown as typeof fetch)).rejects.toThrow("unavailable")
})

test("运行状态识别内存提供方引用，并显示真实的待校准状态", async () => {
  const env=createTestEnv()
  try {
    Object.assign(env.runtime.config.judge,{providerConfigURL:"http://127.0.0.1/config",providerId:"p",model:"vision"})
    const result=await env.request.get("/api/operations")
    expect(result.body.configuration.judge).toBe(true)
    expect(result.body.judgeCalibration.status).toBe("unverified")
    expect(result.body.judgeCalibration.policyId).toBeNull()
  } finally {env.cleanup()}
})
