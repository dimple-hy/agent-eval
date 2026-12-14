import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { loadTasksInDir } from "@octoagent-eval/task-schema"
import { jsonRecordsMatchEvaluator } from "@octoagent-eval/evaluator"
import type { Artifact, EvaluatorInput } from "@octoagent-eval/protocol"

const root = resolve(import.meta.dir, "../../benchmarks")
const {loaded, errors} = loadTasksInDir(root, {assetRoot: root})
if (errors.length) throw new Error(JSON.stringify(errors))
const hidden = loaded.find(item => item.task.id === "HIDDEN-INSIGHT-001")!
const reference = hidden.attachments[0]!
const original = JSON.parse(new TextDecoder().decode(reference.content)) as {records: Array<Record<string, unknown>>}
const criterion = hidden.task.evaluators.find(rule => rule.evaluatorId === "json-records-match")!

function input(records: unknown = original.records): EvaluatorInput {
  const bytes = Buffer.from(JSON.stringify({records}))
  const path = "analysis/data.json"
  const artifact: Artifact = {id: "output", trialId: "fixture", path, kind: "generated", source: "generated", phase: "final", isFinal: true,
    mime: "application/json", size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex")}
  return {task: hidden.task, criterion, trial: {id: "fixture"} as EvaluatorInput["trial"], trace: [], artifacts: [artifact],
    readArtifact: async name => name === path ? bytes : name === reference.asset.path ? reference.content : null}
}

test("隐藏题v2有64条独立合成输入，开发集与隐藏集记录及附件隔离", () => {
  expect(hidden.task.version).toBe(2)
  expect(original.records).toHaveLength(64)
  const ids = new Set(original.records.map(row => row.id))
  expect(ids.size).toBe(64)
  for (const other of loaded.filter(item => item.task.taskSetId !== "hidden")) {
    expect(other.task.attachments.some(asset => asset.sha256 === reference.asset.sha256)).toBe(false)
  }
  const dev = JSON.parse(readFileSync(resolve(root, "assets/token-data.json"), "utf8"))
  expect(dev.records.some((row: {id:string}) => ids.has(row.id))).toBe(false)
})

test("逐记录比较接受顺序变化，拒绝同数量错误值、类型、重复、额外与缺失记录", async () => {
  expect((await jsonRecordsMatchEvaluator.evaluate(input([...original.records].reverse()))).status).toBe("passed")
  for (const mutation of [
    [{...original.records[0], tokens: -1}, ...original.records.slice(1)],
    [{...original.records[0], tokens: String(original.records[0]!.tokens)}, ...original.records.slice(1)],
    [original.records[1], ...original.records.slice(1)],
    [{...original.records[0], id: "invented"}, ...original.records.slice(1)],
    original.records.slice(1),
    [...original.records, {...original.records[0], id: "extra"}],
    [{...original.records[0], name: undefined}, ...original.records.slice(1)],
  ]) expect((await jsonRecordsMatchEvaluator.evaluate(input(mutation))).status).toBe("failed")
})

test("参考缺失或被同名输出篡改不能产生分数，输出缺失与无效JSON属于失败", async () => {
  const missingReference = input()
  missingReference.readArtifact = async () => null
  const missing = await jsonRecordsMatchEvaluator.evaluate(missingReference)
  expect(missing.status).toBe("skipped")
  expect(missing.observations).toHaveLength(0)
  const tampered = input()
  const read = tampered.readArtifact!
  tampered.readArtifact = async path => path === reference.asset.path ? Buffer.from('{"records":[]}') : read(path)
  expect((await jsonRecordsMatchEvaluator.evaluate(tampered)).status).toBe("skipped")
  const absent = input()
  absent.artifacts = []
  expect((await jsonRecordsMatchEvaluator.evaluate(absent)).status).toBe("failed")
  const invalid = input()
  invalid.readArtifact = async path => path === reference.asset.path ? reference.content : Buffer.from("{broken")
  expect((await jsonRecordsMatchEvaluator.evaluate(invalid)).status).toBe("failed")
})

test("无效参考唯一键或字段使评价待核实，不把损坏参考判为Agent失败", async () => {
  for (const records of [[original.records[0], original.records[0]], [{id: "x"}], []]) {
    const bytes = Buffer.from(JSON.stringify({records}))
    const row = input()
    row.task = {...hidden.task, attachments: [{...reference.asset, sha256: createHash("sha256").update(bytes).digest("hex")}]} 
    const read = row.readArtifact!
    row.readArtifact = async path => path === reference.asset.path ? bytes : read(path)
    expect((await jsonRecordsMatchEvaluator.evaluate(row)).status).toBe("skipped")
  }
})
