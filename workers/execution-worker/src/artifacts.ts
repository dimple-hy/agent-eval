import { existsSync, readdirSync, readFileSync, statSync,realpathSync } from "node:fs"
import { join, relative,isAbsolute,sep } from "node:path"
import { randomUUID } from "node:crypto"
import type { Artifact, ArtifactKind, ExpectedOutputs, TaskVersion } from "@octoagent-eval/protocol"
import type { ArtifactBlob } from "@octoagent-eval/protocol"

const SKIP_DIRS = new Set(["node_modules", ".git", ".cache", ".DS_Store"])

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html",
  ".htm": "text/html",
  ".json": "application/json",
  ".js": "text/javascript",
  ".ts": "text/typescript",
  ".css": "text/css",
  ".md": "text/markdown",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".yaml": "text/yaml",
  ".yml": "text/yaml",
  ".sh": "text/x-shellscript",
  ".py": "text/x-python",
  ".pdf": "application/pdf",
}

function sha256(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
}

function guessMime(path: string): string {
  const ext = path.slice(path.lastIndexOf(".")).toLowerCase()
  return MIME_BY_EXT[ext] ?? "application/octet-stream"
}

function isSkipDir(rel: string): boolean {
  return rel.split("/").some((seg) => SKIP_DIRS.has(seg))
}

function isIntermediate(rel: string): boolean {
  return rel.startsWith("tmp/") || rel.startsWith(".cache/") || rel.includes("/tmp/") || rel.includes("/.cache/")
}

function globMatch(path: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    if (!pattern.includes("*") && !pattern.includes("?")) return path === pattern
    const re = globToRegExp(pattern)
    return re.test(path)
  })
}

function globToRegExp(glob: string): RegExp {
  let re = ""
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i]!
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*"
        i += 1
        if (glob[i + 1] === "/") i += 1
      } else re += "[^/]*"
    } else if (c === "?") {
      re += "[^/]"
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
  }
  return new RegExp(`^${re}$`)
}

export interface ScanOptions {
  manifest: Record<string, string>
  expected: ExpectedOutputs
  /** 适配器声明的产出路径(用于阶段标注) */
  createdPaths?: string[]
  /** Internal archive namespace is never read from the Agent workspace. */
  ignoredPrefixes?: string[]
}

/**
 * 扫描工作目录,与输入清单求差集分类(§8.3):
 *   input       在清单中且哈希一致
 *   modified    在清单中但哈希不一致
 *   generated   不在清单中
 *   intermediate tmp/.cache 下临时文件
 */
export function scanWorkspace(workspaceDir: string, opts: ScanOptions): ArtifactBlob[] {
  if (!existsSync(workspaceDir)) return []
  const root=realpathSync(workspaceDir)
  const blobs: ArtifactBlob[] = []
  const files = readdirSync(workspaceDir, { recursive: true }) as string[]
  const sorted = files.filter((f) => typeof f === "string").sort()
  for (const f of sorted) {
    const rel = f.split("\\").join("/")
    if(opts.ignoredPrefixes?.some(prefix=>rel===prefix.replace(/\/$/,'')||rel.startsWith(prefix)))continue
    if (isSkipDir(rel)) continue
    const abs = join(workspaceDir, rel)
    let st
    let target:string
    try {
      target=realpathSync(abs)
      const relation=relative(root,target)
      if(isAbsolute(relation)||relation==='..'||relation.startsWith('..'+sep))continue
      st = statSync(target)
    } catch {
      continue
    }
    if (!st.isFile()) continue

    const bytes = new Uint8Array(readFileSync(target))
    const hash = sha256(bytes)
    const manifestHash = opts.manifest[rel]

    let kind: ArtifactKind
    if (manifestHash !== undefined) {
      kind = hash === manifestHash ? "input" : "modified"
    } else {
      kind = "generated"
    }
    if (kind !== "input" && isIntermediate(rel)) kind = "intermediate"

    const isDeliveryPath =
      globMatch(rel, opts.expected.requiredOutputs) ||
      (opts.expected.entryFile !== undefined && rel === opts.expected.entryFile) ||
      opts.createdPaths?.includes(rel) ||
      (opts.expected.requiredOutputs.length === 0 && opts.expected.entryFile === undefined)

    const isFinal = kind === "generated" || kind === "modified"
      ? isDeliveryPath
      : false

    const artifact: Artifact = {
      id: randomUUID(),
      trialId: "",
      kind,
      path: rel,
      sha256: hash,
      size: st.size,
      phase: isFinal ? "final" : kind === "input" ? "initial" : "intermediate",
      source: kind,
      isFinal,
      mime: guessMime(rel),
    }
    blobs.push({ artifact, bytes })
  }
  return blobs
}
