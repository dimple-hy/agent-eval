import { describe, expect, test } from "bun:test"
import { OctoAgentAdapter, OctoAgentClient } from "@octoagent-eval/adapters"
import type { AdapterEvent, AdapterSessionSpec, RuntimeAdapter } from "@octoagent-eval/adapters"
import type { TaskVersion, AgentConfig } from "@octoagent-eval/protocol"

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
  test("正常完成:创建会话 → prompt → 轮询消息 → 会话导出 → 指标回读", async () => {
    const server = Bun.serve({
      port: 0,
      async fetch(req) {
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
    })

    try {
      const adapter: RuntimeAdapter = new OctoAgentAdapter(
        new OctoAgentClient({ baseURL: server.url.origin, apiKey: "test-key" }),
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
    } finally {
      server.stop()
    }
  })

  test("中止:信号中止后返回 aborted 并调用 abort 接口", async () => {
    let abortCalled = 0
    const server = Bun.serve({
      port: 0,
      async fetch(req) {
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
    })

    try {
      const controller = new AbortController()
      const adapter: RuntimeAdapter = new OctoAgentAdapter(
        new OctoAgentClient({ baseURL: server.url.origin }),
        { pollIntervalMs: 20, idlePollsBeforeDone: 100 },
      )
      const { spec } = makeSpec({ signal: controller.signal })
      const timer = setTimeout(() => controller.abort(), 150)

      const result = await adapter.run(spec)
      clearTimeout(timer)

      expect(result.status).toBe("aborted")
      expect(abortCalled).toBeGreaterThan(0)
    } finally {
      server.stop()
    }
  })
})
