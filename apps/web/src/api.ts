import axios from 'axios'
import { ElMessage } from 'element-plus'
import { asList, asTotal } from './utils/normalize'
import type {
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
  health: () => request<Health>('/health'),
  selfcheck: () => request<SelfCheck>('/selfcheck'),
  meta: () => request<Meta>('/meta'),

  tasksets: () => list<TaskSet>('/tasksets'),
  tasks: (params?: Record<string, unknown>) => list<TaskListItem>('/tasks', params),
  taskDetail: (id: string) => request<unknown>(`/tasks/${id}`),
  taskYaml: (id: string, version?: number) =>
    request<{ id: string; version: number; yaml: string }>(`/tasks/${id}/yaml${version ? `?version=${version}` : ''}`),
  updateTask: (id: string, yaml: string) => request<{ task: TaskVersion; version: number }>(`/tasks/${id}`, { method: 'put', data: { yaml } }),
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
  createExperiment: (body: CreateExperimentInput) => request<Experiment>('/experiments', { method: 'post', data: body }),
  startExperiment: (id: string) => request<unknown>(`/experiments/${id}/start`, { method: 'post' }),
  stopExperiment: (id: string) => request<unknown>(`/experiments/${id}/stop`, { method: 'post' }),

  trials: (params?: Record<string, unknown>) => list<Trial>('/trials', params),
  trial: (id: string) => request<unknown>(`/trials/${id}`),
  abortTrial: (id: string) => request<unknown>(`/trials/${id}/abort`, { method: 'post' }),
  reevaluate: (id: string) => request<unknown>(`/trials/${id}/reevaluate`, { method: 'post' }),

  evaluations: (params?: Record<string, unknown>) => list<Evaluation>('/evaluations', params),

  artifactContent: (id: string) => request<unknown>(`/artifacts/${id}/content`),

  compare: (id: string) => request<CompareResult>(`/analysis/experiments/${id}/compare`),
}

export type { Score }
export { asList, asTotal }
