import type { AdapterRunResult, AdapterSessionSpec, RuntimeAdapter } from "./types"

/**
 * HTTP Bridge:通用被测 Agent 接入(非 OctoAgent 的轻量协议)。
 * 约定 POST {baseURL}/run:
 *   req  { trialId, taskId, prompt, workspaceDir, attachments, variables }
 *   resp { status?: "completed"|"failed"|"aborted",
 *          events?: Array<{ type, data?, ts? }>,
 *          artifacts?: string[],
 *          actualConfig?: object,
 *          error?: { kind, message } }
 */
export interface HttpBridgeOptions {
  baseURL: string
  apiKey?: string
  fetchImpl?: typeof fetch
}

export class HttpBridgeAdapter implements RuntimeAdapter {
  readonly type = "http-bridge" as const

  constructor(private readonly opts: HttpBridgeOptions) {}

  async run(spec: AdapterSessionSpec): Promise<AdapterRunResult> {
    const fetchImpl = this.opts.fetchImpl ?? fetch
    spec.emit({ type: "session.start", data: { adapter: "http-bridge", workspaceDir: spec.workspaceDir } })
    spec.emit({ type: "user.message", data: { text: spec.task.prompt.slice(0, 2000) } })
    try {
      const res = await fetchImpl(`${this.opts.baseURL.replace(/\/$/, "")}/run`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.opts.apiKey ? { authorization: `Bearer ${this.opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          trialId: spec.trialId,
          taskId: spec.task.id,
          prompt: spec.task.prompt,
          workspaceDir: spec.workspaceDir,
          attachments: Object.keys(spec.inputManifest),
          variables: spec.variables,
        }),
        signal: spec.signal,
      })
      if (!res.ok) throw new Error(`bridge HTTP ${res.status}: ${await res.text().catch(() => "")}`)
      const json = (await res.json()) as {
        status?: string
        events?: Array<{ type: Parameters<AdapterSessionSpec["emit"]>[0]["type"]; data?: Record<string, unknown>; ts?: number }>
        artifacts?: string[]
        actualConfig?: Record<string, unknown>
        error?: { kind: string; message: string }
      }
      for (const e of json.events ?? []) spec.emit({ type: e.type, ts: e.ts, data: e.data })
      const status = json.status === "failed" ? "failed" : json.status === "aborted" ? "aborted" : "completed"
      spec.emit({ type: "session.end", data: { status } })
      return {
        status,
        actualConfig: json.actualConfig,
        createdPaths: json.artifacts,
        agentError: json.error,
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        spec.emit({ type: "error", data: { kind: "aborted", message: "执行被中止" } })
        return { status: "aborted", agentError: { kind: "aborted", message: "执行被中止" } }
      }
      spec.emit({ type: "error", data: { kind: "infra_error", message: String(err) } })
      return { status: "failed", agentError: { kind: "infra_error", message: String(err) } }
    }
  }
}
