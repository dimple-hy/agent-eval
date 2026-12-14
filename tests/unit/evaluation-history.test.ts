import { expect, test } from "bun:test"
import { EvalDB } from "../../apps/server/src/db"
import { SqliteQueue } from "../../apps/server/src/queue"
import { createEvaluationPorts } from "../../apps/server/src/ports"
import { ArtifactStore } from "../../apps/server/src/storage"
import { computeTrialScore, DEFAULT_SCORING_PROFILE } from "@octoagent-eval/scoring"
import type { AcceptanceCriterion, CriterionEvaluation, TaskVersion } from "@octoagent-eval/protocol"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

test("任务版本冻结、评价原子发布、硬性失败、复评历史与租约恢复", async () => {
  const dir = mkdtempSync(join(tmpdir(), "eval-history-"))
  const db = new EvalDB({path: ":memory:"})
  try {
    const queue = new SqliteQueue(db)
    const ports = createEvaluationPorts({db, queue, store: new ArtifactStore(dir)})
    const rule: AcceptanceCriterion = {key: "deliver", name: "交付", evaluatorId: "file-check", weight: 1, isRequired: true, metricId: "Q02", params: {}}
    const task: TaskVersion = {id: "t", version: 1, name: "test", module: "design", difficulty: "L2", critical: false, prompt: "test",
      execution: {mode: "api", repeat: 1, timeoutSeconds: 10, maxInfraRetries: 0, interaction: "single-turn"},
      budget: {tokens: 100, targetDurationSeconds: 1}, expected: {requiredOutputs: []}, attachments: [], evaluators: [rule], scoring: {profile: "default-v1", passScore: 70, evidenceCoverageRequired: true}}
    db.insertTaskVersion(task, [], [rule], "dev")
    db.insertExperiment({id: "e", name: "exp", type: "single", taskVersionIds: ["t"], repeatCount: 1, budget: {}, scoringProfileId: "default-v1", passScore: 70, evidenceCoverageRequired: true, variants: []})
    db.insertTaskVersion({...task, version: 2}, [], [rule], "dev")
    expect(db.getExperiment("e")?.taskVersions?.t).toBe(1)
    db.insertTrial({id: "t1", experimentId: "e", variantId: "v", taskVersionId: "t", taskVersion: 1, repeatIndex: 1, expectedConfig: {}})
    db.updateTrial("t1", {status: "done", configCheck: "ok"})
    const record: CriterionEvaluation = {key: rule.key, required: true, evaluation: {id: "ev", trialId: "t1", evaluatorId: rule.evaluatorId, evaluatorVersion: "1", status: "failed"},
      observations: [{trialId: "t1", evaluationId: "ev", metricId: "Q02", rawValue: true}], evidence: []}
    const summary = computeTrialScore("t1", record.observations, DEFAULT_SCORING_PROFILE)
    await ports.publishEvaluation("t1", [record], summary)
    record.evaluation.status = "passed"
    await ports.publishEvaluation("t1", [record], summary)
    const rows = db.db.query("SELECT json_extract(report_json,'$.verdict') AS verdict FROM evaluation_runs ORDER BY rowid").all()
    expect(rows).toEqual([{verdict: "failed"}, {verdict: "passed"}])
    await expect(ports.publishEvaluation("t1", [record, record], summary)).rejects.toThrow()
    expect(db.db.query("SELECT count(*) AS n FROM evaluation_runs").get()).toEqual({n: 2})
    const job = queue.enqueueSync("evaluate", {trialId: "t1"})
    const claimed = await queue.claim("evaluate")
    db.db.query("UPDATE jobs SET updated_at=0 WHERE id=?").run(job.id)
    queue.recoverExpired()
    expect((await queue.claim("evaluate"))?.attempts).toBe(2)
    await expect(queue.runClaimed(claimed!, async () => queue.write(() => { throw new Error("unexpected") }))).rejects.toThrow("租约")
  } finally {
    db.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
