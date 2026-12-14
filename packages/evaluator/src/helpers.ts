import type {
  Artifact,
  EvaluationResult,
  EvaluatorInput,
  ObservationScale,
} from "@octoagent-eval/protocol"
import {SCRIPTED_CHECKPOINT_PREFIX} from '@octoagent-eval/protocol'

export function normalizePath(p: string): string {
  return p.replace(/^\.?\//, "").replace(/^workspace\//, "")
}

export function findArtifact(artifacts: Artifact[], path: string): Artifact | undefined {
  const target = normalizePath(path)
  return (
    artifacts.find((a) => normalizePath(a.path) === target) ??
    artifacts.find((a) => !normalizePath(a.path).startsWith(SCRIPTED_CHECKPOINT_PREFIX)&&normalizePath(a.path).endsWith(`/${target}`))
  )
}

export async function readArtifactText(
  input: EvaluatorInput,
  path: string,
): Promise<{ artifact?: Artifact; text?: string; bytes?: Uint8Array }> {
  const artifact = findArtifact(input.artifacts, path)
  if (!artifact) return {}
  const bytes = input.readArtifact ? await input.readArtifact(artifact.path) : null
  if (!bytes) return { artifact }
  return { artifact, bytes, text: new TextDecoder().decode(bytes) }
}

export function skipped(reason: string): EvaluationResult {
  return { observations: [], evidence: [{ type: "reason", ref: reason, content: { reason } }], status: "skipped" }
}

export const BOOL_SCALE: ObservationScale = { kind: "boolean", pass: 5, fail: 0 }

export function boolResult(
  metricId: string,
  value: boolean,
  evidence: EvaluationResult["evidence"] = [],
): EvaluationResult {
  return {
    observations: [{ metricId, rawValue: value, scale: BOOL_SCALE }],
    evidence,
    status: value ? "passed" : "failed",
  }
}

/** glob → 正则(支持 **、*、?) */
export function globToRegExp(glob: string): RegExp {
  let re = ""
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i]!
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*"
        i += 1
        if (glob[i + 1] === "/") i += 1
      } else {
        re += "[^/]*"
      }
    } else if (c === "?") {
      re += "[^/]"
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
  }
  return new RegExp(`^${re}$`)
}

export function matchesAnyGlob(path: string, globs: string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(path))
}
