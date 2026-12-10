import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import type { AgentConfig, AgentCapabilities } from "@octoagent-eval/protocol"
import { loadTasksInDir } from "@octoagent-eval/task-schema"
import { BUILTIN_PROFILES } from "@octoagent-eval/scoring"
import type { EvalDB } from "./db"
import type { ArtifactStore } from "./storage"
import type { ServerConfig } from "./config"

export interface SeedInput {
  db: EvalDB
  store: ArtifactStore
  config: ServerConfig
}

function demoAgent(input: {
  name: string
  harness?: Record<string, unknown>
  modelId?: string
}): AgentConfig {
  const capabilities: AgentCapabilities = {
    agent: input.name,
    module: "external",
    multiTurn: true,
    fileInput: true,
    imageInput: true,
    streamingEvents: true,
    contextMetrics: true,
    configInjection: true,
    faultInjection: true,
    crossSession: false,
  }
  const agent: AgentConfig = {
    id: randomUUID(),
    name: input.name,
    kind: "demo",
    adapter: "demo",
    modelProviderId: "demo",
    modelId: input.modelId ?? "demo-gpt-4o-mini",
    harness: input.harness ?? {},
    skill: {},
    capabilities,
    configSnapshot: {},
    version: 1,
    createdAt: Date.now(),
  }
  agent.configSnapshot = structuredClone(agent) as unknown as Record<string, unknown>
  return agent
}

function readRubric(dir: string, ref: string): string | null {
  const p = join(dir, ref.replace(/^rubrics\//, "").replace(/^\.\//, ""))
  if (!existsSync(p)) return null
  return readFileSync(p, "utf8")
}

export function seedDatabase(input: SeedInput): {
  agents: number
  tasks: number
  taskSets: string[]
  profiles: number
  rubrics: string[]
} {
  const { db, store, config } = input
  const out = { agents: 0, tasks: 0, taskSets: [] as string[], profiles: 0, rubrics: [] as string[] }

  for (const p of BUILTIN_PROFILES) {
    db.upsertScoringProfile(p)
    out.profiles += 1
  }

  if (config.autoSeedDemoAgent && db.listAgentConfigs().length === 0) {
    const agents = [
      demoAgent({ name: "Demo Agent·正常" }),
      demoAgent({ name: "Demo Agent·数据缺陷", harness: { demoMode: "wrong-data" } }),
      demoAgent({ name: "Demo Agent·漏交付", harness: { demoMode: "missing-output" } }),
      demoAgent({ name: "Demo Agent·慢速", harness: { demoMode: "slow" } }),
      demoAgent({ name: "Demo Agent·超时", harness: { demoMode: "timeout" } }),
      demoAgent({ name: "Demo Agent·执行失败", harness: { demoMode: "error" } }),
      demoAgent({ name: "Demo Agent·配置不一致", harness: { demoMode: "config-mismatch" } }),
    ]
    for (const a of agents) db.insertAgentConfig(a)
    out.agents = agents.length
  } else {
    out.agents = db.listAgentConfigs().length
  }

  if (config.autoSeedTasks && db.listTaskVersions().length === 0) {
    const { loaded, errors } = loadTasksInDir(config.benchmarksDir, { assetRoot: config.benchmarksDir })
    const setIds = new Set<string>()
    for (const item of loaded) {
      const set = item.task.taskSetId ?? "imported"
      setIds.add(set)
    }
    const setName: Record<string, string> = { dev: "Dev 调试集", regression: "Regression 回归集", hidden: "Hidden 隐藏评估集" }
    for (const sid of setIds) {
      db.upsertTaskSet({
        id: sid,
        name: setName[sid] ?? sid,
        category: sid === "hidden" ? "hidden" : "regression",
        description: `${sid} 任务集,共 ${loaded.filter((l) => l.task.taskSetId === sid).length} 道任务`,
      })
      out.taskSets.push(sid)
    }
    let imported = 0
    for (const item of loaded) {
      const task = item.task
      if (db.taskVersionExists(task.id, task.version)) continue
      for (const a of item.attachments) store.writeAsset(a.asset.sha256, a.content)
      db.insertTaskVersion(task, task.attachments, task.evaluators, task.taskSetId ?? "imported")
      imported += 1
    }
    out.tasks = imported
    // eslint-disable-next-line no-console
    if (errors.length) console.warn(`[seed] 任务解析失败 ${errors.length} 个:`, errors.map((e) => e.errors.join("; ")))
  } else {
    out.tasks = db.listTaskVersions().length
  }

  // rubric 清单(用于 /meta 展示与 judge 加载)
  out.rubrics = readRubricNames(config.rubricsDir)

  return out
}

function readRubricNames(dir: string): string[] {
  try {
    return readdirSync(dir).filter((f) => f.endsWith(".md"))
  } catch {
    return []
  }
}

export { readRubric }
