/** 测评平台共享常量 */

export const PLATFORM_VERSION = "0.2.0"

export const MODULES = ["design", "studio", "insight", "make", "harness", "external"] as const
export type Module = (typeof MODULES)[number]

export const DIFFICULTIES = ["L1", "L2", "L3", "L4"] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const EXECUTION_MODES = ["api", "ui"] as const
export type ExecutionMode = (typeof EXECUTION_MODES)[number]

export const INTERACTION_STRATEGIES = ["scripted", "reactive", "single-turn"] as const
export type InteractionStrategy = (typeof INTERACTION_STRATEGIES)[number]

export const ADAPTER_TYPES = ["demo", "octoagent", "http-bridge"] as const
export type AdapterType = (typeof ADAPTER_TYPES)[number]

export const TRIAL_STATUSES = [
  "created",
  "queued",
  "running",
  "collecting",
  "evaluated",
  "done",
  "failed",
  "aborted",
  "budget-exceeded",
] as const
export type TrialStatus = (typeof TRIAL_STATUSES)[number]

export const EXPERIMENT_STATUSES = ["created", "running", "completed", "stopped", "failed"] as const
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number]

export const ARTIFACT_KINDS = ["input", "generated", "modified", "intermediate"] as const
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number]

export const TRACE_TYPES = [
  "session.start",
  "session.end",
  "user.message",
  "assistant.message",
  "tool.start",
  "tool.end",
  "artifact.created",
  "context.compact",
  "error",
  "retry",
  "user.intervention",
] as const
export type TraceType = (typeof TRACE_TYPES)[number]

export const EVALUATOR_IDS = [
  "file-check",
  "json-assert",
  "text-assert",
  "artifact-manifest",
  "trace-metric",
  "vlm-judge",
] as const

export const CONFIG_CHECK_STATES = ["ok", "config-mismatch", "config-unverified"] as const
export type ConfigCheckState = (typeof CONFIG_CHECK_STATES)[number]
