import type { AdapterRunResult, AdapterSessionSpec, RuntimeAdapter } from "./types"

/* ------------------------------------------------------------------ *
 * OctoAgent 真实 Runtime Adapter(§7.2 已核验接口映射)
 *
 *   POST /session/:id           创建隔离会话(独立工作空间)
 *   POST /session/:id/prompt_async  下发任务(首选,204 立即返回)
 *   GET  /session/:id/message   游标分页读取增量(before + limit, X-Next-Cursor)
 *   POST /session/:id/abort     超时/预算超限/用户取消
 *   GET  /session/:id/todo      任务规划观测
 *   POST /session/:id/command   配置注入(init 类命令)
 *   POST /session/:id/export    会话快照(后评估)
 *
 * 被测侧新增接口为增强路径(GET /eval/task/:id/metrics、/artifacts),
 * MVP 不依赖:指标从消息与时间戳估算,产物从工作目录扫描。
 * ------------------------------------------------------------------ */

export interface OctoAgentAdapterOptions {
  baseURL: string
  apiKey?: string
  pollIntervalMs?: number
  idlePollsBeforeDone?: number
  /** 兜底:长时间没有任何新消息/内容变化时强制结束的轮询数(默认 120 次 ≈ 96s) */
  hardIdlePollsBeforeDone?: number
  fetchImpl?: typeof fetch
  workspaceRoot?: string
}

export interface RawMessage {
  id?: string
  role?: string
  parts?: RawPart[]
  finish_reason?: string
  finishReason?: string
  created_at?: number
  ts?: number
  tokens?: { total?: number; input?: number; output?: number }
}

export interface RawPart {
  type?: string
  text?: string
  name?: string
  tool?: string
  tool_name?: string
  state?: string | { status?: string; input?: unknown; output?: unknown; error?: unknown }
  input?: unknown
  output?: unknown
  file?: { path?: string } | string
  path?: string
}

/** 真实 Runtime 返回 { info, parts };归一化为扁平形态,同时兼容旧形状。 */
function normalizeMessage(raw: unknown): RawMessage {
  const r = (raw ?? {}) as Record<string, any>
  const info = (r.info ?? r) as Record<string, any>
  const parts = Array.isArray(r.parts) ? r.parts : Array.isArray(info.parts) ? info.parts : []
  return {
    id: info.id ?? r.id,
    role: info.role ?? r.role,
    finish_reason: info.finish ?? info.finish_reason ?? info.finishReason ?? r.finish_reason ?? r.finishReason,
    created_at: info.time?.created ?? info.created_at ?? r.created_at,
    tokens: info.tokens ?? r.tokens,
    parts: parts as RawPart[],
  }
}

function pickId(body: unknown, keys: string[]): string | undefined {
  if (!body || typeof body !== "object") return undefined
  const o = body as Record<string, unknown>
  for (const k of keys) {
    const v = o[k]
    if (typeof v === "string") return v
    if (v && typeof v === "object") {
      const inner = pickId(v, keys)
      if (inner) return inner
    }
  }
  return undefined
}

