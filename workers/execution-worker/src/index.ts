import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { randomUUID } from "node:crypto"
import type {
  AdapterType,
  ExecutionBundle,
  ExecutionPorts,
  TraceEvent,
  TrialStatus,
} from "@octoagent-eval/protocol"
import type { AdapterEvent, RuntimeAdapter } from "@octoagent-eval/adapters"
import {checkpointExecutionIssue,SCRIPTED_CHECKPOINT_PREFIX} from '@octoagent-eval/protocol'
import {captureScriptedFiles} from './checkpoints'
import { scanWorkspace } from "./artifacts"
import { sanitizeTraceEvent } from "./sanitize"

export { scanWorkspace } from "./artifacts"
export { sanitizeData, sanitizeTraceEvent } from "./sanitize"

export interface ExecutionWorkerOptions {
  ports: ExecutionPorts
  /** 按 Agent 配置解析适配器(由 server 注入,含 env 配置) */
  resolveAdapter: (bundle: ExecutionBundle) => RuntimeAdapter
  logger?: (msg: string, meta?: unknown) => void
}

export interface ExecutionWorker {
  runTrial(trialId: string): Promise<void>
  abort(trialId: string): boolean
  isActive(trialId: string): boolean
  activeCount(): number
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b) return false
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ao = a as Record<string, unknown>
    const bo = b as Record<string, unknown>
    const ak = Object.keys(ao)
    const bk = Object.keys(bo)
    if (ak.length !== bk.length) return false
    return ak.every((k) => deepEqual(ao[k], bo[k]))
  }
  return false
}

export function compareConfig(
  expected: Record<string, unknown> | undefined,
  actual: Record<string, unknown> | undefined,
): "ok" | "config-mismatch" | "config-unverified" {
  if (!actual) return "config-unverified"
  if (!expected) return "config-unverified"
  if (!Object.keys(expected).length) return "config-unverified"
  for (const [k, v] of Object.entries(expected)) {
    if (!(k in actual)) return "config-mismatch"
    if (!deepEqual(actual[k], v)) return "config-mismatch"
  }
  return "ok"
}

function prepareWorkspace(bundle: ExecutionBundle): void {
  rmSync(bundle.workspaceDir, { recursive: true, force: true })
  mkdirSync(bundle.workspaceDir, { recursive: true })
  for (const [rel, bytes] of Object.entries(bundle.inputContents)) {
    const abs = join(bundle.workspaceDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, bytes)
  }
}

