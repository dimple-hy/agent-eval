import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { AcceptanceCriterion, TaskVersion } from "@octoagent-eval/protocol"
import type { AdapterRunResult, AdapterSessionSpec, RuntimeAdapter } from "./types"

/* ------------------------------------------------------------------ *
 * Demo Agent:确定性、离线、可注入故障,用于 CI 与本地闭环演示。
 *
 * variables.demo.mode:
 *   default        正常完成
 *   missing-output 漏交一个产物
 *   partial        只交入口文件
 *   wrong-data     数据量不足(违反断言)
 *   slow           完成但耗时偏高(影响 E01)
 *   timeout        超时(由 worker 中止)
 *   error          Agent 执行失败(保留部分成果,照常评价)
 *   config-mismatch 回读配置与期望不一致
 * ------------------------------------------------------------------ */

type DemoMode =
  | "default"
  | "missing-output"
  | "partial"
  | "wrong-data"
  | "slow"
  | "timeout"
  | "error"
  | "config-mismatch"

interface DemoVariables {
  demo?: { mode?: DemoMode; delayMs?: number }
  mode?: DemoMode
  delayMs?: number
}

function modeOf(spec: AdapterSessionSpec): { mode: DemoMode; delayMs?: number } {
  const v = spec.variables as DemoVariables
  const fromHarness = (spec.agent.harness as { demoMode?: DemoMode } | undefined)?.demoMode
  return {
    mode: v.demo?.mode ?? v.mode ?? fromHarness ?? "default",
    delayMs: v.demo?.delayMs ?? v.delayMs,
  }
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

function parseLiteral(text: string): unknown {
  const t = text.trim()
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number.parseFloat(t)
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1)
  if (t === "true") return true
  if (t === "false") return false
  if (t === "null") return null
  return t
}

function sampleRecord(i: number): Record<string, unknown> {
  const teams = ["设计", "研发", "运营", "市场"]
  return {
    id: `E${1000 + i}`,
    name: `员工${i + 1}`,
    team: teams[i % teams.length],
    tokens: 1200 + ((i * 137) % 4800),
    month: "2026-11",
  }
}

function setPath(root: Record<string, unknown>, segs: string[], value: unknown): void {
  let cur: Record<string, unknown> = root
  for (let i = 0; i < segs.length - 1; i += 1) {
    const key = segs[i]!
    if (typeof cur[key] !== "object" || cur[key] === null) cur[key] = {}
    cur = cur[key] as Record<string, unknown>
  }
  cur[segs[segs.length - 1]!] = value
}

/** 针对常见断言(`records.length >= N` / `a.b == literal`)合成 JSON */
function synthesizeJson(asserts: string[], wrong: boolean): Record<string, unknown> {
  const root: Record<string, unknown> = {}
  let arrayTarget: { segs: string[]; min: number } | null = null
  for (const a of asserts) {
    const len = a.match(/^([A-Za-z_][\w.]*)\.length\s*>=\s*(\d+)/)
    if (len) {
      arrayTarget = { segs: len[1]!.split("."), min: Number.parseInt(len[2]!, 10) }
      continue
    }
    const eq = a.match(/^([A-Za-z_][\w.]*)\s*==\s*(.+)$/)
    if (eq) {
      setPath(root, eq[1]!.split("."), parseLiteral(eq[2]!))
    }
  }
  if (arrayTarget) {
    const count = wrong
      ? Math.max(0, Math.min(arrayTarget.min - 1, Math.floor(arrayTarget.min / 3)))
      : arrayTarget.min
    setPath(root, arrayTarget.segs, Array.from({ length: count }, (_, i) => sampleRecord(i)))
  }
  if (Object.keys(root).length === 0) {
    root.records = Array.from({ length: wrong ? 8 : 32 }, (_, i) => sampleRecord(i))
    root.generatedAt = new Date(0).toISOString()
  }
  return root
}

