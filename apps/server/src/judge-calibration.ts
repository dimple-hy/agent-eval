import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { z } from "zod"
import { auditCalibration, calibrationSchema, verifyCalibrationFiles, type JudgeCalibrationApproval } from "@octoagent-eval/evaluator"

const digest=z.string().regex(/^[a-f0-9]{64}$/)
const policySchema=z.object({schemaVersion:z.literal(1),id:z.string().min(1),judgeId:z.string().min(1),rubricHashes:z.array(digest).min(1),
  auditReport:z.object({path:z.string().min(1),sha256:digest}),
  review:z.object({reviewer:z.string().min(1),reviewerType:z.literal("human"),decision:z.literal("approved"),reason:z.string().min(1),at:z.number().int().positive()})})

/** Invalid or absent policy leaves model observations provisional. No policy is generated or approved here. */
export function loadJudgeCalibration(path: string | undefined): {approval?:JudgeCalibrationApproval;issue?:string} {
  if(!path)return {issue:"未配置已批准的Judge校准策略"}
  try {
    const policy=policySchema.parse(JSON.parse(readFileSync(path,"utf8")))
    const auditPath=resolve(dirname(path),policy.auditReport.path)
    const auditBytes=readFileSync(auditPath)
    if(createHash("sha256").update(auditBytes).digest("hex")!==policy.auditReport.sha256) return {issue:"校准审计报告哈希不符"}
    const audit=JSON.parse(auditBytes.toString("utf8")) as Record<string,unknown>
    if(audit.status!=="ready-for-business-review" || audit.source!=="real-judge" || audit.eligibleEvidence!==true || audit.meetsPilotTargets!==true ||
      audit.model!==policy.judgeId || typeof audit.inputManifestPath!=="string" || typeof audit.inputSha256!=="string") return {issue:"校准审计报告尚未满足准入要求"}
    const manifestPath=resolve(dirname(auditPath),audit.inputManifestPath)
    const manifestBytes=readFileSync(manifestPath)
    if(createHash("sha256").update(manifestBytes).digest("hex")!==audit.inputSha256)return {issue:"校准材料manifest哈希不符"}
    const manifest=calibrationSchema.parse(JSON.parse(manifestBytes.toString("utf8")))
    if(manifest.model!==policy.judgeId || !auditCalibration(manifest).meetsPilotTargets || verifyCalibrationFiles(manifest,dirname(manifestPath)).length) return {issue:"原始校准材料不完整或已变化"}
    for(const hash of policy.rubricHashes) {
      // Each approved rubric needs its own held-out evidence; broad approval cannot borrow other rubric cases.
      const subset={...manifest,cases:manifest.cases.filter(row=>row.rubric.sha256===hash)}
      if(!subset.cases.length || !auditCalibration(subset).meetsPilotTargets) return {issue:"批准的Rubric缺少独立校准与验证证据"}
    }
    return {approval:{policyId:policy.id,judgeId:policy.judgeId,rubricHashes:policy.rubricHashes,auditSha256:policy.auditReport.sha256}}
  } catch {return {issue:"Judge校准策略或原始材料不可读取/无效"}}
}