export class OctoAgentClient {
  constructor(private readonly opts: OctoAgentAdapterOptions) {}

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "content-type": "application/json" }
    if (this.opts.apiKey) h.authorization = `Bearer ${this.opts.apiKey}`
    return h
  }

  private base(): string {
    return this.opts.baseURL.replace(/\/$/, "")
  }

  async request(path: string, init?: RequestInit, directory?: string): Promise<Response> {
    const fetchImpl = this.opts.fetchImpl ?? fetch
    const headers: Record<string, string> = { ...this.headers(), ...((init?.headers as Record<string, string>) ?? {}) }
    // 真实 Runtime 用 x-opencode-directory 头确定实例目录(每 trial 独立工作空间)
    if (directory) headers["x-opencode-directory"] = directory
    return fetchImpl(`${this.base()}${path}`, { ...init, headers })
  }

  async createSession(input: {
    directory: string
    agent?: string
    title?: string
    model?: { id: string; providerID: string }
  }): Promise<string> {
    // 真实 Runtime:body 只认 agent/title/model,目录走 x-opencode-directory 头
    const res = await this.request(
      "/session",
      {
        method: "POST",
        body: JSON.stringify({ agent: input.agent, title: input.title, model: input.model }),
      },
      input.directory,
    )
    if (!res.ok) throw new Error(`创建会话失败 HTTP ${res.status}: ${await res.text().catch(() => "")}`)
    const json = (await res.json()) as unknown
    const id = pickId(json, ["id", "sessionID", "sessionId", "session"])
    if (!id) throw new Error(`创建会话响应缺少 id: ${JSON.stringify(json).slice(0, 200)}`)
    return id
  }

  async promptAsync(
    sessionId: string,
    body: { prompt: string; model?: { providerID: string; modelID: string } },
    directory?: string,
  ): Promise<void> {
    // 真实 Runtime 要求 parts 数组(不再是 prompt 字符串)
    const payload: Record<string, unknown> = { parts: [{ type: "text", text: body.prompt }] }
    if (body.model) payload.model = body.model
    const res = await this.request(
      `/session/${sessionId}/prompt_async`,
      { method: "POST", body: JSON.stringify(payload) },
      directory,
    )
    if (!res.ok && res.status !== 204) {
      throw new Error(`prompt_async 失败 HTTP ${res.status}: ${await res.text().catch(() => "")}`)
    }
  }

  async messages(
    sessionId: string,
    opts: { before?: string; limit?: number },
    directory?: string,
  ): Promise<{ messages: RawMessage[]; nextCursor?: string }> {
    const q = new URLSearchParams()
    if (opts.before) q.set("before", opts.before)
    if (opts.limit) q.set("limit", String(opts.limit))
    const res = await this.request(`/session/${sessionId}/message?${q.toString()}`, { method: "GET" }, directory)
    if (!res.ok) throw new Error(`读取消息失败 HTTP ${res.status}`)
    const nextCursor = res.headers.get("X-Next-Cursor") ?? undefined
    const json = (await res.json()) as unknown
    const rawList = Array.isArray(json)
      ? json
      : json && typeof json === "object"
        ? ((json as Record<string, unknown>).messages ?? (json as Record<string, unknown>).data ?? (json as Record<string, unknown>).items ?? [])
        : []
    const messages = (Array.isArray(rawList) ? rawList : []).map(normalizeMessage)
    const objCursor =
      json && typeof json === "object" && !Array.isArray(json)
        ? (json as Record<string, unknown>).nextCursor
        : undefined
    return { messages, nextCursor: (objCursor as string) ?? nextCursor }
  }

  async abort(sessionId: string, directory?: string): Promise<void> {
    await this.request(`/session/${sessionId}/abort`, { method: "POST" }, directory).catch(() => {})
  }

  /**
   * 查询会话运行状态(GET /session/status,按实例目录隔离)。
   * 返回 "busy" | "retry" | "idle";接口不可用/会话缺失返回 undefined(视为 idle)。
   * 运行时仅在整轮 prompt 处理(含多步工具调用)真正结束时才把状态置为 idle,
   * 因此它是比"消息轮询"更可靠的"会话真的做完了"信号。
   */
  async sessionStatus(sessionId: string, directory?: string): Promise<string | undefined> {
    const res = await this.request(`/session/status`, { method: "GET" }, directory).catch(() => undefined)
    if (!res || !res.ok) return undefined
    const json = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined
    if (!json || typeof json !== "object") return undefined
    const entry = json[sessionId]
    if (typeof entry === "string") return entry
    if (entry && typeof entry === "object") return (entry as { type?: string }).type
    return undefined
  }

  async exportSession(sessionId: string, directory?: string): Promise<unknown> {
    const res = await this.request(`/session/${sessionId}/export`, { method: "POST" }, directory)
    if (!res.ok) return undefined
    return res.json().catch(() => undefined)
  }

  async todo(sessionId: string, directory?: string): Promise<unknown> {
    const res = await this.request(`/session/${sessionId}/todo`, { method: "GET" }, directory)
    if (!res.ok) return undefined
    return res.json().catch(() => undefined)
  }

  async command(sessionId: string, command: unknown, directory?: string): Promise<unknown> {
    const res = await this.request(
      `/session/${sessionId}/command`,
      { method: "POST", body: JSON.stringify({ command }) },
      directory,
    )
    if (!res.ok) return undefined
    return res.json().catch(() => undefined)
  }

  async evalMetrics(trialId: string, directory?: string): Promise<Record<string, unknown> | undefined> {
    const res = await this.request(`/eval/task/${trialId}/metrics`, { method: "GET" }, directory).catch(() => undefined)
    if (!res || !res.ok) return undefined
    return (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined
  }
}

const FINISH_REASONS = new Set(["end_turn", "stop", "completed", "finish", "done"])

export class OctoAgentAdapter implements RuntimeAdapter {
  readonly type = "octoagent" as const

  constructor(
    private readonly client: OctoAgentClient,
    private readonly opts: Partial<OctoAgentAdapterOptions> = {},
  ) {}

