import type { Evaluator } from "@octoagent-eval/protocol"
import { boolResult, matchesAnyGlob, skipped } from "../helpers"

/**
 * artifact-manifest:产物清单完整性(交付完整性)。
 * params: { outputs?: string[], entryFile?: string, requireEntry?: boolean }
 * 默认取任务 expected.required_outputs / entry_file。
 * 禁止仅凭"同名文件存在"判定成功 —— 必须匹配任务声明的产出模式。
 */
export const artifactManifestEvaluator: Evaluator = {
  id: "artifact-manifest",
  version: "1.0.0",
  async evaluate(input) {
    const params = input.criterion?.params ?? {}
    const metricId = input.criterion?.metricId ?? "Q04"

    const outputs = Array.isArray(params.outputs)
      ? params.outputs.filter((x): x is string => typeof x === "string")
      : input.task.expected.requiredOutputs
    const entryFile = typeof params.entryFile === "string"
      ? params.entryFile
      : typeof params.entryFile === "string"
        ? params.entryFile
        : input.task.expected.entryFile

    if (outputs.length === 0 && !entryFile) {
      return skipped("artifact-manifest 无可检查的产出模式(任务未声明 required_outputs)")
    }

    const finalArtifacts = input.artifacts.filter((a) => a.isFinal)
    const byPath = new Map(finalArtifacts.map((a) => [a.path, a]))

    const matched: string[] = []
    const missing: string[] = []
    for (const pattern of outputs) {
      const hit = finalArtifacts.some((a) => matchesAnyGlob(a.path, [pattern]))
      if (hit) matched.push(pattern)
      else missing.push(pattern)
    }
    if (entryFile) {
      const hit = byPath.has(entryFile) || matchesAnyGlob(entryFile, finalArtifacts.map((a) => a.path))
      if (hit) matched.push(`entry:${entryFile}`)
      else missing.push(`entry:${entryFile}`)
    }

    const ok = missing.length === 0
    return boolResult(metricId, ok, [
      {
        type: "assert",
        ref: "expected.required_outputs",
        content: { matched, missing, outputs, entryFile, artifactCount: finalArtifacts.length },
      },
    ])
  },
}
