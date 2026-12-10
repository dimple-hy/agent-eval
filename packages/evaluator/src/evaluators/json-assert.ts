import type { Evaluator } from "@octoagent-eval/protocol"
import { runAsserts } from "../expression"
import { boolResult, findArtifact, readArtifactText, skipped } from "../helpers"

/**
 * json-assert:JSON 内容断言。
 * params: { path, assert?: string, asserts?: string[] }
 */
export const jsonAssertEvaluator: Evaluator = {
  id: "json-assert",
  version: "1.0.0",
  async evaluate(input) {
    const params = input.criterion?.params ?? {}
    const path = typeof params.path === "string" ? params.path : ""
    const metricId = input.criterion?.metricId ?? "Q02"
    if (!path) return skipped("json-assert 缺少 params.path")

    const asserts = Array.isArray(params.asserts)
      ? params.asserts.filter((x): x is string => typeof x === "string")
      : typeof params.assert === "string"
        ? [params.assert]
        : []
    if (asserts.length === 0) return skipped("json-assert 缺少断言表达式")

    const { artifact, text } = await readArtifactText(input, path)
    if (!artifact) {
      return boolResult(metricId, false, [{ type: "log", ref: path, content: { error: "产物不存在" } }])
    }
    if (text === undefined) {
      return skipped(`无法读取产物内容: ${path}`)
    }
    let root: unknown
    try {
      root = JSON.parse(text)
    } catch (err) {
      return boolResult(metricId, false, [
        { type: "log", ref: path, content: { error: `JSON 解析失败: ${String(err)}` } },
      ])
    }
    const result = runAsserts(root, asserts)
    return boolResult(metricId, result.ok, [
      { type: "assert", ref: path, content: result },
    ])
  },
}
