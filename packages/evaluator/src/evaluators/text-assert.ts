import type { Evaluator } from "@octoagent-eval/protocol"
import { boolResult, readArtifactText, skipped } from "../helpers"

/**
 * text-assert:文本/源码模式断言。
 * params: { path, contains?: string, notContains?: string, regex?: string, minCount?: number }
 */
export const textAssertEvaluator: Evaluator = {
  id: "text-assert",
  version: "1.0.0",
  async evaluate(input) {
    const params = input.criterion?.params ?? {}
    const path = typeof params.path === "string" ? params.path : ""
    const metricId = input.criterion?.metricId ?? "Q02"
    if (!path) return skipped("text-assert 缺少 params.path")

    const { artifact, text } = await readArtifactText(input, path)
    if (!artifact) {
      return boolResult(metricId, false, [{ type: "log", ref: path, content: { error: "产物不存在" } }])
    }
    if (text === undefined) return skipped(`无法读取产物内容: ${path}`)

    const contains = typeof params.contains === "string" ? params.contains : undefined
    const notContains = typeof params.notContains === "string" ? params.notContains : undefined
    const regex = typeof params.regex === "string" ? params.regex : undefined
    const minCount = typeof params.minCount === "number" ? params.minCount : undefined

    const checks: Array<{ name: string; pass: boolean }> = []
    if (contains !== undefined) checks.push({ name: `contains:${contains}`, pass: text.includes(contains) })
    if (notContains !== undefined) checks.push({ name: `notContains:${notContains}`, pass: !text.includes(notContains) })
    if (regex !== undefined) {
      let pass = false
      try {
        pass = new RegExp(regex).test(text)
      } catch {
        pass = false
      }
      checks.push({ name: `regex:${regex}`, pass })
    }
    if (minCount !== undefined && contains !== undefined) {
      const count = text.split(contains).length - 1
      checks.push({ name: `count(${contains})>=${minCount}`, pass: count >= minCount })
    }
    if (checks.length === 0) return skipped("text-assert 未提供任何断言条件")

    const ok = checks.every((c) => c.pass)
    return boolResult(metricId, ok, [{ type: "assert", ref: path, content: checks }])
  },
}
