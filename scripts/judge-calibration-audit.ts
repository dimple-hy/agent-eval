import { createHash } from "node:crypto"
import { readFileSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, resolve, relative } from "node:path"
import { parseArgs } from "node:util"
import { auditCalibration, calibrationSchema, verifyCalibrationFiles } from "@octoagent-eval/evaluator"

export function calibrationAuditMain(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {input: {type: "string"}, output: {type: "string"}, help: {type: "boolean"}}})
  if (values.help || !values.input || !values.output) {
    console.log("bun run judge:calibration-audit --input MANIFEST.json --output REPORT.json\nAudits existing human labels and three real Judge responses per case; makes no model calls. See docs/long-running/JUDGE_CALIBRATION.md.")
    return values.help ? 0 : 2
  }
  const inputFile = resolve(values.input), outputFile = resolve(values.output), root = dirname(inputFile)
  if (inputFile === outputFile) throw new Error("Report must not overwrite input manifest")
  const manifestBytes = readFileSync(inputFile)
  const manifest = calibrationSchema.parse(JSON.parse(manifestBytes.toString("utf8")))
  const evidencePaths = manifest.cases.flatMap(row => [row.rubric, ...row.images, ...row.runs.map(run => run.response)])
  if (evidencePaths.some(item => resolve(root, item.path) === outputFile)) throw new Error("Report must not overwrite evidence")
  const report = auditCalibration(manifest)
  const fileIssues = verifyCalibrationFiles(manifest,root)
  report.issues.push(...fileIssues)
  report.eligibleEvidence &&= fileIssues.length === 0
  report.meetsPilotTargets &&= fileIssues.length === 0
  const status = report.meetsPilotTargets ? "ready-for-business-review" : "not-ready"
  mkdirSync(dirname(outputFile), {recursive: true})
  writeFileSync(outputFile, JSON.stringify({schemaVersion: 1, status, auditedAt: new Date().toISOString(),
    inputManifestPath:relative(dirname(outputFile),inputFile),inputSha256: createHash("sha256").update(manifestBytes).digest("hex"), ...report}, null, 2))
  console.log(JSON.stringify({status, eligibleEvidence: report.eligibleEvidence, issues: report.issues,
    validation: report.validation, output: outputFile}, null, 2))
  return report.meetsPilotTargets ? 0 : 1
}

if (import.meta.main) process.exitCode = calibrationAuditMain()
