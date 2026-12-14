import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import type { AgentConfig, TaskVersion } from "@octoagent-eval/protocol"
import { createTestEnv, drainQueue, type TestEnv } from "./helpers"

let env: TestEnv | null = null

async function findAgent(request: TestEnv["request"], name: string): Promise<string> {
  const res = await request.get("/api/agents")
  const agents = res.body.agents as AgentConfig[]
  const a = agents.find((x) => x.name === name)
  if (!a) throw new Error(`Agent 不存在: ${name}`)
  return a.id
}

async function findTask(request: TestEnv["request"], id: string): Promise<TaskVersion> {
  const res = await request.get(`/api/tasks/${id}`)
  const versions = res.body.versions as TaskVersion[]
  if (versions.length === 0) throw new Error(`任务不存在: ${id}`)
  return versions[0]!
}

async function createExperiment(
  request: TestEnv["request"],
  body: Record<string, unknown>,
): Promise<string> {
  const res = await request.post("/api/experiments").send(body)
  if (res.status !== 201) throw new Error(`创建实验失败: ${JSON.stringify(res.body)}`)
  return (res.body.experiment as { id: string }).id
}

describe("闭环:任务导入 → 实验 → Demo 执行 → 客观评分 → 复评一致", () => {
  beforeAll(() => {
    env = createTestEnv({ seed: true })
  })

  afterAll(() => {
    env?.cleanup()
  })

  test("seed 已导入任务与 Demo Agents", async () => {
    const request = env!.request
    const tasks = await request.get("/api/tasks")
    const ids = (tasks.body.tasks as TaskVersion[]).map((t) => t.id)
    expect(ids).toContain("DESIGN-L3-001")
    expect(ids).toContain("INSIGHT-L3-001")
    expect(ids).toContain("HIDDEN-INSIGHT-001")

    const agents = await request.get("/api/agents")
    const names = (agents.body.agents as AgentConfig[]).map((a) => a.name)
    expect(names).toContain("Demo Agent·正常")
    expect(names).toContain("Demo Agent·数据缺陷")
  })

  test("A/B 实验:正常 vs 数据缺陷 → 分数差异且全部落库", async () => {
    const request = env!.request
    const task = await findTask(request, "DESIGN-L3-001")
    const agentA = await findAgent(request, "Demo Agent·正常")
    const agentB = await findAgent(request, "Demo Agent·数据缺陷")

    const expId = await createExperiment(request, {
      name: "闭环 A/B 看板任务",
      type: "ab",
      taskVersionIds: [task.id],
      repeatCount: 1,
      budget: { tokens: 200000 },
      scoringProfileId: "default-v1",
      passScore: 90,
      evidenceCoverageRequired: false,
      variants: [
        { label: "A-正常", agentConfigId: agentA, variables: {} },
        { label: "B-数据缺陷", agentConfigId: agentB, variables: {} },
      ],
    })

    const start = await request.post(`/api/experiments/${expId}/start`)
    expect(start.status).toBe(200)
    expect(start.body.trialCount).toBe(2)

    await drainQueue(env!.runtime)

    const detail = await request.get(`/api/experiments/${expId}`)
    const exp = detail.body.experiment
    expect(exp.status).toBe("completed")
    expect(detail.body.trials).toHaveLength(2)
    expect(detail.body.summary.trialCount).toBe(2)
    expect(detail.body.summary.completedCount).toBe(2)

    const trials = detail.body.trials as Array<{
      id: string
      status: string
      evaluatedAt?: number
      score: { score: number; formal: boolean; pass: boolean; coverageRate: number }
      traceCount: number
      artifactCount: number
    }>

    for (const t of trials) {
      expect(t.status).toBe("done")
      expect(t.evaluatedAt).toBeDefined()
      expect(t.traceCount).toBeGreaterThan(0)
      expect(t.artifactCount).toBeGreaterThan(0)
      expect(t.score).not.toBeNull()
    }

    const byLabel = new Map<string, typeof trials[number]>()
    for (const t of trials) {
      const expDetail = await request.get(`/api/trials/${t.id}`)
      const trial = expDetail.body.trial as { variantLabel: string }
      byLabel.set(trial.variantLabel!, t)
    }
    const scoreA = byLabel.get("A-正常")!.score!
    const scoreB = byLabel.get("B-数据缺陷")!.score!

    // Visual Judge is unconfigured, so a complete-looking artifact remains unverified.
    expect(scoreA.pass).toBe(false)
    expect(scoreA.formal).toBe(false)
    expect(scoreB.pass).toBe(false)
    expect(scoreA.score).toBeGreaterThan(scoreB.score)

    // 数据缺陷组 Q02 应为 0(rating),正常组 Q02 应为 5
    const detailA = await request.get(`/api/trials/${byLabel.get("A-正常")!.id}`)
    const detailB = await request.get(`/api/trials/${byLabel.get("B-数据缺陷")!.id}`)
    const q02A = detailA.body.scores.find((s: { metricId: string }) => s.metricId === "Q02")
    const q02B = detailB.body.scores.find((s: { metricId: string }) => s.metricId === "Q02")
    expect(q02A.rating).toBe(5)
    expect(q02B.rating).toBeLessThan(5)
  })

  test("复评一致:重新评价后分数不变,selfcheck 重算一致率 100%", async () => {
    const request = env!.request
    const experiments = await request.get("/api/experiments")
    const exp = (experiments.body.experiments as Array<{ id: string }>)[0]!
    const detail = await request.get(`/api/experiments/${exp.id}`)
    const trial = detail.body.trials[0] as { id: string; score: { score: number } }
    const before = trial.score.score

    const reeval = await request.post(`/api/trials/${trial.id}/reevaluate`)
    expect(reeval.status).toBe(200)
    expect(reeval.body.score.score).toBeCloseTo(before, 6)

    const selfcheck = await request.get("/api/selfcheck")
    expect(selfcheck.body.recomputeChecked).toBeGreaterThan(0)
    expect(selfcheck.body.recomputeConsistencyRate).toBe(1)
    expect(selfcheck.body.failedRecompute).toEqual([])
  })

  test("Agent 失败保留产物并照常评价(failed 终态)", async () => {
    const request = env!.request
    const task = await findTask(request, "DESIGN-L2-002")
    const agent = await findAgent(request, "Demo Agent·执行失败")

    const expId = await createExperiment(request, {
      name: "失败保留评价",
      type: "single",
      taskVersionIds: [task.id],
      repeatCount: 1,
      evidenceCoverageRequired: false,
      variants: [{ label: "F-失败", agentConfigId: agent, variables: {} }],
    })
    await request.post(`/api/experiments/${expId}/start`)
    await drainQueue(env!.runtime)

    const detail = await request.get(`/api/experiments/${expId}`)
    expect(detail.body.experiment.status).toBe("completed")
    const trial = detail.body.trials[0] as { status: string; evaluatedAt?: number; artifactCount: number }
    expect(trial.status).toBe("failed")
    expect(trial.evaluatedAt).toBeDefined()
    expect(trial.artifactCount).toBeGreaterThan(0)
  })

  test("产物内容可经 /artifacts/:id/content 读取且校验 sha256", async () => {
    const request = env!.request
    const experiments = await request.get("/api/experiments")
    const exp = (experiments.body.experiments as Array<{ id: string }>)[0]!
    const detail = await request.get(`/api/experiments/${exp.id}`)
    const trial = detail.body.trials[0] as { id: string }
    const trialDetail = await request.get(`/api/trials/${trial.id}`)
    const artifacts = trialDetail.body.artifacts as Array<{ id: string; sha256: string }>
    expect(artifacts.length).toBeGreaterThan(0)

    const artifact = artifacts[0]!
    const content = await request.get(`/api/artifacts/${artifact.id}/content`)
    expect(content.status).toBe(200)
    expect(content.headers["x-artifact-sha256"]).toBe(artifact.sha256)
    expect(content.text.length).toBeGreaterThan(0)
  })
})
