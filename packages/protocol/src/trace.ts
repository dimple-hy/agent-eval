import type { TraceType } from "./constants"

export interface TraceSpan {
  parent?: string
  name: string
  durationMs: number
}

/**
 * Trace 事件。只采集可观测行为,不采集模型隐藏推理。
 * 脱敏由采集端保证(data 内不得包含用户文件原内容 / 密钥)。
 */
export interface TraceEvent {
  id?: number | string
  trialId: string
  traceId: string
  seq: number
  ts: number
  type: TraceType
  span?: TraceSpan
  data?: Record<string, unknown>
}
