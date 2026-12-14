import { createBuiltinRegistry, createStubJudgeClient, probeBrowser, browserParamsSchema } from "@octoagent-eval/evaluator"
import type { EvaluatorInput } from "@octoagent-eval/protocol"
import { parseTaskYaml } from "@octoagent-eval/task-schema"
import { readFileSync, mkdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { createHash } from "node:crypto"
import { parseArgs } from "node:util"
import { Script } from "node:vm"
import { browserFixtures } from "./browser-fixtures"
import { taskFixtureDefinitionHash } from "../apps/server/src/task-fixtures"

const {values} = parseArgs({options: {"validate-only": {type: "boolean"}, output: {type: "string"}}})
const registry = createBuiltinRegistry({judge: createStubJudgeClient("skip")})
const cases = browserFixtures.map(fixture => {
  for (const html of [fixture.good, fixture.bad, fixture.badTheme, fixture.badResponsive]) {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
    if (!script) throw new Error("样例缺少脚本 " + fixture.file)
    new Script(script)
  }
  const parsed = parseTaskYaml(readFileSync(resolve(import.meta.dir, `../benchmarks/dev/${fixture.file}.yaml`), "utf8"))
  if (!parsed.task) throw new Error(JSON.stringify(parsed.errors))
  const task = parsed.task
  for (const rule of task.evaluators) browserParamsSchema.parse(rule.params)
  return {fixture, task}
})
if (values["validate-only"]) {
  console.log(JSON.stringify({status: "definitions-valid", tasks: cases.length, browserExecuted: false}))
} else {
  const output = resolve(values.output ?? join(import.meta.dir, "../data/browser-acceptance", new Date().toISOString().replace(/[:.]/g, "-")))
  mkdirSync(output, {recursive: true})
  const available = await probeBrowser(process.env.EVAL_CHROMIUM_PATH)
  const summary = {startedAt: new Date().toISOString(), browserAvailable: available.ok, status: "blocked", results: [] as unknown[]}
  let passed = available.ok
  for (const {fixture, task} of cases) {
    const result = {taskId: task.id, version: task.version, definitionHash: taskFixtureDefinitionHash(task), defect: fixture.defect, status: available.ok ? "running" : "blocked", samples: [] as unknown[]}
    if (available.ok) {
      let accepted = true
      for (const [sample, html] of [["good", fixture.good], ["bad", fixture.bad], ["theme-bad", fixture.badTheme], ["responsive-bad", fixture.badResponsive], ["missing", ""]] as const) {
        writeFileSync(join(output, `${task.id}-${sample}.html`), html)
        for (const criterion of task.evaluators) {
          const expected = sample === "good" ? "passed" : sample === "missing" || sample === "bad" && criterion.key === "interaction" || sample === "theme-bad" && criterion.key === "theme" || sample === "responsive-bad" && criterion.key === "responsive" ? "failed" : "passed"
          const input: EvaluatorInput = {task, criterion, trial: {id: "browser-acceptance"} as EvaluatorInput["trial"], artifacts: [], trace: [],
            readArtifact: async path => html && path === "index.html" ? Buffer.from(html) : null,
            saveEvidence: async (name, bytes) => {
              const file = `${task.id}-${sample}-${criterion.key}-${name}`
              writeFileSync(join(output, file), bytes)
              return file
            }}
          const evaluation = await registry.get(criterion.evaluatorId).evaluate(input)
          const ok = evaluation.status === expected
          accepted &&= ok
          result.samples.push({sample, key: criterion.key, expected, matched: ok, evaluatorVersion:registry.get(criterion.evaluatorId).version, sha256: createHash("sha256").update(html).digest("hex"), evaluation})
        }
      }
      result.status = accepted ? "passed" : "failed"
      passed &&= accepted
    }
    summary.results.push(result)
    console.log(`${task.id}@${task.version}: ${result.status}`)
  }
  summary.status = !available.ok ? "blocked" : passed ? "passed" : "failed"
  writeFileSync(join(output, "summary.json"), JSON.stringify(summary, null, 2))
  console.log(`Evidence: ${join(output, "summary.json")}`)
  if (!passed) process.exitCode = 1
}
