import type {
  AdapterType,
  AgentCapabilities,
  AgentConfig,
  CapabilityCheck,
  TaskVersion,
  TraceSpan,
  TraceType,
} from "@octoagent-eval/protocol"

export interface AdapterEvent {
  type: TraceType
  ts?: number
  span?: TraceSpan
  data?: Record<string, unknown>
}

export interface AdapterSessionSpec {
  trialId: string
  tokenBudget?: number
  /** 本 trial 独立工作空间(输入附件已复制到此) */
  workspaceDir: string
  task: TaskVersion
  agent: AgentConfig
  variables: Record<string, unknown>
  expectedConfig: Record<string, unknown>
  /** 输入清单:相对路径 → sha256 */
  inputManifest: Record<string, string>
  emit: (event: AdapterEvent) => void
  signal: AbortSignal
  /** Worker-owned archival boundary, awaited after native idle and before the next prompt. */
  captureScriptedTurn?: (turn: number) => Promise<void>
}

export type AdapterRunStatus = "completed" | "failed" | "aborted" | "budget-exceeded"

export interface AdapterRunResult {
  status: AdapterRunStatus
  agentError?: { kind: string; message: string; detail?: unknown }
  /** 被测侧回读的实际配置(读不到则不填 → config-unverified) */
  actualConfig?: Record<string, unknown>
  sessionExport?: unknown
  /** observedTokens retains partial observations on interrupted runs; it is not a total or bill. */
  usage?: { tokens?: number; observedTokens?: number; toolCalls?: number; durationMs?: number }
  /** 适配器明确声明产出的文件相对路径(用于阶段/最终产物标注) */
  createdPaths?: string[]
}

export interface RuntimeAdapter {
  readonly type: AdapterType
  run(spec: AdapterSessionSpec): Promise<AdapterRunResult>
}

/** 根据任务需求做 Agent 能力匹配预检(§7.1) */
export function checkCapabilities(caps: AgentCapabilities, task: TaskVersion): CapabilityCheck {
  if (task.module !== "external" && caps.module !== task.module && caps.module !== "external") {
    return { ok: false, kind: "incompatible", reason: `Agent 模块 ${caps.module} 无法承担任务模块 ${task.module}` }
  }
  const requiredMissing: string[] = []
  if (task.execution.interaction !== "single-turn" && !caps.multiTurn) requiredMissing.push("multiTurn")
  if (task.attachments.length > 0 && !caps.fileInput) requiredMissing.push("fileInput")
  const needsImage = task.attachments.some((a) => /\.(png|jpe?g|gif|webp|svg)$/i.test(a.path))
  if (needsImage && !caps.imageInput) requiredMissing.push("imageInput")
  if (requiredMissing.length > 0) {
    return { ok: false, kind: "incompatible", reason: `缺少必需能力: ${requiredMissing.join(", ")}` }
  }
  const observabilityMissing: string[] = []
  if (!caps.streamingEvents) observabilityMissing.push("streamingEvents")
  if (!caps.contextMetrics) observabilityMissing.push("contextMetrics")
  if (!caps.configInjection && (Object.keys(task.execution).length > 0)) observabilityMissing.push("configInjection")
  if (observabilityMissing.length > 0) {
    return { ok: false, kind: "partial", missing: observabilityMissing }
  }
  return { ok: true }
}
