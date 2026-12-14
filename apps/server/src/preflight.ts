import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync,realpathSync } from "node:fs"
import { join,relative,isAbsolute,sep } from "node:path"
import { createHash } from "node:crypto"
import { checkCapabilities,unsupportedNativeConfig,nativeAgentOverride,nativeAgentEligibility,nativeSkillEntries } from "@octoagent-eval/adapters"
import {checkpointExecutionIssue} from '@octoagent-eval/protocol'
import { probeBrowser, resolveJudgeConnection, runtimeConfigParamsSchema, missingRuntimeConfigFields } from "@octoagent-eval/evaluator"
import type { AgentConfig, TaskVersion, ExperimentBudget } from "@octoagent-eval/protocol"
import type { ApiContext } from "./routes"
import { policyErrors } from "./experiment-policy"
import {buildExpectedConfig} from "./ports"
import { readRubric } from "./seed"

export interface PreflightCheck {
  key: string; status: "passed" | "failed" | "warning"; message: string
  taskId?: string; variant?: string; check?: {kind?: string; reason?: string}
}
interface Draft {
  budget?: ExperimentBudget; mode?: "debug" | "formal"; taskVersionIds: string[]; taskVersions?: Record<string, number>
  repeatCount?: number; variants: Array<{label: string; agentConfigId: string; agentConfigSnapshot?: Record<string, unknown>;variables?:Record<string,unknown>}>
}

export function taskNeedsBrowser(task:TaskVersion):boolean {return task.evaluators.some(r=>/^(render-check|css-variable-check|browser-assert|responsive-check|accessibility-check|design-system-check|visual-compare|screenshot-judge)$/.test(r.evaluatorId))}

