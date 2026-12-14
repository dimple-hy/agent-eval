import { existsSync, readFileSync, readdirSync } from "node:fs"
import { basename, isAbsolute, join, resolve } from "node:path"
import yaml from "js-yaml"
import type { TaskAsset, TaskVersion } from "@octoagent-eval/protocol"
import { parseTaskYaml, type ParseResult } from "./schema"

export interface LoadedAttachment {
  asset: TaskAsset
  content: Uint8Array
}

export interface LoadedTask {
  sourcePath: string
  task: TaskVersion
  attachments: LoadedAttachment[]
}

export interface LoadTasksOptions {
  /** 任务集 id(通常为目录名:dev / regression / hidden) */
  taskSetId?: string
  /** 附件解析基准目录(通常为 benchmarks/),用于解析 `assets/xxx` 形式路径 */
  assetRoot?: string
}

function sha256(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
}

export function rawAttachmentPaths(text: string): string[] {
  try {
    const doc = yaml.load(text) as { input?: { attachments?: unknown } } | null
    const list = doc?.input?.attachments
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function resolveAttachment(dir: string, assetRoot: string | undefined, path: string): string | null {
  const candidates = isAbsolute(path)
    ? [path]
    : [join(dir, path), ...(assetRoot ? [join(assetRoot, path)] : []), path]
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return null
}

/** 读取单个任务文件并解析附件 */
export function loadTaskFile(
  filePath: string,
  opts: LoadTasksOptions = {},
): { loaded?: LoadedTask; result: ParseResult } {
  const text = readFileSync(filePath, "utf8")
  const result = parseTaskYaml(text)
  if (!result.ok || !result.task) return { result }
  const dir = resolve(filePath, "..")
  const attachments: LoadedAttachment[] = []
  for (const rel of rawAttachmentPaths(text)) {
    const found = resolveAttachment(dir, opts.assetRoot, rel)
    if (!found) {
      return { result: { ok: false, errors: [`附件不存在: ${rel}`] } }
    }
    const content = new Uint8Array(readFileSync(found))
    attachments.push({ asset: { path: rel, sha256: sha256(content), size: content.byteLength }, content })
  }
  result.task.attachments = attachments.map((a) => a.asset)
  if (opts.taskSetId) result.task.taskSetId = opts.taskSetId
  return { loaded: { sourcePath: filePath, task: result.task, attachments }, result }
}

/**
 * 从 YAML 文本导入任务(API 导入路径):解析、校验并解析附件。
 * 附件按 assetRoot 基准目录解析;返回的 content 交调用方持久化。
 */
export function importTaskFromYaml(
  text: string,
  opts: { taskSetId: string; assetRoot?: string },
): { task?: TaskVersion; attachments?: LoadedAttachment[]; errors?: string[] } {
  const result = parseTaskYaml(text)
  if (!result.ok || !result.task) return { errors: result.errors ?? ["解析失败"] }
  const attachments: LoadedAttachment[] = []
  for (const rel of rawAttachmentPaths(text)) {
    const found = resolveAttachment(process.cwd(), opts.assetRoot, rel)
    if (!found) return { errors: [`附件不存在: ${rel}`] }
    const content = new Uint8Array(readFileSync(found))
    attachments.push({ asset: { path: rel, sha256: sha256(content), size: content.byteLength }, content })
  }
  result.task.attachments = attachments.map((a) => a.asset)
  result.task.taskSetId = opts.taskSetId
  return { task: result.task, attachments }
}

/** 递归加载一个目录下的全部任务 YAML */
export function loadTasksInDir(
  dir: string,
  opts: LoadTasksOptions = {},
): { loaded: LoadedTask[]; errors: Array<{ sourcePath: string; errors: string[] }> } {
  const files = readdirSync(dir, { recursive: true })
    .map((f) => String(f))
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .map((f) => join(dir, f))
    .sort()
  const loaded: LoadedTask[] = []
  const errors: Array<{ sourcePath: string; errors: string[] }> = []
  for (const file of files) {
    const r = loadTaskFile(file, { ...opts, taskSetId: opts.taskSetId ?? basename(resolve(file, "..")) })
    if (r.loaded) loaded.push(r.loaded)
    else errors.push({ sourcePath: file, errors: r.result.errors ?? ["未知解析错误"] })
  }
  return { loaded, errors }
}
