import axios from 'axios'
import { ElMessage } from 'element-plus'
import { asList, asTotal } from './utils/normalize'
import type {
  PreflightResult,
  AgentConfig,
  CompareResult,
  CreateAgentInput,
  CreateExperimentInput,
  Evaluation,
  Experiment,
  Health,
  Meta,
  Score,
  SelfCheck,
  TaskImportBody,
  TaskImportResult,
  TaskListItem,
  TaskSet,
  TaskVersion,
  Trial,
} from './types'

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return '请求失败'
}

interface ApiErrorBody {
  error?: { code?: string; message?: string }
}

const http = axios.create({ baseURL: '/api', timeout: 30000 })

let lastMessage = ''
let lastAt = 0
function notifyError(msg: string) {
  const now = Date.now()
  if (msg === lastMessage && now - lastAt < 2000) return
  lastMessage = msg
  lastAt = now
  ElMessage.error(msg)
}

http.interceptors.response.use(
  (res) => res,
  (err: unknown) => {
    let msg = '请求失败'
    if (axios.isAxiosError(err)) {
      const body = err.response?.data as ApiErrorBody | undefined
      if (body?.error?.message) msg = body.error.message
      else if (!err.response) msg = '无法连接后端服务，请确认 eval-server 已启动'
      else msg = err.message || '请求失败'
    } else if (err instanceof Error) {
      msg = err.message
    }
    notifyError(msg)
    return Promise.reject(new Error(msg))
  },
)

interface RequestOptions {
  method?: 'get' | 'post' | 'patch' | 'put' | 'delete'
  params?: Record<string, unknown>
  data?: unknown
}

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const res = await http.request<T>({
    url,
    method: options.method ?? 'get',
    params: options.params,
    data: options.data,
  })
  return res.data
}

export interface ListResult<T> {
  items: T[]
  total: number
}

async function list<T>(url: string, params?: Record<string, unknown>): Promise<ListResult<T>> {
  const data = await request<unknown>(url, { params })
  const items = asList<T>(data)
  return { items, total: asTotal(data) ?? items.length }
}

export const api = {
  createLibraryTask:(yaml:string,id:string,assets:Array<{path:string;base64:string}>)=>request('/benchmarks/import',{method:'post',data:{source:{id:'local-authoring-v1',repository:'https://github.com/dimple-hy/agent-eval',revision:'v1',license:'internal',mode:'internal'},taskSetId:'custom',tasks:[{yaml,originalId:id,family:id,assets}]}}),
  taskDefinition: (data:{yaml?:string;definition?:unknown}) => request<{definition:Record<string,unknown>;yaml:string}>('/tasks/definition',{method:'post',data}),
  cloneExperiment: (id:string,strategy:'snapshot'|'latest') => request<{experiment:Experiment}>('/experiments/'+id+'/clone',{method:'post',data:{strategy}}).then(r=>r.experiment),
  retest: (id:string,expectedUpdatedAt:number,agentConfigId?:string) => request<{experiment:Experiment}>('/regressions/'+id+'/retest',{method:'post',data:{expectedUpdatedAt,agentConfigId}}),
  validateTask: (yaml: string) => request<{ok: boolean; errors?: string[]}>('/tasks/validate', {method: 'post', data: {yaml}}),
  preflight: (data: CreateExperimentInput) => request<PreflightResult>('/experiments/preflight', {method: 'post', data}),
  review: (id: string, data: {reviewer: string; reason: string; verdict: string; evidenceId: string}) => request<{id: string}>('/evaluation-runs/' + id + '/reviews', {method: 'post', data}),
  runEvidence: (id: string) => request<{verdict: string; score: number | null; coverage: number; formal?:boolean; experimentMode?:string; policyHash?:string; explanation?:{formula:string;scope:string;reasons:Array<{code:string;message:string;action:string}>;metrics:Array<{metricId:string;weight:number;rating:number;coverage:string}>}; review?: {reviewer:string;reason:string;verdict:string}; records: Array<{key: string; evaluation: {status: string; error?: string}; evidence: Array<{id: string; type: string; ref: string; content?: unknown}>}>}>('/evaluation-runs/' + id),
  freezeBaseline: (experimentId: string, variantId: string) => request<{id: string}>('/baselines', {method: 'post', data: {experimentId, variantId}}),
  confirmRegression: (baselineId: string, candidateId: string, reason: string) => request<{id: string}>('/regressions', {method: 'post', data: {baselineId, candidateId, reason}}),
  baselines: () => list<{id: string; name: string}>('/baselines'),
  updateRegression: (id: string, body: unknown) => request('/regressions/' + id, {method: 'patch', data: body}),
  regressions: () => request<{items:Array<{status: string; updated_at: number; id: string; task_id: string; task_version: number; reason: string; baseline_run: string; candidate_run: string}>;links:Array<{regression_id:string;experiment_id:string}>}>('/regressions'),

  health: () => request<Health>('/health'),
  selfcheck: () => request<SelfCheck>('/selfcheck'),
  meta: () => request<Meta>('/meta'),

  tasksets: () => list<TaskSet>('/tasksets'),
  tasks: (params?: Record<string, unknown>) => list<TaskListItem>('/tasks', params),
  taskDetail: (id: string) => request<unknown>(`/tasks/${id}`),
  taskYaml: (id: string, version?: number) =>
    request<{ id: string; version: number; yaml: string }>(`/tasks/${id}/yaml${version ? `?version=${version}` : ''}`),
  updateTask: (id: string, yaml: string, assets?:Array<{path:string;base64:string}>) => request<{ task: TaskVersion; version: number }>(`/tasks/${id}`, { method: 'put', data: { yaml, assets } }),
  importTasks: (body: TaskImportBody) => request<TaskImportResult>('/tasks/import', { method: 'post', data: body }),

  agents: () => list<AgentConfig>('/agents'),
  agentDetail: (id: string) => request<unknown>(`/agents/${id}`),
  createAgent: (body: CreateAgentInput) => request<AgentConfig>('/agents', { method: 'post', data: body }),
  updateAgent: (id: string, body: CreateAgentInput) => request<AgentConfig>(`/agents/${id}`, { method: 'patch', data: body }),
  deleteAgent: (id: string, force?: boolean) =>
    request<{ deleted: boolean; id: string; referencedVariants: number }>(`/agents/${id}${force ? '?force=true' : ''}`, {
      method: 'delete',
    }),

  experiments: () => list<Experiment>('/experiments'),
  experiment: (id: string) => request<unknown>(`/experiments/${id}`),
  createExperiment: (body: CreateExperimentInput) => request<{experiment: Experiment}>('/experiments', { method: 'post', data: body }).then(result => result.experiment),
  startExperiment: (id: string) => request<unknown>(`/experiments/${id}/start`, { method: 'post' }),
  stopExperiment: (id: string) => request<unknown>(`/experiments/${id}/stop`, { method: 'post' }),

  trials: (params?: Record<string, unknown>) => list<Trial>('/trials', params),
  trial: (id: string) => request<unknown>(`/trials/${id}`),
  abortTrial: (id: string) => request<unknown>(`/trials/${id}/abort`, { method: 'post' }),
  reevaluate: (id: string, mode: 'recompute' | 'judge' = 'judge') => request<unknown>(`/trials/${id}/reevaluate`, { method: 'post', data: {mode} }),

  evaluations: (params?: Record<string, unknown>) => list<Evaluation>('/evaluations', params),

  artifactContent: (id: string) => request<unknown>(`/artifacts/${id}/content`),

  compare: (id: string) => request<CompareResult>(`/analysis/experiments/${id}/compare`),
}

export type { Score }
export { asList, asTotal }