function dashboardHtml(task: TaskVersion, contains: string[]): string {
  const records = Array.from({ length: 12 }, (_, i) => sampleRecord(i))
  const rows = records
    .map(
      (r) =>
        `<tr><td>${r.name}</td><td>${r.team}</td><td>${String(r.tokens)}</td><td>${String(r.month)}</td></tr>`,
    )
    .join("")
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${task.name}</title>
<style>
  :root { --bg:#0f172a; --panel:#111c33; --line:#24324d; --text:#e5ecf7; --muted:#8ba0bf; --accent:#4f8cff; }
  body { margin:0; font-family:-apple-system,"PingFang SC",system-ui,sans-serif; background:var(--bg); color:var(--text); }
  .wrap { max-width:1080px; margin:0 auto; padding:28px; }
  h1 { font-size:22px; margin:0 0 4px; }
  .sub { color:var(--muted); font-size:13px; margin-bottom:20px; }
  .cards { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-bottom:20px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:14px; }
  .card .k { color:var(--muted); font-size:12px; }
  .card .v { font-size:24px; font-weight:600; margin-top:6px; }
  table { width:100%; border-collapse:collapse; background:var(--panel); border-radius:10px; overflow:hidden; }
  th,td { text-align:left; padding:10px 12px; border-bottom:1px solid var(--line); font-size:13px; }
  th { color:var(--muted); font-weight:500; }
  .dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--accent); margin-right:6px; }
</style>
</head>
<body>
<div class="wrap">
  <h1><span class="dot"></span>${task.name}</h1>
  <div class="sub">${task.module} · ${task.difficulty} · 由 Demo Agent 生成</div>
  <div class="cards">
    <div class="card"><div class="k">总 Token</div><div class="v">184,320</div></div>
    <div class="card"><div class="k">活跃员工</div><div class="v">128</div></div>
    <div class="card"><div class="k">团队</div><div class="v">4</div></div>
    <div class="card"><div class="k">本月环比</div><div class="v">+12.6%</div></div>
  </div>
  <table>
    <thead><tr><th>员工</th><th>团队</th><th>Token</th><th>月份</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  ${contains.map((c) => `<div hidden>${c}</div>`).join("\n")}
</div>
</body>
</html>`
}

interface Target {
  path: string
  hint: "json" | "html" | "text"
  contains: string[]
  asserts: string[]
}

function expandOutput(pattern: string): string {
  if (!pattern.includes("*")) return pattern
  return pattern.replace(/\*/g, "index")
}

function guessHint(path: string): "json" | "html" | "text" {
  if (path.endsWith(".json")) return "json"
  if (path.endsWith(".html") || path.endsWith(".htm")) return "html"
  return "text"
}

function addTarget(map: Map<string, Target>, path: string, hint?: Target["hint"]): Target {
  const existing = map.get(path)
  if (existing) return existing
  const t: Target = { path, hint: hint ?? guessHint(path), contains: [], asserts: [] }
  map.set(path, t)
  return t
}

function collectTargets(task: TaskVersion): Map<string, Target> {
  const map = new Map<string, Target>()
  if (task.expected.entryFile) addTarget(map, task.expected.entryFile, guessHint(task.expected.entryFile))
  for (const out of task.expected.requiredOutputs) addTarget(map, expandOutput(out))
  for (const criterion of task.evaluators) {
    const p = criterion.params
    const path = typeof p.path === "string" ? p.path : ""
    if (!path) continue
    const t = addTarget(map, path, hintFor(criterion))
    if (criterion.evaluatorId === "text-assert" && typeof p.contains === "string") t.contains.push(p.contains)
    if (criterion.evaluatorId === "json-assert") {
      if (typeof p.assert === "string") t.asserts.push(p.assert)
      if (Array.isArray(p.asserts)) {
        for (const a of p.asserts) if (typeof a === "string") t.asserts.push(a)
      }
    }
  }
  return map
}

function hintFor(criterion: AcceptanceCriterion): Target["hint"] | undefined {
  if (criterion.evaluatorId === "json-assert") return "json"
  return undefined
}

function contentFor(target: Target, task: TaskVersion, wrong: boolean): string {
  if (target.hint === "json") {
    return JSON.stringify(synthesizeJson(target.asserts, wrong), null, 2)
  }
  if (target.hint === "html") return dashboardHtml(task, target.contains)
  return `# ${task.name}\n${target.contains.join("\n")}\nDemo Agent 生成于 ${new Date(0).toISOString()}\n`
}