  async run(spec: AdapterSessionSpec): Promise<AdapterRunResult> {
    const start = Date.now()
    const session = { id: "" }
    let sessionCreated = false
    const emit = spec.emit

    try {
      // 真实 Runtime:session 级 model 用 { id, providerID };不传 agent(避免把 modelId 当 agent 名),
      // 目录隔离通过 x-opencode-directory 头下发(见 OctoAgentClient.request)。
      const sessionModel =
        spec.agent.modelProviderId && spec.agent.modelId
          ? { id: spec.agent.modelId, providerID: spec.agent.modelProviderId }
          : undefined
      const modelRef =
        spec.agent.modelProviderId && spec.agent.modelId
          ? { providerID: spec.agent.modelProviderId, modelID: spec.agent.modelId }
          : undefined

      const sessionId = await this.client.createSession({
        directory: spec.workspaceDir,
        title: spec.task.name,
        model: sessionModel,
      })
      session.id = sessionId
      sessionCreated = true
      emit({ type: "session.start", data: { sessionId, workspaceDir: spec.workspaceDir, agent: spec.agent.name } })

      await this.client.promptAsync(sessionId, { prompt: spec.task.prompt, model: modelRef }, spec.workspaceDir)

      let seenIds = new Set<string>()
      // 同一消息 id 下部件内容仍在变化(流式输出)→ 视为活跃,避免生成中途误判结束
      const contentSignatures = new Map<string, string>()
      let idlePolls = 0
      let lastTokens: number | undefined
      const maxIdle = this.opts.idlePollsBeforeDone ?? 2
      const hardIdle = this.opts.hardIdlePollsBeforeDone ?? 120

      const scriptSteps = [...(spec.task.execution.script ?? [])]
      let scriptIndex = 0

      for (;;) {
        if (spec.signal.aborted) {
          await this.client.abort(sessionId, spec.workspaceDir)
          emit({ type: "error", data: { kind: "aborted", message: "执行被中止" } })
          emit({ type: "session.end", data: { status: "aborted" } })
          return { status: "aborted", agentError: { kind: "aborted", message: "执行被中止" } }
        }

        // 运行时在整轮 prompt 处理(含多步工具调用)结束时才置 idle;期间 busy 绝不提前收尾,
        // 否则 worker 会在 agent 尚未写完文件时扫描(竞态丢产物,见 DESIGN-L3 的 18 分假失败)。
        // 状态接口不可用(undefined)时回退到旧的"消息安静"判定。
        const sessionStatus = await this.client.sessionStatus(sessionId, spec.workspaceDir).catch(() => undefined)
        const statusBusy = sessionStatus === "busy" || sessionStatus === "retry"

        const { messages } = await this.client.messages(sessionId, { limit: 100 }, spec.workspaceDir)
        let newContent = 0
        for (const msg of messages) {
          const key = msg.id ?? `${msg.created_at ?? msg.ts ?? 0}-${msg.role ?? ""}`
          const sig = JSON.stringify(msg.parts ?? [])
          // 新消息 id,或同一 id 下部件仍在增长(流式)→ 活跃
          if (!contentSignatures.has(key) || contentSignatures.get(key) !== sig) {
            contentSignatures.set(key, sig)
            newContent += 1
          }
          // 消息可能先以"进行中"(finish 未定)形态被读到,再在同一 id 上完成;
          // 因此每次轮询都对所有消息重查 finish/tokens,仅对新增 id 发出事件。
          if (!seenIds.has(key)) {
            seenIds.add(key)
            for (const part of msg.parts ?? []) this.emitPart(emit, msg, part)
          }
          if (typeof msg.tokens?.total === "number") lastTokens = msg.tokens.total
        }

        if (statusBusy) {
          // 会话仍在工作:重置安静计数,绝不提前结束(否则扫描不到后落盘的文件)
          idlePolls = 0
          await sleep(this.opts.pollIntervalMs ?? 800, spec.signal)
          continue
        }

        // 仅当"最后一条消息"是已终止的 assistant 消息时才算完成,避免生成/思考中途被误判结束
        const lastMsg = messages[messages.length - 1]
        const lastMsgFinish = lastMsg ? (lastMsg.finish_reason ?? lastMsg.finishReason) : undefined
        const lastTerminal = lastMsg?.role === "assistant" && lastMsgFinish !== undefined && FINISH_REASONS.has(lastMsgFinish)

        if (newContent === 0) {
          idlePolls += 1
          if (lastTerminal && idlePolls >= maxIdle) {
            // 追加 scripted 回复
            if (scriptIndex < scriptSteps.length) {
              const step = scriptSteps[scriptIndex]!
              scriptIndex += 1
              await this.client.promptAsync(sessionId, { prompt: step.reply, model: modelRef }, spec.workspaceDir)
              emit({ type: "user.message", data: { text: step.reply.slice(0, 500), scripted: true } })
              idlePolls = 0
              continue
            }
            break
          }
          if (idlePolls >= hardIdle) break
        } else {
          idlePolls = 0
        }
        await sleep(this.opts.pollIntervalMs ?? 800, spec.signal)
      }

      const sessionExport = await this.client.exportSession(sessionId, spec.workspaceDir).catch(() => undefined)
      const metrics = await this.client.evalMetrics(spec.trialId, spec.workspaceDir).catch(() => undefined)
      emit({ type: "session.end", data: { status: "completed", metricsAvailable: Boolean(metrics) } })

      return {
        status: "completed",
        actualConfig: readActualConfig(metrics),
        sessionExport,
        usage: {
          tokens: typeof metrics?.tokens === "number" ? (metrics.tokens as number) : lastTokens,
          toolCalls: typeof metrics?.tool_calls === "number" ? (metrics.tool_calls as number) : undefined,
          durationMs: Date.now() - start,
        },
      }
    } catch (err) {
      const aborted = (err instanceof DOMException && err.name === "AbortError") || spec.signal.aborted
      if (sessionCreated) {
        await this.client.abort(session.id).catch(() => {})
      }
      if (aborted) {
        emit({ type: "error", data: { kind: "aborted", message: "执行被中止" } })
        emit({ type: "session.end", data: { status: "aborted" } })
        return { status: "aborted", agentError: { kind: "aborted", message: "执行被中止" } }
      }
      emit({ type: "error", data: { kind: "infra_error", message: String(err) } })
      emit({ type: "session.end", data: { status: "failed" } })
      return {
        status: "failed",
        agentError: { kind: "infra_error", message: String(err) },
      }
    }
  }

