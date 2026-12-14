import { loadTasksInDir, parseTaskYaml } from "@octoagent-eval/task-schema"
import { browserFixtures } from "./browser-fixtures"
import { resolve, basename, relative } from "node:path"
import { readFileSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { createHash } from "node:crypto"
import { taskFixtureDefinitionHash } from "../apps/server/src/task-fixtures"

const {values} = parseArgs({options: {"browser-evidence": {type: "string"}, "task-fixture-evidence": {type: "string",multiple:true}}})
const browserEvidence = values["browser-evidence"] ? resolve(values["browser-evidence"]) : undefined
const verified = new Set<string>()
if (browserEvidence) {
  const summary = JSON.parse(readFileSync(browserEvidence, "utf8"))
  if (summary.status !== "passed" || summary.browserAvailable !== true) throw new Error("Browser acceptance did not pass")
}

const root = resolve(import.meta.dir, "../benchmarks")
const provenance = JSON.parse(readFileSync(resolve(root, "PROVENANCE.json"), "utf8")) as {
  entries: Array<{taskId:string;version:number;classification:string;family:string;publicationStatus:string}>
}
const {loaded, errors} = loadTasksInDir(root, {assetRoot: root})
if (errors.length) throw new Error(JSON.stringify(errors))
const objectiveEvidencePaths = (values["task-fixture-evidence"]??[]).map(path=>resolve(path))
const objectiveNotes:string[]=[],objectiveVerified=new Set<string>()
for (const objectiveEvidence of objectiveEvidencePaths) {
  const summary = JSON.parse(readFileSync(objectiveEvidence, "utf8"))
  const task = loaded.find(item => item.task.id === summary.taskId && item.task.version === summary.version)?.task
  if (!task || summary.definitionHash !== taskFixtureDefinitionHash(task) || summary.source !== "offline-objective-fixtures" || summary.status !== "passed" || summary.uncoveredRules?.length !== 0 || !summary.results?.length) throw new Error("Invalid or stale objective fixture evidence")
  for (const asset of task.attachments) {
    if (!summary.inputHashes?.some((item: {path:string;sha256:string}) => item.path === asset.path && item.sha256 === asset.sha256)) throw new Error("Objective input hash mismatch")
  }
  for (const rule of task.evaluators.filter(rule => !["vlm-judge", "screenshot-judge", "trace-metric"].includes(rule.evaluatorId))) {
    const rows = summary.results.filter((row: {key:string}) => row.key === rule.key)
    if (!rows.some((row: {sample:string;expected:string}) => row.sample === "objective-good" && row.expected === "passed") ||
      rule.isRequired && !rows.some((row: {expected:string}) => row.expected === "failed")) throw new Error("Objective rule coverage missing: " + rule.key)
  }
  if (!summary.results.every((row: {matched:boolean;expected:string;evaluation:{status:string}}) => row.matched === true && row.evaluation?.status === row.expected)) throw new Error("Objective fixture result mismatch")
  objectiveVerified.add(task.id)
  objectiveNotes.push(`客观样例证据：${task.id}@${task.version}，${summary.results.length}条评价；\`${relative(resolve(import.meta.dir, ".."), objectiveEvidence)}\`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。`)
}
const counts = (values: string[]) => Object.fromEntries([...new Set(values)].sort().map(key => [key, values.filter(value => value === key).length]))
const fixtures = new Set(browserFixtures.map(item => item.file + ".yaml"))
if (browserEvidence) {
  const summary = JSON.parse(readFileSync(browserEvidence, "utf8"))
  for (const {task, sourcePath} of loaded) {
    const fixture = browserFixtures.find(item => item.file + ".yaml" === basename(sourcePath))
    if (!fixture) continue
    const result = summary.results.find((item: {taskId:string;version:number}) => item.taskId === task.id && item.version === task.version)
    // The browser CLI parses the YAML directly; folder-derived taskSetId is not part of its input.
    const browserDefinition=parseTaskYaml(readFileSync(sourcePath,"utf8")).task
    if (!result || !browserDefinition || result.status !== "passed" || result.definitionHash !== taskFixtureDefinitionHash(browserDefinition)) throw new Error("Missing current browser result or stale definition: " + task.id)
    for (const [sample, html] of [["good", fixture.good], ["bad", fixture.bad], ["theme-bad", fixture.badTheme], ["responsive-bad", fixture.badResponsive], ["missing", ""]] as const) {
      for (const rule of task.evaluators) {
        const expected = sample === "good" ? "passed" : sample === "missing" || sample === "bad" && rule.key === "interaction" || sample === "theme-bad" && rule.key === "theme" || sample === "responsive-bad" && rule.key === "responsive" ? "failed" : "passed"
        const row = result.samples.find((item: {sample:string;key:string}) => item.sample === sample && item.key === rule.key)
        if (!row || row.matched !== true || row.expected !== expected || row.evaluation?.status !== expected || row.sha256 !== createHash("sha256").update(html).digest("hex")) {
          throw new Error(`Browser evidence mismatch: ${task.id}/${sample}/${rule.key}`)
        }
      }
    }
    verified.add(task.id)
  }
}
const report = {
  independentTasks: new Set(loaded.map(item => item.task.id)).size,
  definitions: loaded.length,
  sets: counts(loaded.map(item => item.task.taskSetId ?? "unknown")),
  modules: counts(loaded.map(item => item.task.module)),
  difficulty: counts(loaded.map(item => item.task.difficulty)),
  coverageDeclarations: {
    declared: loaded.filter(item=>item.task.coverage).length,
    missing: loaded.filter(item=>!item.task.coverage).map(item=>({id:item.task.id,version:item.task.version})),
    capabilities: counts(loaded.flatMap(item=>item.task.coverage?[item.task.coverage.primaryCapability]:[])),
    frameworks: counts(loaded.flatMap(item=>item.task.coverage?[item.task.coverage.framework]:[])),
    languages: counts(loaded.flatMap(item=>item.task.coverage?[item.task.coverage.language]:[])),
    families: counts(loaded.flatMap(item=>item.task.coverage?[item.task.coverage.family]:[])),
    sources: counts(loaded.flatMap(item=>item.task.coverage?[item.task.coverage.sourceId]:[])),
  },
  reviewed: null, published: null,
}
const date = new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Shanghai"}).format(new Date())
const lines = ["# Benchmark 定义与覆盖审计", "", `日期：${date}（Asia/Shanghai）。由 \`bun run benchmarks:audit\` 从当前 YAML 重建。`, "",
  "本表只审计仓库定义。审核数与发布数须读取目标数据库，不能用定义数代替；本次未审核、未发布任何任务。外部来源版本、许可及页面家族证据仍待补齐。", "",
  `独立任务：${report.independentTasks}；定义：${report.definitions}；集合：${JSON.stringify(report.sets)}；业务：${JSON.stringify(report.modules)}；难度：${JSON.stringify(report.difficulty)}。`, "",
  "上述独立数量只按任务ID去重，不证明语义家族独立。来源与家族材料只对PROVENANCE.json明确列出的版本成立，其余仍待审查。", "",
  "| 任务 ID | 版本 | 集合 | 业务 | 难度 | 评价器 | 关键规则数 | 正反例材料 |", "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ...loaded.map(({task, sourcePath}) => `| ${task.id} | ${task.version} | ${task.taskSetId} | ${task.module} | ${task.difficulty} | ${[...new Set(task.evaluators.map(rule => rule.evaluatorId))].join('、')} | ${task.evaluators.filter(rule => rule.isRequired).length} | ${verified.has(task.id) ? "真实Chrome正反例及缺失产物通过" : objectiveVerified.has(task.id) ? "客观正反例已核对" : fixtures.has(basename(sourcePath)) ? "已准备，未提供实测证据" : "待补齐逐规则材料"} |`), "",
  ...(browserEvidence ? [`浏览器证据：\`${relative(resolve(import.meta.dir, ".."), browserEvidence)}\`；已核对${verified.size}题版本、样例SHA-256和逐规则预期。此证据不代替业务审核。`, ""] : []),
  "## 版本化覆盖声明", "",
  `完整声明${report.coverageDeclarations.declared}/${report.definitions}个定义；未声明版本${report.coverageDeclarations.missing.map(t=>t.id+'@'+t.version).join('、')}。缺失不自动从名称或外围来源推断。`, "",
  `能力：${JSON.stringify(report.coverageDeclarations.capabilities)}；框架：${JSON.stringify(report.coverageDeclarations.frameworks)}；语言：${JSON.stringify(report.coverageDeclarations.languages)}；家族：${JSON.stringify(report.coverageDeclarations.families)}；来源：${JSON.stringify(report.coverageDeclarations.sources)}。这些是作者声明，不是已审核或真实执行配置。`, "",
  "## 来源与家族材料", "",
  ...provenance.entries.map(entry => `- ${entry.taskId}@${entry.version}：${entry.classification}；family=${entry.family}；manifest声明状态=${entry.publicationStatus}（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。`), "",
  "HIDDEN-INSIGHT-001 v1曾复用dev的32条输入且要求至少50条输出。v2改为独立64条合成输入并逐记录比较。客观样例脚本为scripts/task-fixture-smoke.ts；Judge和业务审核未完成，不计为发布。", "",
  ...objectiveNotes.flatMap(note=>[note, ""]),
  "八道交互题 v3 保留v2交互验收，并增加公开蓝白样式契约；提供交互、样式、水平溢出三类独立缺陷与缺失产物。新版本不覆盖数据库中的旧版本或实验快照。正反例材料位于 scripts/browser-fixtures.ts，仅供评价侧使用。", "",
  "剩余工作：未提供证据的任务正反例、其余任务逐规则缺陷样例、来源许可与家族隔离检查、业务人员审核发布、扩充到120道经审核独立任务。当前审核与发布数量均未核实。", ""]
const output = resolve(import.meta.dir, "../docs/long-running/BENCHMARK_AUDIT.md")
writeFileSync(output, lines.join("\n"))
console.log(JSON.stringify({...report, output}, null, 2))
