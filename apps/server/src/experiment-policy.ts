import type { AgentConfig, Experiment, TaskVersion } from "@octoagent-eval/protocol"
import { checkCapabilities } from "@octoagent-eval/adapters"
import type { ApiContext } from "./routes"

export type ExperimentMode = "debug" | "formal"

export function taskStatus(ctx: ApiContext, id: string, version: number): string {
  const row = ctx.db.db.query("SELECT status FROM task_metadata WHERE task_id=? AND version=?").get(id, version) as {status: string} | null
  return row?.status ?? "draft"
}

export function policyErrors(ctx: ApiContext, tasks: TaskVersion[], agents: AgentConfig[], mode: ExperimentMode): string[] {
  const errors: string[] = []
  for (const task of tasks) {
    const status = taskStatus(ctx, task.id, task.version)
    if (status === "archived" || (mode === "formal" && status !== "published")) {
      errors.push(`${task.id} v${task.version}：${status === "archived" ? "任务已归档" : "正式实验只允许已发布任务"}`)
    }
  }
  for (const agent of agents) {
    for (const task of tasks) {
      const check = checkCapabilities(agent.capabilities,task)
      if (!check.ok && check.kind === "incompatible") errors.push(`${agent.name} · ${task.id}：${check.reason}`)
    }
    if (agent.adapter === "octoagent" && !ctx.config.octoagent.baseURL) errors.push("请在根目录 .env 配置 OCTOAGENT_BASE_URL 并重启后端（.env.example 不会被加载）")
    if (agent.adapter === "http-bridge" && !ctx.config.httpBridge.baseURL) errors.push("请配置 HTTP_BRIDGE_BASE_URL 并重启后端")
    if (mode === "formal" && agent.adapter === "demo") errors.push("正式实验需要真实 Agent；Demo 请使用调试实验")
  }
  return errors
}

/** 复制始终明确选择旧快照或最新配置，不能隐式改变历史实验。 */
export function copyExperiment(ctx: ApiContext, source: Experiment, id: string, options: {
  strategy: "snapshot" | "latest"; name: string; taskId?: string; agentConfigId?: string
}) {
  const taskVersionIds = options.taskId ? [options.taskId] : source.taskVersionIds
  const taskVersions = Object.fromEntries(taskVersionIds.map(taskId => [taskId,
    options.strategy === "snapshot" ? source.taskVersions?.[taskId] : ctx.db.getTaskVersions(taskId)[0]?.version]))
  if (Object.values(taskVersions).some(v => !v)) throw new Error("原实验缺少冻结任务版本，无法精确复现")
  const sourceVariants = options.taskId ? [source.variants[0]!] : source.variants
  const variants = sourceVariants.map(variant => {
    const agentId = options.agentConfigId ?? variant.agentConfigId
    const current = ctx.db.getAgentConfig(agentId)
    const snapshot = options.strategy === "snapshot" && !options.agentConfigId ? variant.agentConfigSnapshot : current?.configSnapshot
    if (!snapshot) throw new Error("Agent 配置不存在")
    return {...variant, id: crypto.randomUUID(), agentConfigId: agentId, agentConfigSnapshot: snapshot}
  })
  const tasks = taskVersionIds.map(taskId => ctx.db.getTaskVersion(taskId, taskVersions[taskId]!)!)
  if (tasks.some(t => !t)) throw new Error("任务版本不存在")
  const errors = policyErrors(ctx, tasks, variants.map(v => v.agentConfigSnapshot as unknown as AgentConfig), source.mode ?? "debug")
  if (errors.length) throw new Error(errors.join("；"))
  ctx.db.insertExperiment({...source, id, name: options.name, type: options.taskId ? "single" : source.type,
    taskVersionIds, taskVersions: taskVersions as Record<string, number>, variants,
    profileSnapshot: options.strategy === "snapshot" ? ctx.db.experimentProfile(source) : undefined})
  return ctx.db.getExperiment(id)!
}