  private emitPart(
    emit: (e: { type: Parameters<AdapterSessionSpec["emit"]>[0]["type"]; data?: Record<string, unknown> }) => void,
    msg: RawMessage,
    part: RawPart,
  ): void {
    const type = part.type ?? ""
    const isUser = msg.role === "user"
    // 真实 Runtime 的思考/步骤/快照类部件不产出对外事件
    if (type === "reasoning" || type === "step-start" || type === "step-finish" || type === "snapshot" || type === "patch") {
      return
    }
    if (type === "text" || (type.includes("text") && !type.includes("tool"))) {
      emit({
        type: isUser ? "user.message" : "assistant.message",
        data: { text: (part.text ?? "").slice(0, 2000) },
      })
      return
    }
    if (type === "tool") {
      const stateObj = typeof part.state === "object" && part.state ? part.state : undefined
      const status = stateObj?.status ?? (typeof part.state === "string" ? part.state : undefined)
      const tool = part.tool ?? part.tool_name ?? part.name ?? "tool"
      if (status === "completed" || status === "error") {
        emit({ type: "tool.end", data: { tool, ok: status === "completed" } })
      } else {
        emit({ type: "tool.start", data: { tool, input: stateObj?.input ?? part.input } })
      }
      return
    }
    if (type.includes("tool") && type.includes("result")) {
      emit({ type: "tool.end", data: { tool: part.tool_name ?? part.name ?? "tool", ok: !String(part.state ?? "").includes("error") } })
      return
    }
    if (type.includes("tool")) {
      emit({ type: "tool.start", data: { tool: part.tool_name ?? part.name ?? "tool", input: part.input } })
      return
    }
    if (type === "file" || part.path || part.file) {
      const path = typeof part.file === "string" ? part.file : part.file?.path ?? part.path
      emit({ type: "artifact.created", data: { path, phase: "final" } })
      return
    }
    if (type.includes("error")) {
      emit({ type: "error", data: { kind: "agent_error", message: part.text ?? "未知错误" } })
      return
    }
    if (type.includes("compact")) {
      emit({ type: "context.compact", data: {} })
      return
    }
    if (part.text) {
      emit({
        type: isUser ? "user.message" : "assistant.message",
        data: { text: part.text.slice(0, 2000) },
      })
    }
  }
}

function readActualConfig(metrics: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!metrics) return undefined
  const cfg = (metrics as { config?: Record<string, unknown> }).config
  if (cfg && typeof cfg === "object") return cfg
  return undefined
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("aborted", "AbortError"))
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException("aborted", "AbortError"))
    }
    signal.addEventListener("abort", onAbort, { once: true })
  })
}
