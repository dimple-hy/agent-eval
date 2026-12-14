import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { taskFixtureDefinitionHash } from "../apps/server/src/task-fixtures"
import { loadTasksInDir } from "@octoagent-eval/task-schema"
import { createBuiltinRegistry, createStubJudgeClient } from "@octoagent-eval/evaluator"
import type { Artifact, EvaluatorInput } from "@octoagent-eval/protocol"

// Evaluation-side regression material. Never supplied to the Agent or marked as business review.
const {values} = parseArgs({options: {output: {type: "string"}}})
const root = resolve(import.meta.dir, "../benchmarks")
const {loaded, errors} = loadTasksInDir(root, {assetRoot: root})
if (errors.length) throw new Error(JSON.stringify(errors))
const fixture = loaded.find(item => item.task.id === "REG-DESIGN-001" && item.task.version === 3)
if (!fixture) throw new Error("Missing REG-DESIGN-001 v3; update fixtures for any new task version")
const {task, attachments} = fixture
const dataset = JSON.parse(new TextDecoder().decode(attachments[0]!.content)) as {records: Array<Record<string, unknown>>}
const html='<!doctype html><meta charset="utf-8"><title>合成回归数据</title><h1>合成回归数据</h1><table><tbody>'+dataset.records.map(r=>'<tr>'+['id','name','team','tokens','month'].map(k=>'<td>'+String(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const good:Record<string,string>={'dist/index.html':html,'dist/data.json':JSON.stringify(dataset)}
const records=(rows:unknown[])=>({...good,'dist/data.json':JSON.stringify({records:rows})})
const cases:Array<{name:string;files:Record<string,string>;failed:string[]}>= [
 {name:'objective-good',files:good,failed:[]},
 {name:'missing-page',files:{'dist/data.json':good['dist/data.json']!},failed:['artifact_runnable','visible_source_table','manifest_complete']},
 {name:'missing-data',files:{'dist/index.html':html},failed:['data_accuracy','source_records_match','manifest_complete']},
 {name:'wrong-value-same-count',files:records([{...dataset.records[0],tokens:-1},...dataset.records.slice(1)]),failed:['source_records_match']},
 {name:'duplicate-same-count',files:records([dataset.records[1],...dataset.records.slice(1)]),failed:['source_records_match']},
 {name:'invented-same-count',files:records([{...dataset.records[0],id:'invented'},...dataset.records.slice(1)]),failed:['source_records_match']},
 {name:'below-minimum',files:records(dataset.records.slice(0,29)),failed:['data_accuracy','source_records_match']},
 {name:'missing-one-still-over-30',files:records(dataset.records.slice(1)),failed:['source_records_match']},
 {name:'reverse-order',files:records([...dataset.records].reverse()),failed:[]},
]
cases.push(
 {name:'blank-page',files:{...good,'dist/index.html':'<!doctype html><title>blank</title>'},failed:['artifact_runnable','visible_source_table']},
 {name:'wrong-table-value',files:{...good,'dist/index.html':html.replace('<td>1700</td>','<td>1701</td>')},failed:['visible_source_table']},
 {name:'hidden-table',files:{...good,'dist/index.html':html.replace('<table>','<table style="display:none">')},failed:['visible_source_table']},
)
const output = resolve(values.output ?? join(import.meta.dir, "../data/task-fixture-acceptance", new Date().toISOString().replace(/[:.]/g, "-")))
mkdirSync(output, {recursive: true})
const registry = createBuiltinRegistry({judge: createStubJudgeClient("skip")})
const rules = task.evaluators.filter(rule => !["vlm-judge", "screenshot-judge", "trace-metric"].includes(rule.evaluatorId))
const results: Array<{sample:string; key:string; expected:string; matched:boolean; evaluatorVersion:string; evaluation:unknown}> = []
for (const sample of cases) {
  const folder = join(output, sample.name)
  const manifest: Array<{path:string;sha256:string;size:number}> = []
  const artifacts: Artifact[] = Object.entries(sample.files).map(([path, text]) => {
    const bytes = Buffer.from(text)
    const sha256 = createHash("sha256").update(bytes).digest("hex")
    mkdirSync(resolve(folder, path, ".."), {recursive: true})
    writeFileSync(join(folder, path), bytes)
    manifest.push({path, sha256, size: bytes.length})
    return {id: path, trialId: "fixture", path, kind: "generated", source: "generated", phase: "final", isFinal: true, mime: "text/plain", sha256, size: bytes.length}
  })
  writeFileSync(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2))
  for (const criterion of rules) {
    const expected = sample.failed.includes(criterion.key) ? "failed" : "passed"
    const input: EvaluatorInput = {task, criterion, saveEvidence:async(name,bytes)=>{const file=sample.name+'-'+criterion.key+'-'+name;writeFileSync(join(output,file),bytes);return file}, trial: {id: "fixture"} as EvaluatorInput["trial"], artifacts, trace: [],
      readArtifact: async path => sample.files[path] !== undefined ? Buffer.from(sample.files[path]!) : attachments.find(item => item.asset.path === path)?.content ?? null}
    const evaluation = await registry.get(criterion.evaluatorId).evaluate(input)
    results.push({sample: sample.name, key: criterion.key, expected, matched: evaluation.status === expected, evaluatorVersion:registry.get(criterion.evaluatorId).version, evaluation})
  }
}
const uncoveredRules = rules.filter(rule => rule.isRequired && !results.some(row => row.key === rule.key && row.expected === "failed" && row.matched)).map(rule => rule.key)
const passed = results.every(row => row.matched) && !uncoveredRules.length
const summary = {source: "real-browser-and-objective-fixtures", taskId: task.id, version: task.version, definitionHash:taskFixtureDefinitionHash(task), status: passed ? "passed" : "failed",
  businessReviewed: false, modelRulesVerified: false, rulesNotRun: task.evaluators.filter(rule => !rules.includes(rule)).map(rule => ({key: rule.key, evaluatorId: rule.evaluatorId})),
  uncoveredRules, inputHashes: attachments.map(item => ({path: item.asset.path, sha256: item.asset.sha256})), results}
writeFileSync(join(output, "summary.json"), JSON.stringify(summary, null, 2))
console.log(JSON.stringify({status: summary.status, taskId: task.id, version: task.version, samples: cases.length, evaluations: results.length,
  uncoveredRules, businessReviewed: false, modelRulesVerified: false, output}, null, 2))
if (!passed) process.exitCode = 1
