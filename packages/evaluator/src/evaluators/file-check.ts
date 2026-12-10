import type { Artifact, Evaluator } from "@octoagent-eval/protocol"
import { boolResult, findArtifact, skipped } from "../helpers"

/**
 * file-check:文件存在 / 大小 / 类型(门槛类)。
 * params: { path, check: "exists"|"size"|"type", minSize?, maxSize?, mimePrefix? }
 */
export const fileCheckEvaluator: Evaluator = {
  id: "file-check",
  version: "1.0.0",
  async evaluate(input) {
    const params = input.criterion?.params ?? {}
    const path = typeof params.path === "string" ? params.path : ""
    const metricId = input.criterion?.metricId ?? "Q04"
    if (!path) return skipped("file-check 缺少 params.path")

    const artifact = findArtifact(input.artifacts, path)
    const check = typeof params.check === "string" ? params.check : "exists"

    const evaluateCheck = (a: Artifact | undefined): boolean => {
      if (!a) return false
      if (check === "size") {
        const min = typeof params.minSize === "number" ? params.minSize : 0
        const max = typeof params.maxSize === "number" ? params.maxSize : Number.POSITIVE_INFINITY
        return a.size >= min && a.size <= max
      }
      if (check === "type") {
        const prefix = typeof params.mimePrefix === "string" ? params.mimePrefix : ""
        return prefix ? a.mime.startsWith(prefix) : true
      }
      return true
    }

    const value = evaluateCheck(artifact)
    return boolResult(metricId, value, [
      {
        type: "file",
        ref: path,
        content: artifact
          ? { exists: true, size: artifact.size, sha256: artifact.sha256, check }
          : { exists: false, check },
      },
    ])
  },
}
