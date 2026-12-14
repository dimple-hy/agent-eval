import {nativeSkillEntries,validateNativeSkillInputs,nativeSkillRegistrationsMatch,observedNativeSkill,type NativeSkillEntry} from './native-skills'
import {nativeSystemOverride,nativeAgentOverride,nativeAgentEligibility,systemDigest,unsupportedNativeConfig} from './native-config'
import type { AdapterRunResult, AdapterSessionSpec, RuntimeAdapter } from "./types"
import {checkpointExecutionIssue} from '@octoagent-eval/protocol'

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
  signal?: AbortSignal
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
  modelID?: string
  providerID?: string
  agent?: string
  system?: string
  hasError?: boolean
}

export interface RawPart {
  id?: string
  callID?: string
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
    modelID: info.modelID ?? r.modelID,
    providerID: info.providerID ?? r.providerID,
    agent: info.agent ?? r.agent,
    system: typeof info.system==='string'?info.system:undefined,
    hasError: info.error != null,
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

  forSignal(signal: AbortSignal): OctoAgentClient { return new OctoAgentClient({...this.opts, signal}) }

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
    const signal = init?.signal ?? this.opts.signal
    return fetchImpl(`${this.base()}${path}`, { ...init, headers, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) })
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
    body: { prompt: string; system?: string; agent?:string; model?: { providerID: string; modelID: string } },
    directory?: string,
  ): Promise<void> {
    // 真实 Runtime 要求 parts 数组(不再是 prompt 字符串)
    const payload: Record<string, unknown> = { parts: [{ type: "text", text: body.prompt }] }
    if (body.model) payload.model = body.model
    if (body.system!==undefined) payload.system=body.system
    if(body.agent!==undefined)payload.agent=body.agent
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

  async abort(sessionId: string, directory?: string): Promise<boolean> {
    try {
      const response=await this.request(`/session/${sessionId}/abort`, { method: "POST", signal: AbortSignal.timeout(5000) }, directory)
      return response.ok
    } catch {return false}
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

  async agents(directory?:string):Promise<unknown>{const res=await this.request('/agent',{method:'GET'},directory);return res.ok?res.json().catch(()=>undefined):undefined}

  async skills(directory?:string):Promise<unknown>{
    const res=await this.request('/skill',{method:'GET'},directory)
    return res.ok?res.json().catch(()=>undefined):undefined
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
    if(spec.task.execution.script?.some(s=>s.when==='agent_asks'))return {status:'failed',agentError:{kind:'unsupported_config',message:'原生agent_asks提问响应协议尚未实现，未提交任务'},usage:{durationMs:Date.now()-start}}
    const captures=spec.task.execution.checkpointPaths!==undefined
    const checkpointIssue=checkpointExecutionIssue(spec.task.execution,spec.task.expected)
    if(checkpointIssue||captures&&!spec.captureScriptedTurn)return {status:'failed',agentError:{kind:'unsupported_config',message:checkpointIssue??'缺少执行端的受保护轮次归档能力'},usage:{durationMs:Date.now()-start}}
    const unsupported=unsupportedNativeConfig(spec.agent,spec.variables)
    if(unsupported.length)return {status:'failed',usage:{durationMs:Date.now()-start},agentError:{kind:'unsupported_config',message:'原生适配器尚未实现这些字段的逐试次注入：'+unsupported.join('、'),detail:{fields:unsupported}}}
    const skills=nativeSkillEntries(spec.agent.skill)!
    try{validateNativeSkillInputs(spec.workspaceDir,spec.inputManifest,skills)}catch{return {status:'failed',usage:{durationMs:Date.now()-start},agentError:{kind:'invalid_config',message:'冻结的本地Skill输入或路径校验失败'}}}
    const skillPrompt=skills.length?spec.task.prompt+'\n运行配置要求：开始任务前，必须使用skill工具加载这些已冻结的本地Skill：'+skills.map(e=>e.name).join('、')+'。不要仅声明已加载；不要修改Skill文件。':spec.task.prompt
    const configuredPrompt=captures?skillPrompt+'\n轮次交付要求：每轮完成后系统会在发送后续消息前归档这些文件：'+spec.task.execution.checkpointPaths!.join('、')+'。各文件不得超过1MiB，不使用符号链接；请完成本轮交付后结束回应并等待后续消息，不自行推测后续变更。':skillPrompt
    const system=nativeSystemOverride(spec.agent.harness),nativeAgent=nativeAgentOverride(spec.agent.harness)
    const client = this.client.forSignal(spec.signal)
    const session = { id: "" }
    let sessionCreated = false
    let lastTokens: number | undefined
    const emit = spec.emit

    try {
      // 真实 Runtime:session 级 model 用 { id, providerID };agent仅由显式harness.agent选择,不用展示名或modelId,
      // 目录隔离通过 x-opencode-directory 头下发(见 OctoAgentClient.request)。
      const sessionModel =
        spec.agent.modelProviderId && spec.agent.modelId
          ? { id: spec.agent.modelId, providerID: spec.agent.modelProviderId }
          : undefined
      const modelRef =
        spec.agent.modelProviderId && spec.agent.modelId
          ? { providerID: spec.agent.modelProviderId, modelID: spec.agent.modelId }
          : undefined

      if(nativeAgent&&!nativeAgentEligibility(await client.agents(spec.workspaceDir),nativeAgent,skills.map(s=>s.name)).ok)return {status:'failed',usage:{durationMs:Date.now()-start},agentError:{kind:'invalid_config',message:'所选原生Agent或Skill权限未通过预检，未提交模型任务'}}
      if(skills.length&&!nativeSkillRegistrationsMatch(spec.workspaceDir,skills,await client.skills(spec.workspaceDir)))return {status:'failed',usage:{durationMs:Date.now()-start},agentError:{kind:'invalid_config',message:'原生服务未注册匹配冻结内容和本地路径的Skill，未提交模型任务'}}
      const sessionId = await client.createSession({
        directory: spec.workspaceDir,
        title: spec.task.name,
        model: sessionModel,
      })
      session.id = sessionId
      sessionCreated = true
      emit({ type: "session.start", data: { sessionId, workspaceDir: spec.workspaceDir, agent: spec.agent.name } })

      await client.promptAsync(sessionId, { prompt: nativeAgent?configuredPrompt+'\n本次测评输入与交付根目录的绝对路径为 '+spec.workspaceDir+'。任务相对路径以此为根，请用该根下绝对路径交付。':configuredPrompt, model: modelRef,system,agent:nativeAgent }, spec.workspaceDir)
      emit({type:"user.message",data:{submitted:true,initial:true}})

      const emittedPhases = new Set<string>()
      // 同一消息 id 下部件内容仍在变化(流式输出)→ 视为活跃,避免生成中途误判结束
      const contentSignatures = new Map<string, string>()
      let idlePolls = 0
      const tokensByMessage = new Map<string, number>()
      const loadedSkills=new Map<string,NativeSkillEntry>()
      const nativeSystems=new Map<string,string|undefined>()
      const nativeConfigs = new Map<string, {model?: string; modelProviderId?: string; runtimeAgent?: string}>()
      const maxIdle = this.opts.idlePollsBeforeDone ?? 2
      const hardIdle = this.opts.hardIdlePollsBeforeDone ?? 120

      const scriptSteps = [...(spec.task.execution.script ?? [])]
      let scriptIndex = 0
      let previousRoundAssistants:Set<string>|undefined
      const messageKey=(msg:RawMessage)=>msg.id??`${msg.created_at??msg.ts??0}-${msg.role??''}`

      for (;;) {
        if (spec.signal.aborted) {
          const remoteAbortAcknowledged=await client.abort(sessionId, spec.workspaceDir)
          emit({ type: "error", data: { kind: "aborted", message: "执行被中止" } })
          emit({ type: "session.end", data: { status: "aborted",remoteAbortAcknowledged } })
          return { status: "aborted", usage:{observedTokens:lastTokens,durationMs:Date.now()-start}, agentError: { kind: "aborted", message: "执行被中止" } }
        }

        // 运行时在整轮 prompt 处理(含多步工具调用)结束时才置 idle;期间 busy 绝不提前收尾,
        // 否则 worker 会在 agent 尚未写完文件时扫描(竞态丢产物,见 DESIGN-L3 的 18 分假失败)。
        // 状态接口不可用(undefined)时回退到旧的"消息安静"判定。
        const sessionStatus = await client.sessionStatus(sessionId, spec.workspaceDir).catch(() => undefined)
        const statusBusy = sessionStatus === "busy" || sessionStatus === "retry"

        const { messages } = await client.messages(sessionId, { limit: 100 }, spec.workspaceDir)
        let newContent = 0
        for (const msg of messages) {
          const key = messageKey(msg)
          for(const part of msg.parts??[]){const loaded=observedNativeSkill(msg.role,part,spec.workspaceDir);if(loaded)loadedSkills.set(JSON.stringify([loaded.name,loaded.path,loaded.contentSha256]),loaded)}
          if(msg.role==='user')nativeSystems.set(key,msg.system)
          if (msg.role === "assistant") nativeConfigs.set(key, {
            model: msg.modelID, modelProviderId: msg.providerID, runtimeAgent: msg.agent,
          })
          const sig = JSON.stringify(msg.parts ?? [])
          // 新消息 id,或同一 id 下部件仍在增长(流式)→ 活跃
          if (!contentSignatures.has(key) || contentSignatures.get(key) !== sig) {
            contentSignatures.set(key, sig)
            newContent += 1
          }
          // Native messages often first appear with no parts. Track stable parts and tool phases,
          // and emit text after message completion so streaming growth does not lose or multiply it.
          for (const [index, part] of (msg.parts ?? []).entries()) {
            const partKey = `${key}:${part.id ?? index}`
            const state = typeof part.state === "object" ? part.state?.status : part.state
            let phase = part.type ?? "other"
            if (part.type === "text") {
              if (msg.role !== "user" && msg.finish_reason === undefined && msg.finishReason === undefined) continue
              if (!part.text) continue
              phase = "text"
            } else if (part.type === "tool") {
              if (state === "pending") continue
              phase = state === "completed" || state === "error" ? "tool-end" : "tool-start"
            }
            const marker = `${partKey}:${phase}`
            if (emittedPhases.has(marker)) continue
            this.emitPart(emit, msg, part)
            emittedPhases.add(marker)
          }
          const count = typeof msg.tokens?.total === "number" ? msg.tokens.total :
            typeof msg.tokens?.input === "number" && typeof msg.tokens.output === "number" ? msg.tokens.input + msg.tokens.output : undefined
          const finished=msg.finish_reason ?? msg.finishReason
          // Native assistant placeholders initialize usage to zero before an LLM response exists.
          // Only completed steps can establish a genuine zero; positive streaming observations
          // remain usable for budget monitoring. User messages never establish model usage.
          if (msg.role === "assistant" && count !== undefined && Number.isFinite(count) && count >= 0 &&
              (count > 0 || typeof finished === "string" && finished.length > 0)) tokensByMessage.set(key, count)
        }

        lastTokens = tokensByMessage.size ? [...tokensByMessage.values()].reduce((a,b)=>a+b,0) : undefined
        if (spec.tokenBudget !== undefined && lastTokens !== undefined && lastTokens > spec.tokenBudget) {
          const remoteAbortAcknowledged=await client.abort(sessionId, spec.workspaceDir)
          emit({type:"session.end",data:{status:"budget-exceeded",tokens:lastTokens,remoteAbortAcknowledged}})
          return {status:"budget-exceeded",usage:{tokens:lastTokens,durationMs:Date.now()-start},agentError:{kind:"budget-exceeded",message:"已采集 Token 超过单次预算"}}
        }
        if (statusBusy) {
          // 会话仍在工作:重置安静计数,绝不提前结束(否则扫描不到后落盘的文件)
          idlePolls = 0
          await sleep(this.opts.pollIntervalMs ?? 800, spec.signal)
          continue
        }

        // 仅当"最后一条消息"是已终止的 assistant 消息时才算完成,避免生成/思考中途被误判结束
        const lastMsg = messages[messages.length - 1]
        if (lastMsg?.role === "assistant" && lastMsg.hasError) {
          const remoteAbortAcknowledged=await client.abort(sessionId,spec.workspaceDir)
          emit({type:"error",data:{kind:"infra_error",message:"原生assistant消息报告错误"}})
          emit({type:"session.end",data:{status:"failed",reason:"native-assistant-error",remoteAbortAcknowledged}})
          return {status:"failed",usage:{tokens:lastTokens,durationMs:Date.now()-start},agentError:{kind:"infra_error",message:"原生assistant消息报告错误"}}
        }
        const lastMsgFinish = lastMsg ? (lastMsg.finish_reason ?? lastMsg.finishReason) : undefined
        const lastTerminal = lastMsg?.role === "assistant" && lastMsgFinish !== undefined && FINISH_REASONS.has(lastMsgFinish)&&(!previousRoundAssistants||!previousRoundAssistants.has(messageKey(lastMsg)))

        if (newContent === 0) {
          idlePolls += 1
          if (lastTerminal && idlePolls >= maxIdle) {
            // 追加 scripted 回复
            if (scriptIndex < scriptSteps.length) {
              const step = scriptSteps[scriptIndex]!
              if(captures){
                await spec.captureScriptedTurn!(scriptIndex+1)
                if(spec.signal.aborted)throw new DOMException('aborted','AbortError')
              }
              previousRoundAssistants=new Set(messages.filter(m=>m.role==='assistant').map(messageKey))
              scriptIndex += 1
              await client.promptAsync(sessionId, { prompt: step.reply, model: modelRef,system,agent:nativeAgent }, spec.workspaceDir)
              emit({ type: "user.message", data: { text: step.reply.slice(0, 500), scripted: true,...(captures?{turn:scriptIndex+1,replySha256:systemDigest(step.reply)}:{}) } })
              idlePolls = 0
              continue
            }
            break
          }
          if (idlePolls >= hardIdle) {
            const remoteAbortAcknowledged=await client.abort(sessionId, spec.workspaceDir)
            emit({type:"session.end",data:{status:"failed",reason:"hard-idle",remoteAbortAcknowledged}})
            return {status:"failed",usage:{tokens:lastTokens,durationMs:Date.now()-start},agentError:{kind:"infra_error",message:"会话长期无进展，缺少可信完成信号"}}
          }
        } else {
          idlePolls = 0
        }
        await sleep(this.opts.pollIntervalMs ?? 800, spec.signal)
      }

      const sessionExport = await client.exportSession(sessionId, spec.workspaceDir).catch(() => undefined)
      const metrics = await client.evalMetrics(spec.trialId, spec.workspaceDir).catch(() => undefined)
      const native = [...nativeConfigs.values()]
      const completeNative = native.length > 0 && native.every(config => typeof config.model === "string" && config.model.length > 0 &&
        typeof config.modelProviderId === "string" && config.modelProviderId.length > 0)
      const models = [...new Set(native.map(config => JSON.stringify([config.modelProviderId, config.model])))]
      const nativeConfig = completeNative ? models.length === 1 ? {...native[0], readbackSource: "native-assistant-metadata"} :
        {observedModels: models.map(value => JSON.parse(value)), readbackSource: "native-assistant-metadata"} : undefined
      const observedSystems=[...nativeSystems.values()],observedHarness:Record<string,unknown>={}
      const agents=native.map(c=>c.runtimeAgent)
      if(nativeAgent&&agents.length&&agents.every((a):a is string=>typeof a==='string'&&a.length>0)&&new Set(agents).size===1)observedHarness.agent=agents[0]
      if(system!==undefined&&observedSystems.length&&observedSystems.every((value):value is string=>typeof value==='string')&&new Set(observedSystems).size===1)observedHarness.systemSha256=systemDigest(observedSystems[0]!)
      if(nativeConfig&&Object.keys(observedHarness).length)Object.assign(nativeConfig,{harness:observedHarness,harnessReadbackSource:Object.hasOwn(observedHarness,'agent')?(Object.hasOwn(observedHarness,'systemSha256')?'native-assistant-agent-and-user-system-hash':'native-assistant-agent-metadata'):'native-user-message-system-hash'})
      if(nativeConfig&&loadedSkills.size)Object.assign(nativeConfig,{skill:{entries:[...loadedSkills.values()].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)},skillReadbackSource:'native-local-skill-tool-content'})
      const actualConfig = readActualConfig(metrics) ?? nativeConfig
      emit({type: "config.readback", data: {actualConfig, source: readActualConfig(metrics) ? "eval-metrics" : nativeConfig ? "native-assistant-metadata" : "unavailable"}})
      emit({ type: "session.end", data: { status: "completed", metricsAvailable: Boolean(metrics),...(captures?{scriptedRounds:scriptIndex+1}:{}) } })

      return {
        status: "completed",
        actualConfig,
        sessionExport,
        usage: {
          tokens: typeof metrics?.tokens === "number" ? (metrics.tokens as number) : lastTokens,
          toolCalls: typeof metrics?.tool_calls === "number" ? (metrics.tool_calls as number) : undefined,
          durationMs: Date.now() - start,
        },
      }
    } catch (err) {
      const aborted = (err instanceof DOMException && err.name === "AbortError") || spec.signal.aborted
      let remoteAbortAcknowledged:boolean|undefined
      if (sessionCreated) {
        remoteAbortAcknowledged=await client.abort(session.id, spec.workspaceDir)
      }
      if (aborted) {
        emit({ type: "error", data: { kind: "aborted", message: "执行被中止" } })
        emit({ type: "session.end", data: { status: "aborted",remoteAbortAcknowledged:remoteAbortAcknowledged??null } })
        return { status: "aborted", usage:{observedTokens:lastTokens,durationMs:Date.now()-start}, agentError: { kind: "aborted", message: "执行被中止" } }
      }
      emit({ type: "error", data: { kind: "infra_error", message: String(err) } })
      emit({ type: "session.end", data: { status: "failed",remoteAbortAcknowledged:remoteAbortAcknowledged??null } })
      return {
        status: "failed",
        usage:{observedTokens:lastTokens,durationMs:Date.now()-start},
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
        emit({ type: "tool.end", data: { tool, callId: part.callID ?? part.id, ok: status === "completed" } })
      } else {
        emit({ type: "tool.start", data: { tool, callId: part.callID ?? part.id, input: stateObj?.input ?? part.input } })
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