export class DemoAgentAdapter implements RuntimeAdapter {
  readonly type = "demo" as const

  async run(spec: AdapterSessionSpec): Promise<AdapterRunResult> {
    const { mode, delayMs } = modeOf(spec)
    const start = Date.now()
    const traceId = `demo-${spec.trialId}`
    let seq = 0
    const emit = (type: Parameters<AdapterSessionSpec["emit"]>[0]["type"], data?: Record<string, unknown>, span?: { name: string; durationMs: number }) => {
      spec.emit({ type, ts: Date.now(), data, span })
      seq += 1
    }
    void traceId
    void seq

    emit("session.start", { agent: spec.agent.name, workspaceDir: spec.workspaceDir, mode })
    emit("user.message", { text: spec.task.prompt.slice(0, 2000) })

    const targets = collectTargets(spec.task)
    const targetList = [...targets.values()]
    const entry = spec.task.expected.entryFile
    const finalTargets =
      mode === "partial"
        ? targetList.filter((t) => t.path === entry).slice(0, 1)
        : mode === "missing-output"
          ? targetList.slice(0, Math.max(1, targetList.length - 1))
          : targetList

    try {
      if (mode === "timeout") {
        // 超时:分片睡眠直到被 worker abort
        emit("assistant.message", { text: "开始执行,预计需要较长时间……", estimatedTokens: 800 })
        for (;;) {
          await sleep(200, spec.signal)
        }
      }

      if (mode === "slow" || delayMs) {
        emit("assistant.message", { text: "正在规划任务……", estimatedTokens: 600 })
        await sleep(delayMs ?? 1500, spec.signal)
      }

      emit("tool.start", { tool: "workspace.write", files: finalTargets.length })
      const createdPaths: string[] = []
      for (const target of finalTargets) {
        const abs = join(spec.workspaceDir, target.path)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, contentFor(target, spec.task, mode === "wrong-data"), "utf8")
        createdPaths.push(target.path)
        emit("artifact.created", { path: target.path, phase: "final" })
      }
      emit("tool.end", { tool: "workspace.write", written: createdPaths.length })

      const writtenBytes = finalTargets.reduce((a, t) => a + (targets.get(t.path)?.path.length ?? 0), 0)
      emit("assistant.message", {
        text: "任务已完成,产物已生成。",
        estimatedTokens: Math.round((spec.task.prompt.length + writtenBytes) / 4),
      })

      if (mode === "error") {
        emit("error", { kind: "agent_error", message: "模拟 Agent 执行失败(保留已产出成果)" })
        emit("session.end", { status: "failed" })
        return {
          status: "failed",
          agentError: { kind: "agent_error", message: "模拟 Agent 执行失败", detail: { mode } },
          actualConfig: demoActualConfig(spec, mode),
          createdPaths,
          usage: { tokens: 4200, toolCalls: 2, durationMs: Date.now() - start },
          sessionExport: { mode, createdPaths },
        }
      }

      emit("session.end", { status: "completed" })
      return {
        status: "completed",
        actualConfig: demoActualConfig(spec, mode),
        createdPaths,
        usage: { tokens: 4200, toolCalls: 2, durationMs: Date.now() - start },
        sessionExport: { mode, createdPaths, taskId: spec.task.id },
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        emit("error", { kind: "aborted", message: "执行被中止(超时/预算/取消)" })
        emit("session.end", { status: "aborted" })
        return { status: "aborted", agentError: { kind: "aborted", message: "执行被中止" } }
      }
      emit("error", { kind: "agent_error", message: String(err) })
      emit("session.end", { status: "failed" })
      return { status: "failed", agentError: { kind: "agent_error", message: String(err) } }
    }
  }
}

function demoActualConfig(spec: AdapterSessionSpec, mode: DemoMode): Record<string, unknown> {
  if (mode === "config-mismatch") {
    // 故意丢弃期望配置中的字段,使配置校验失败(组间差异不得用于归因)
    return { agent: spec.agent.name }
  }
  const base = { agent: spec.agent.name, model: spec.agent.modelId ?? "demo-model", ...spec.expectedConfig }
  return base
}
