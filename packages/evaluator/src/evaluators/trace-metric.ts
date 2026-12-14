import type { EvaluationResult, Evaluator, EvaluatorInput, ObservationScale, TraceEvent } from "@octoagent-eval/protocol"
import { skipped } from "../helpers"

type TraceSource =
  | "duration_seconds"
  | "tool_calls"
  | "assistant_messages"
  | "errors"
  | "retries"
  | "estimated_tokens"

const LOWER_IS_BETTER: TraceSource[] = ["duration_seconds", "estimated_tokens", "errors", "retries"]

function computeStat(input: EvaluatorInput, source: TraceSource): { value: number; unit?: string } {
  const trace = input.trace
  switch (source) {
    case "duration_seconds": {
      if (trace.length === 0) return { value: 0, unit: "s" }
      const sorted = [...trace].sort((a, b) => a.ts - b.ts)
      return { value: Math.max(0, (sorted[sorted.length - 1]!.ts - sorted[0]!.ts) / 1000), unit: "s" }
    }
    case "tool_calls": {
      const keyed = new Set(trace.filter(event => ["tool.start","tool.end"].includes(event.type) && typeof event.data?.callId === "string")
        .map(event => event.data!.callId as string))
      return {value: keyed.size + trace.filter(event => event.type === "tool.start" && typeof event.data?.callId !== "string").length}
    }
    case "assistant_messages":
      return { value: trace.filter((e) => e.type === "assistant.message").length }
    case "errors":
      return { value: trace.filter((e) => e.type === "error").length }
    case "retries":
      return { value: trace.filter((e) => e.type === "retry").length }
    case "estimated_tokens": {
      if (typeof input.observedTokens === "number" && Number.isFinite(input.observedTokens) && input.observedTokens >= 0) return {value:input.observedTokens,unit:"tokens"}
      const sum = trace.reduce((acc, e) => acc + (typeof e.data?.estimatedTokens === "number" ? e.data.estimatedTokens : 0), 0)
      return { value: sum }
    }
  }
}

function defaultTarget(input: EvaluatorInput, source: TraceSource): number | undefined {
  if (source === "duration_seconds") return input.task.budget.targetDurationSeconds
  if (source === "estimated_tokens") return input.task.budget.tokens
  return undefined
}

/**
 * trace-metric:Trace 统计(效率维度,只做统计,不因"发生过某事件"给分)。
 * params: { source: TraceSource, target?: number, unit?: string }
 */
export const traceMetricEvaluator: Evaluator = {
  id: "trace-metric",
  version: "1.3.0",
  async evaluate(input) {
    const params = input.criterion?.params ?? {}
    const source = typeof params.source === "string" ? (params.source as TraceSource) : "duration_seconds"
    const metricId = input.criterion?.metricId ?? "E01"

    const observed = source === "estimated_tokens" && typeof input.observedTokens === "number" && Number.isFinite(input.observedTokens) && input.observedTokens >= 0
    if (input.trace.length === 0 && !observed) return skipped("trace-metric: 无 Trace 数据")

    if (source === "estimated_tokens" && !observed && !input.trace.some(event => typeof event.data?.estimatedTokens === "number")) {
      return skipped("trace-metric: 未采集 Token 估算值")
    }
    const { value, unit } = computeStat(input, source)
    const target = typeof params.target === "number" ? params.target : defaultTarget(input, source)

    let scale: ObservationScale
    if (target !== undefined && target > 0) {
      scale = { kind: "numeric", min: 0, max: target, invert: LOWER_IS_BETTER.includes(source) }
    } else {
      scale = { kind: "direct" }
    }

    const result: EvaluationResult = {
      observations: [{ metricId, rawValue: value, unit: unit ?? (typeof params.unit === "string" ? params.unit : undefined), scale }],
      evidence: [
        {
          type: "log",
          ref: observed ? "usage:observed_tokens" : `trace:${source}`,
          content: { source: observed ? "observed_tokens" : source, requestedSource:source, value, target, traceEvents: input.trace.length },
        },
      ],
      status: "passed",
    }
    return result
  },
}

export function traceEventSummary(trace: TraceEvent[]): string {
  const counts: Record<string, number> = {}
  for (const e of trace) counts[e.type] = (counts[e.type] ?? 0) + 1
  return Object.entries(counts)
    .map(([k, v]) => `${k}×${v}`)
    .join(", ")
}