export async function runPreflight(ctx: ApiContext, draft: Draft, fetchImpl: typeof fetch = fetch) {
  const checks: PreflightCheck[] = []
  const add = (key: string, status: PreflightCheck["status"], message: string) => checks.push({key, status, message})
  if(draft.budget?.maxCost && !draft.budget.tokenCostPerMillion) add("budget","failed","金额预算需配置每百万 Token 估算单价")
  const tasks: TaskVersion[] = []
  const agents: AgentConfig[] = []
  for (const id of draft.taskVersionIds) {
    const task = draft.taskVersions ? ctx.db.getTaskVersion(id, draft.taskVersions[id] ?? 0) : ctx.db.getTaskVersions(id)[0]
    if (!task) {add("task", "failed", `任务版本不存在：${id}`); continue}
    tasks.push(task)
    for (const asset of task.attachments) if (!ctx.store.readAsset(asset.sha256)) add("attachment", "failed", `${id}：附件缺失 ${asset.path}`)
    for (const rule of task.evaluators) if (!ctx.evaluators.tryGet(rule.evaluatorId)) add("evaluator", "failed", `${id}：评价器未注册 ${rule.evaluatorId}`)
  }
  for (const variant of draft.variants) {
    const agent = (variant.agentConfigSnapshot as unknown as AgentConfig | undefined) ?? ctx.db.getAgentConfig(variant.agentConfigId)
    if (!agent) {add("agent", "failed", "Agent 不存在：" + variant.agentConfigId); continue}
    agents.push(agent)
    if(agent.adapter==='octoagent'){
      const unsupported=unsupportedNativeConfig(agent,variant.variables??{})
      if(unsupported.length)checks.push({key:'octoagent.native-config',variant:variant.label,status:draft.mode==='formal'?'failed':'warning',message:'当前原生协议未实现逐试次注入字段 '+unsupported.join('、')+'；不能把配置声明当已应用'})
    }

    for (const task of tasks) {
      if(agent.adapter==='octoagent'&&task.execution.script?.some(s=>s.when==='agent_asks'))checks.push({key:'octoagent.script',taskId:task.id,variant:variant.label,status:draft.mode==='formal'?'failed':'warning',message:'原生agent_asks提问响应协议尚未实现，执行端将拒绝提交；不是after回复'})
      if(task.execution.checkpointPaths!==undefined){const issue=checkpointExecutionIssue(task.execution,task.expected);checks.push({key:'scripted.checkpoints',taskId:task.id,variant:variant.label,status:issue||agent.adapter!=='octoagent'?'failed':'passed',message:issue??(agent.adapter==='octoagent'?'已声明原生轮次归档；仍须实际执行取得证据':'受保护轮次归档当前仅支持原生OctoAgent')})}
      for(const rule of task.evaluators.filter(r=>r.evaluatorId==='runtime-config-check')){
        const params=runtimeConfigParamsSchema.safeParse(rule.params)
        const missing=params.success?missingRuntimeConfigFields(buildExpectedConfig(agent,variant.variables??{}),params.data.fields):[]
        const issue=!params.success||missing.length>0
        checks.push({key:'runtime-config.expected',taskId:task.id,variant:variant.label,status:issue?(draft.mode==='formal'?'failed':'warning'):'passed',message:!params.success?`${task.id}：运行时配置规则参数无效`:missing.length?`${variant.label} · ${task.id}：缺少冻结非空期望字段 ${missing.join('、')}`:`${variant.label} · ${task.id}：冻结期望字段齐全；实际生效仍须执行回读`})
      }
      const capability = checkCapabilities(agent.capabilities, task)
      const check = capability.ok ? {kind: undefined, reason: undefined} : {kind: capability.kind, reason: capability.kind === "incompatible" ? capability.reason : undefined}
      checks.push({key: "capabilities", taskId: task.id, variant: variant.label, check,
        status: check.kind === "incompatible" ? "failed" : check.kind === "partial" ? "warning" : "passed",
        message: `${variant.label} · ${task.id}：${check.reason ?? (check.kind === "partial" ? "部分观测能力缺失" : "声明能力匹配")}`})
    }
  }
  for (const error of policyErrors(ctx, tasks, agents, draft.mode ?? "debug")) add("policy", "failed", error)
  if(agents.some(agent=>agent.adapter!=="demo")) {
    try {
    const rel=relative(realpathSync(ctx.config.repoRoot),realpathSync(ctx.store.workspaceRoot))
    const inside=rel==="" || !isAbsolute(rel) && rel!==".." && !rel.startsWith(".."+sep)
    add("workspace.isolation",inside?(draft.mode==="formal"?"failed":"warning"):"passed",inside?
      "执行工作区位于开发仓库内，原生服务可能继承AGENTS指令或读取测评材料；请配置仓库外EVAL_WORKSPACE_ROOT":
      "执行工作区位于开发仓库外；目录隔离不提供OS文件访问沙箱，仍需控制远端权限与Harness")
    } catch {add("workspace.isolation","failed","无法核对工作区实际路径，请检查目录与链接权限")}
  }
  let temp: string | undefined
  try {
    mkdirSync(ctx.store.workspaceRoot, {recursive: true})
    temp = mkdtempSync(join(ctx.store.workspaceRoot, ".probe-"))
    writeFileSync(join(temp, "probe.txt"), "eval")
    if (readFileSync(join(temp, "probe.txt"), "utf8") !== "eval") throw new Error("readback")
    add("workspace", "passed", "测评端工作目录读写通过；远端文件可见性需真实任务验收")
  } catch {add("workspace", "failed", "测评端工作目录无法读写")}
  finally {if (temp) rmSync(temp, {recursive: true, force: true})}

  async function jsonRequest(base: string, path: string, apiKey?: string, body?: unknown) {
    try {
      const url = new URL(base.replace(/\/$/, "") + path)
      if (!["http:", "https:"].includes(url.protocol)) return {ok: false, reason: "地址需使用 HTTP 或 HTTPS"}
      const response = await fetchImpl(url.toString(), {method: body ? "POST" : "GET", signal: AbortSignal.timeout(5000),
        headers: {"content-type": "application/json", ...(apiKey ? {authorization: `Bearer ${apiKey}`} : {})},
        ...(body ? {body: JSON.stringify(body)} : {})})
      if (!response.ok) return {ok: false, reason: response.status === 401 || response.status === 403 ? "鉴权失败" : `HTTP ${response.status}`}
      return {ok: true, data: await response.json() as unknown}
    } catch {return {ok: false, reason: "连接超时、地址无效或响应不是 JSON"}}
  }
  if (agents.some(a => a.adapter === "octoagent") && ctx.config.octoagent.baseURL) {
    const config = ctx.config.octoagent
    const status = await jsonRequest(config.baseURL!, "/session/status", config.apiKey)
    const valid = status.ok && status.data !== null && typeof status.data === "object" && !Array.isArray(status.data)
    add("octoagent.connection", valid ? "passed" : "failed", valid ? "OctoAgent 状态接口可连接，鉴权及 JSON 协议检查通过" : "OctoAgent：" + (status.reason ?? "状态协议不匹配"))
    const providers = await jsonRequest(config.baseURL!, "/provider", config.apiKey)
    const list = (providers.data as {all?: Array<{id: string; models?: Record<string, unknown>}>} | undefined)?.all
    for (const agent of agents.filter(a => a.adapter === "octoagent")) {
      if (!agent.modelId || !agent.modelProviderId) add("octoagent.model", "warning", `${agent.name}：使用服务默认模型，建议固定提供方与模型版本`)
      else {
        const exists = list?.some(p => p.id === agent.modelProviderId && p.models && Object.hasOwn(p.models, agent.modelId!))
        add("octoagent.model", exists ? "passed" : "failed", exists ? `${agent.name}：模型已注册` : `${agent.name}：无法确认所选模型，请检查 /provider 与模型配置`)
      }
    }
    const selected=agents.filter(a=>a.adapter==='octoagent'&&nativeAgentOverride(a.harness))
    if(selected.length){const profiles=await jsonRequest(config.baseURL!,'/agent',config.apiKey);for(const agent of selected){const result=nativeAgentEligibility(profiles.data,nativeAgentOverride(agent.harness)!,nativeSkillEntries(agent.skill)?.map(e=>e.name)??[]);add('octoagent.native-agent',result.ok?'passed':draft.mode==='formal'?'failed':'warning',agent.name+'：'+result.reason)}}
    add("octoagent.readback", "warning", "连接成功不代表任务验收通过；配置回读、完成判定与文件采集需运行真实接入验收")
  }
  if (agents.some(a => a.adapter === "http-bridge")) add("http-bridge", "warning", "HTTP Bridge 尚需执行真实任务验证 /run 协议")
  const browserNeeded = tasks.some(taskNeedsBrowser)
  if (browserNeeded) {
    const result = await probeBrowser(ctx.config.browserExecutablePath)
    add("browser", result.ok ? "passed" : "failed", result.ok ? "Chromium 启动与页面脚本执行通过" : "Chromium 无法启动，请检查安装路径和运行权限")
  }
  const judgeNeeded = tasks.some(t => t.evaluators.some(r => /judge/.test(r.evaluatorId)))
  if (judgeNeeded) {
    const approval=ctx.judgeCalibration
    const calibrated=!!approval && approval.judgeId===ctx.judgeId && tasks.every(task=>task.evaluators.filter(rule=>/judge/.test(rule.evaluatorId)).every(rule=>{
      const rubric=typeof rule.params.rubricText==="string"?rule.params.rubricText:typeof rule.params.rubric==="string"?readRubric(ctx.config.rubricsDir,rule.params.rubric)??"":""
      return approval.rubricHashes.includes(createHash("sha256").update(rubric).digest("hex"))
    }))
    add("judge.calibration",calibrated?"passed":draft.mode==="formal"?"failed":"warning",calibrated?"Judge批准策略、模型与Rubric匹配":"Judge校准待核实："+(ctx.judgeCalibrationIssue??"批准策略与模型/Rubric不匹配"))
    if(calibrated || draft.mode!=="formal") {
      const judge = await resolveJudgeConnection(ctx.config.judge, fetchImpl).catch(() => undefined)
      if (!judge) add("judge", draft.mode === "formal" ? "failed" : "warning", "Judge 未配置或本地提供方引用不可用，相关指标将缺少证据，不能形成正式评分")
      else {
        const result = await jsonRequest(judge.baseURL, "/chat/completions", judge.apiKey,
          {model: judge.model, messages: [{role: "user", content: "Reply OK"}], max_tokens: 32})
        const valid = result.ok && Array.isArray((result.data as {choices?: unknown[]})?.choices) && !!(result.data as {choices: unknown[]}).choices.length
        add("judge", valid ? "passed" : "failed", valid ? "Judge文本协议通过；评分以原始证据和批准策略为准" : "Judge：" + (result.reason ?? "响应协议不匹配"))
      }
    }
  }
  return {ok: checks.every(c => c.status !== "failed"), checkedAt: Date.now(), checks,
    trialCount: tasks.length * draft.variants.length * (draft.repeatCount ?? 1),
    taskVersions: Object.fromEntries(tasks.map(task => [task.id, task.version]))}
}
