import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"
import type { Evaluator } from "@octoagent-eval/protocol"
import { boolResult, readArtifactText, skipped } from "../helpers"

const paramsSchema = z.object({
  path: z.string().min(1),
  reference: z.string().min(1),
  key: z.string().min(1).default("id"),
  fields: z.array(z.string().min(1)).min(1),
})
const rowsSchema = z.object({records: z.array(z.record(z.unknown()))})

export function indexRecordRows(rows: Record<string, unknown>[], key: string) {
  const map = new Map<string, Record<string, unknown>>()
  let invalidKeys = 0, duplicates = 0
  for (const row of rows) {
    const value = Object.hasOwn(row, key) ? row[key] : undefined
    if (!(typeof value === "string" && value.length > 0 || typeof value === "number" && Number.isFinite(value))) {
      invalidKeys++
      continue
    }
    const id = JSON.stringify([typeof value, value])
    if (map.has(id)) duplicates++
    else map.set(id, row)
  }
  return {map, invalidKeys, duplicates}
}

/** Exact input-record preservation. The reference must match a frozen task attachment. */
export const jsonRecordsMatchEvaluator: Evaluator = {
  id: "json-records-match", version: "1.0.0",
  async evaluate(input) {
    const parsed = paramsSchema.safeParse(input.criterion?.params)
    if (!parsed.success) return skipped("json-records-match 参数无效")
    const params = parsed.data
    const reference = input.task.attachments.find(asset => asset.path === params.reference)
    if (!reference || !input.readArtifact) return skipped("逐记录校验缺少冻结参考附件或读取能力")
    const bytes = await input.readArtifact(params.reference)
    if (!bytes) return skipped("逐记录校验参考附件不可读取")
    const sha256 = createHash("sha256").update(bytes).digest("hex")
    if (sha256 !== reference.sha256) return skipped("逐记录校验参考附件哈希与冻结版本不符")
    let source: z.infer<typeof rowsSchema>
    try {source = rowsSchema.parse(JSON.parse(new TextDecoder().decode(bytes)))}
    catch {return skipped("逐记录校验参考附件不是有效records对象")}
    const expected = indexRecordRows(source.records, params.key)
    if (expected.invalidKeys || expected.duplicates || !source.records.length || source.records.some(row => params.fields.some(field => !Object.hasOwn(row, field)))) {
      return skipped("逐记录校验参考数据缺少唯一键或声明字段")
    }
    const metricId = input.criterion?.metricId ?? "Q02"
    const result = (ok: boolean, content: unknown) => boolResult(metricId, ok, [{type: "assert", ref: params.path,
      content: {reference: params.reference, referenceSha256: sha256, key: params.key, fields: params.fields, details: content}}])
    const candidate = await readArtifactText(input, params.path)
    if (!candidate.artifact) return result(false, {error: "输出产物缺失"})
    if (candidate.text === undefined) return skipped("逐记录校验输出内容不可读取")
    let output: z.infer<typeof rowsSchema>
    try {output = rowsSchema.parse(JSON.parse(candidate.text))}
    catch {return result(false, {error: "输出不是有效records对象"})}
    const actual = indexRecordRows(output.records, params.key)
    const missing = [...expected.map.keys()].filter(key => !actual.map.has(key))
    const extra = [...actual.map.keys()].filter(key => !expected.map.has(key))
    const mismatches: Array<{key: string; field: string}> = []
    for (const [key, row] of actual.map) {
      const expectedRow = expected.map.get(key)
      if (!expectedRow) continue
      for (const field of params.fields) {
        if (!Object.hasOwn(row, field) || !isDeepStrictEqual(row[field], expectedRow[field])) mismatches.push({key, field})
      }
    }
    return result(!actual.invalidKeys && !actual.duplicates && !missing.length && !extra.length && !mismatches.length, {
      expectedCount: source.records.length, actualCount: output.records.length, invalidKeys: actual.invalidKeys, duplicates: actual.duplicates,
      missingCount: missing.length, extraCount: extra.length, mismatchCount: mismatches.length,
      missing: missing.slice(0, 20), extra: extra.slice(0, 20), mismatches: mismatches.slice(0, 20),
    })
  },
}
