import type {
  Artifact,
  Evaluation,
  Experiment,
  Score,
  TaskDetail,
  TaskVersion,
  TraceEvent,
  Trial,
  TrialDetail,
  TrialScore,
} from '../types'

/** 列表响应可能是裸数组，也可能是 { items | data | list | records, total } 或后端复数键包装。 */
const LIST_KEYS = ['items', 'data', 'list', 'records', 'results', 'experiments', 'tasks', 'agents', 'trials', 'evaluations', 'taskSets']

export function asList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    for (const key of LIST_KEYS) {
      if (Array.isArray(d[key])) return d[key] as T[]
    }
  }
  return []
}

export function asTotal(data: unknown): number | undefined {
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (typeof d.total === 'number') return d.total
    if (typeof d.count === 'number') return d.count
  }
  return undefined
}

export function normalizeTaskDetail(data: unknown): TaskDetail {
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    let versions: TaskVersion[] = []
    if (Array.isArray(d.versions)) versions = d.versions as TaskVersion[]
    else if (Array.isArray(d.taskVersions)) versions = d.taskVersions as TaskVersion[]
    else if (Array.isArray(data)) versions = data as TaskVersion[]
    else if (Array.isArray(d.tasks)) versions = d.tasks as TaskVersion[]
    return {
      id: typeof d.id === 'string' ? d.id : '',
      taskSetId:
        typeof d.taskSetId === 'string'
          ? d.taskSetId
          : typeof d.task_set_id === 'string'
            ? d.task_set_id
            : undefined,
      name: typeof d.name === 'string' ? d.name : undefined,
      versions,
    }
  }
  return { id: '', versions: [] }
}

export function normalizeExperimentDetail(data: unknown): { experiment: Experiment; trials: Trial[] } {
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (d.experiment && typeof d.experiment === 'object') {
      const merged = { ...(d.experiment as Record<string, unknown>) }
      if (merged.variants == null && Array.isArray(d.variants)) merged.variants = d.variants
      if (merged.summary == null && d.summary != null) merged.summary = d.summary
      if (merged.trials == null && Array.isArray(d.trials)) merged.trials = d.trials
      const trials = Array.isArray(d.trials)
        ? (d.trials as Trial[])
        : Array.isArray(merged.trials)
          ? (merged.trials as Trial[])
          : []
      return { experiment: merged as unknown as Experiment, trials }
    }
    return {
      experiment: d as unknown as Experiment,
      trials: Array.isArray(d.trials) ? (d.trials as Trial[]) : [],
    }
  }
  return { experiment: {} as Experiment, trials: [] }
}

export function normalizeTrialDetail(data: unknown): TrialDetail {
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    const nested = d.trial && typeof d.trial === 'object' ? (d.trial as unknown as Trial) : (d as unknown as Trial)
    const trial = nested
    return {
      trial,
      attempts: asList(d.attempts),
      evaluationRuns: asList(d.evaluationRuns),
      traceEvents: asList<TraceEvent>(d.traceEvents ?? d.trace ?? []),
      artifacts: asList<Artifact>(d.artifacts),
      evaluations: asList<Evaluation>(d.evaluations),
      scores: asList<Score>(d.scores),
      score: (d.score as TrialScore | null | undefined) ?? trial.score ?? null,
    }
  }
  return { trial: {} as Trial, traceEvents: [], artifacts: [], evaluations: [], scores: [], score: null }
}
