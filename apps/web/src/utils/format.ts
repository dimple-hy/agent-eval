import type { ArtifactKind, ConfigCheck, CoverageState, ExperimentStatus, TrialStatus } from '../types'

export type TagType = 'primary' | 'success' | 'info' | 'warning' | 'danger'

export interface StatusMeta {
  label: string
  type: TagType
  color: string
}

export const TRIAL_STATUS: Record<TrialStatus, StatusMeta> = {
  created: { label: '已创建', type: 'info', color: '#909399' },
  queued: { label: '排队中', type: 'info', color: '#909399' },
  running: { label: '执行中', type: 'warning', color: '#E6A23C' },
  collecting: { label: '采集中', type: 'warning', color: '#E6A23C' },
  evaluated: { label: '已评价', type: 'primary', color: '#409EFF' },
  done: { label: '已完成', type: 'success', color: '#67C23A' },
  failed: { label: '失败', type: 'danger', color: '#F56C6C' },
  aborted: { label: '已中止', type: 'danger', color: '#F56C6C' },
  'budget-exceeded': { label: '预算超限', type: 'warning', color: '#E6A23C' },
}

export const EXPERIMENT_STATUS: Record<ExperimentStatus, StatusMeta> = {
  created: { label: '已创建', type: 'info', color: '#909399' },
  running: { label: '运行中', type: 'warning', color: '#E6A23C' },
  completed: { label: '已完成', type: 'success', color: '#67C23A' },
  stopped: { label: '已停止', type: 'danger', color: '#F56C6C' },
  failed: { label: '失败', type: 'danger', color: '#F56C6C' },
}

export const CONFIG_CHECK: Record<ConfigCheck, StatusMeta> = {
  ok: { label: '校验通过', type: 'success', color: '#67C23A' },
  'config-mismatch': { label: '配置不一致', type: 'danger', color: '#F56C6C' },
  'config-unverified': { label: '未验证', type: 'warning', color: '#E6A23C' },
}

export const COVERAGE_STATE: Record<CoverageState, StatusMeta> = {
  scored: { label: '已评分', type: 'success', color: '#67C23A' },
  missing: { label: '缺证据', type: 'danger', color: '#F56C6C' },
  skipped: { label: '跳过', type: 'info', color: '#909399' },
}

export const ARTIFACT_KIND: Record<ArtifactKind, StatusMeta> = {
  input: { label: '输入', type: 'info', color: '#909399' },
  generated: { label: '生成', type: 'success', color: '#67C23A' },
  modified: { label: '修改', type: 'warning', color: '#E6A23C' },
  intermediate: { label: '中间', type: 'primary', color: '#409EFF' },
}

const EVAL_STATUS: Record<string, StatusMeta> = {
  pending: { label: '待执行', type: 'info', color: '#909399' },
  queued: { label: '排队中', type: 'info', color: '#909399' },
  running: { label: '执行中', type: 'warning', color: '#E6A23C' },
  passed: { label: '通过', type: 'success', color: '#67C23A' },
  failed: { label: '失败', type: 'danger', color: '#F56C6C' },
  skipped: { label: '跳过', type: 'info', color: '#909399' },
  error: { label: '出错', type: 'danger', color: '#F56C6C' },
}

export function trialStatusMeta(s: string): StatusMeta {
  return TRIAL_STATUS[s as TrialStatus] ?? { label: s, type: 'info', color: '#909399' }
}

export function experimentStatusMeta(s: string): StatusMeta {
  return EXPERIMENT_STATUS[s as ExperimentStatus] ?? { label: s, type: 'info', color: '#909399' }
}

export function configCheckMeta(s?: string | null): StatusMeta | null {
  if (!s) return null
  return CONFIG_CHECK[s as ConfigCheck] ?? { label: s, type: 'info', color: '#909399' }
}

export function coverageStateMeta(s: string): StatusMeta {
  return COVERAGE_STATE[s as CoverageState] ?? { label: s, type: 'info', color: '#909399' }
}

export function artifactKindMeta(k: string): StatusMeta {
  return ARTIFACT_KIND[k as ArtifactKind] ?? { label: k, type: 'info', color: '#909399' }
}

export function evalStatusMeta(s: string): StatusMeta {
  return EVAL_STATUS[s] ?? { label: s, type: 'info', color: '#909399' }
}

export function fmtTs(ts?: number | null): string {
  if (ts == null || !Number.isFinite(ts)) return '—'
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)}s`
  const m = Math.floor(s / 60)
  return `${m}m${Math.round(s % 60)}s`
}

export function fmtDuration(start?: number | null, end?: number | null): string {
  if (start == null || end == null) return '—'
  return fmtMs(Math.max(0, end - start))
}

export function fmtBytes(n?: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  if (n < 1024) return `${n}B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`
  return `${(n / 1024 / 1024).toFixed(2)}MB`
}

/** 数值统一为 0-100 百分比刻度（容忍 0-1 小数的输入）。 */
export function pctNumber(v?: number | null): number {
  if (v == null || !Number.isFinite(v)) return 0
  return v <= 1 ? v * 100 : v
}

/** 百分比文本；null 显示 —。 */
export function pct(v?: number | null, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return `${pctNumber(v).toFixed(digits)}%`
}

export function fmtNum(v?: number | null, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return v.toFixed(digits)
}

export function fmtRaw(v: unknown): string {
  if (v == null) return '—'
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v)
  return JSON.stringify(v)
}