export function createExecutionWorker(opts: ExecutionWorkerOptions): ExecutionWorker {
  const active = new Map<string, AbortController>()
  const log = opts.logger ?? (() => {})

  async function runTrial(trialId: string): Promise<void> {
    const bundle = await opts.ports.loadExecutionBundle(trialId)
    if (!bundle) {
      log("execution: trial 不存在,跳过", { trialId })
      return
    }
    if (bundle.trial.status !== "queued" && bundle.trial.status !== "created") {
      log("execution: 状态非可执行,跳过", { trialId, status: bundle.trial.status })
      return
    }
    if (active.has(trialId)) return
    const checkpointMode=bundle.task.execution.checkpointPaths!==undefined
    if (bundle.budget.exhausted) {
      await opts.ports.finishAttempt(trialId,{status:"budget-exceeded",finishedAt:Date.now(),agentError:{kind:"budget-exceeded",message:bundle.budget.exhausted}},false)
      await opts.ports.onTrialSettled(trialId)
      return
    }

    const controller = new AbortController()
    active.set(trialId, controller)
    const traceId = `trace-${trialId}-${Date.now()}`
    const events: TraceEvent[] = []
    const emit = (event: AdapterEvent) => {
      const sanitized = sanitizeTraceEvent({
        trialId,
        traceId,
        seq: events.length,
        ts: event.ts ?? Date.now(),
        type: event.type,
        span: event.span,
        data: event.data,
      })
      opts.ports.checkpointTraceEvent?.(sanitized)
      events.push(sanitized)
    }

    try {
      await opts.ports.updateTrial(trialId, { status: "running", startedAt: Date.now(), workspaceDir: bundle.workspaceDir })
      prepareWorkspace(bundle)

      const timeoutMs = Math.max(1, bundle.timeoutSeconds) * 1000
      const timer = setTimeout(() => {
        controller.abort(new DOMException("timeout", "TimeoutError"))
      }, timeoutMs)

      let result
      try {
        const adapter = opts.resolveAdapter(bundle)
        const captures=checkpointMode
        const issue=checkpointExecutionIssue(bundle.task.execution,bundle.task.expected)
        const declaredPaths=Array.isArray(bundle.task.execution.checkpointPaths)?[...bundle.task.execution.checkpointPaths]:[]
        const expectedBoundaries=bundle.task.execution.script?.length??0
        const turns=new Set<number>()
        if(issue||captures&&adapter.type!=='octoagent'){
          result={status:'failed' as const,agentError:{kind:'unsupported_config',message:issue??'受保护轮次归档当前仅支持原生OctoAgent'}}
        }else{
        result = await adapter.run({
          trialId,
          tokenBudget: bundle.budget.tokens,
          workspaceDir: bundle.workspaceDir,
          task: bundle.agent.adapter === "demo" ? bundle.task : {...bundle.task, evaluators: []},
          agent: bundle.agent,
          variables: bundle.variables,
          expectedConfig: bundle.expectedConfig,
          inputManifest: bundle.inputManifest,
          emit:event=>{if(event.type!=='artifact.checkpoint')emit(event)},
          signal: controller.signal,
          ...(captures?{captureScriptedTurn:async(turn:number)=>{
            if(controller.signal.aborted)throw new DOMException('aborted','AbortError')
            if(turn!==turns.size+1||turn>expectedBoundaries)throw Error('Unexpected scripted turn boundary')
            const captured=captureScriptedFiles(bundle.workspaceDir,trialId,turn,declaredPaths)
            if(captured.blobs.length)await opts.ports.saveArtifacts(trialId,captured.blobs)
            if(controller.signal.aborted)throw new DOMException('aborted','AbortError')
            emit({type:'artifact.checkpoint',data:{origin:'execution-worker',turn,files:captured.blobs.map(b=>({path:b.artifact.path.slice((SCRIPTED_CHECKPOINT_PREFIX+'turn-'+turn+'/').length),archivedPath:b.artifact.path,artifactId:b.artifact.id,sha256:b.artifact.sha256,size:b.artifact.size})),missing:captured.missing,errors:captured.errors}})
            await opts.ports.saveTraceEvents(trialId,traceId,events)
            turns.add(turn)
          }}:{}),
        })
        if(captures&&result.status==='completed'&&turns.size!==expectedBoundaries)result={...result,status:'failed',agentError:{kind:'protocol_error',message:'原生执行未完成所声明的全部受保护轮次归档'}}
        }
      } catch (err) {
        result = {
          status: controller.signal.aborted ? ("aborted" as const) : ("failed" as const),
          agentError: { kind: "infra_error", message: String(err) },
        }
      } finally {
        clearTimeout(timer)
      }

      const blobs = scanWorkspace(bundle.workspaceDir, {
        manifest: bundle.inputManifest,
        expected: bundle.task.expected,
        createdPaths: result.createdPaths,
        ...(checkpointMode?{ignoredPrefixes:[SCRIPTED_CHECKPOINT_PREFIX]}:{}),
      }).map((b) => ({ ...b, artifact: { ...b.artifact, trialId } }))

      await opts.ports.saveTraceEvents(trialId, traceId, events)
      await opts.ports.saveArtifacts(trialId, blobs)

      const isInfraFailure = result.status === "failed" && result.agentError?.kind === "infra_error"
      if (isInfraFailure && bundle.trial.infraRetryCount < bundle.maxInfraRetries) {
        await opts.ports.finishAttempt(trialId, {status: "failed", agentError: result.agentError}, true, result.usage)
        log("execution: infra 失败,重试", { trialId, retry: bundle.trial.infraRetryCount + 1 })
        return
      }

      let status: TrialStatus = "done"
      if (result.status === "failed") status = "failed"
      else if (result.status === "aborted") status = "aborted"
      else if (result.status === "budget-exceeded") status = "budget-exceeded"

      const tokens = result.usage?.tokens
      if (status === "done" && bundle.budget.tokens !== undefined && tokens !== undefined && tokens > bundle.budget.tokens) {
        status = "budget-exceeded"
      }

      const configCheck = compareConfig(bundle.expectedConfig, result.actualConfig)
      await opts.ports.finishAttempt(trialId, {
        status,
        finishedAt: Date.now(),
        attempt: bundle.trial.attempt + 1,
        agentError: result.agentError ?? null,
        actualConfig: result.actualConfig ?? null,
        configCheck,
      }, false, result.usage)
      log("execution: 完成", { trialId, status, artifacts: blobs.length, configCheck })

      await opts.ports.onTrialSettled(trialId)
    } catch (err) {
      log("execution: 未捕获异常", { trialId, error: String(err) })
      await opts.ports.finishAttempt(trialId, {
        status: "failed",
        finishedAt: Date.now(),
        agentError: { kind: "infra_error", message: String(err) },
      }, false)
      await opts.ports.onTrialSettled(trialId)
    } finally {
      active.delete(trialId)
    }
  }

  return {
    runTrial,
    abort(trialId) {
      const controller = active.get(trialId)
      if (!controller) return false
      controller.abort(new DOMException("manual-abort", "AbortError"))
      return true
    },
    isActive(trialId) {
      return active.has(trialId)
    },
    activeCount() {
      return active.size
    },
  }
}

export type { AdapterType }
export function adapterTypeOf(agent: { adapter: AdapterType }): AdapterType {
  return agent.adapter
}
