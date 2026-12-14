import type { TraceEvent } from "@octoagent-eval/protocol"

const SENSITIVE_KEY = /(token|secret|password|passwd|authorization|api[_-]?key|credential|private[_-]?key|cookie|session)/i

/** 脱敏:递归打码敏感字段、截断超长字符串(§10) */
export function sanitizeData(data: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!data) return undefined
  return sanitizeValue(data) as Record<string, unknown>
}

function sanitizeValue(v: unknown, depth = 0): unknown {
  if (depth > 6) return "[深度截断]"
  if (typeof v === "string") return v.length > 4000 ? `${v.slice(0, 4000)}…[截断]` : v
  if (typeof v === "number" || typeof v === "boolean" || v === null || v === undefined) return v
  if (Array.isArray(v)) return v.slice(0, 500).map((x) => sanitizeValue(x, depth + 1))
  if (typeof v === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if ((k === "estimatedTokens" || k === "tokens") && typeof val === "number" && Number.isFinite(val) && val >= 0) out[k] = val
      else if (SENSITIVE_KEY.test(k)) out[k] = "[已脱敏]"
      else out[k] = sanitizeValue(val, depth + 1)
    }
    return out
  }
  return String(v)
}

export function sanitizeTraceEvent(event: TraceEvent): TraceEvent {
  return {
    ...event,
    trialId: event.trialId ?? "",
    traceId: event.traceId ?? "",
    seq: event.seq ?? 0,
    data: sanitizeData(event.data),
  }
}
