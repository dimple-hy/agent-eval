import {judgeAuditEvidence} from '../judge-audit'
import { inspectBrowser } from "../browser"
import { createHash } from "node:crypto"
import type { Evaluator, EvaluatorInput } from "@octoagent-eval/protocol"
import type { JudgeClient } from "../judge-client"
import { skipped } from "../helpers"
import type { JudgeCalibrationApproval } from "../calibration-files"

export interface VlmJudgeDeps {
  judge: JudgeClient
  loadRubric?: (ref: string) => string | null
  judgeCalibration?: JudgeCalibrationApproval
}

export function minimumJudgeRating(params: Record<string,unknown>): number | undefined {
  const value=params.minimumRating
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 5)) throw new Error("minimumRating 必须为0~5的有限数值")
  return value
}

async function buildEvidenceSummary(input: EvaluatorInput): Promise<string> {
  const parts: string[] = []
  parts.push(
    "产物清单:\n" +
      (input.artifacts.length > 0
        ? input.artifacts
            .map((a) => `- ${a.path} (${a.kind}, ${a.size}B, final=${a.isFinal})`)
            .join("\n")
        : "(无产物)"),
  )
  const entry = input.task.expected.entryFile
  if (entry && input.readArtifact) {
    const bytes = await input.readArtifact(entry)
    if (bytes) {
      const text = new TextDecoder().decode(bytes)
      parts.push(`入口文件 ${entry}(截断至 12000 字符):\n${text.slice(0, 12000)}`)
    }
  }
  return parts.join("\n\n")
}

/**
 * vlm-judge:主观维度辅助评分(结构化 JSON 输出,失败标记 skipped,不回退默认分)。
 * params: { rubric?: string(路径), rubricText?: string, minimumRating?: number(统一0~5量表) }
 */
export function createVlmJudgeEvaluator(deps: VlmJudgeDeps, screenshot = false): Evaluator {
  return {
    id: screenshot ? "screenshot-judge" : "vlm-judge",
    version: "1.3.0",
    async evaluate(input) {
      const params = input.criterion?.params ?? {}
      const metricId = input.criterion?.metricId ?? "Q03"
      const rubricRef = typeof params.rubric === "string" ? params.rubric : undefined
      const inline = typeof params.rubricText === "string" ? params.rubricText : undefined
      const rubric = inline ?? (rubricRef && deps.loadRubric ? deps.loadRubric(rubricRef) ?? undefined : undefined)
      const rubricHash=createHash("sha256").update(rubric??"").digest("hex")
      const approval=deps.judgeCalibration
      const calibration=approval?.judgeId===deps.judge.id && approval.rubricHashes.includes(rubricHash)
        ? {status:"approved",policyId:approval.policyId,auditSha256:approval.auditSha256,judgeId:deps.judge.id,rubricHash}
        : {status:"unverified"}

      try {
        const minimumRating=minimumJudgeRating(params)
        const images: Array<{url: string; label: string}> = []
        const imageEvidence: Array<{type: "file"; ref: string; content: unknown}> = []
        if (screenshot) {
          const captured: Array<{ref: string; bytes: Uint8Array}> = []
          const browser = await inspectBrowser({...input, saveEvidence: async (name, bytes, mime) => {
            const ref = input.saveEvidence ? await input.saveEvidence(name, bytes, mime) : name
            captured.push({ref, bytes})
            return ref
          }}, "render-check")
          if (browser.steps.some(step => !step.passed)) throw new Error("交互步骤失败")
          if (browser.errors.length) throw new Error(browser.errors.join("\n"))
          for (const image of captured) {
            images.push({url: "data:image/png;base64," + Buffer.from(image.bytes).toString("base64"), label: "候选页面截图"})
            imageEvidence.push({type: "file", ref: image.ref, content: {sha256: createHash("sha256").update(image.bytes).digest("hex")}})
          }
          if (typeof params.reference === "string") {
            const bytes = await input.readArtifact?.(params.reference)
            if (!bytes) throw new Error("参考图缺失 " + params.reference)
            images.unshift({url: "data:image/png;base64," + Buffer.from(bytes).toString("base64"), label: "参考截图"})
            imageEvidence.push({type: "file", ref: params.reference, content: {sha256: createHash("sha256").update(bytes).digest("hex")}})
          }
          if (!images.length) throw new Error("截图采集失败")
        }
        const output = await deps.judge.judge({
          images,
          task: input.task,
          evidenceSummary: await buildEvidenceSummary(input),
          rubric,
        })
        if (!Number.isFinite(output.rating) || !Number.isFinite(output.ratingMax) || output.ratingMax <= 0 || output.rating < 0 || output.rating > output.ratingMax) {
          throw new Error("Judge评分或量表无效")
        }
        const normalizedRating=5*output.rating/output.ratingMax
        const passed=minimumRating===undefined || normalizedRating>=minimumRating
        return {
          observations: [
            { metricId, rawValue: output.rating, scale: { kind: "rating", ratingMax: output.ratingMax } },
          ],
          evidence: [
            ...await judgeAuditEvidence(output,input.saveEvidence),
            ...imageEvidence,
            {
              type: "reason",
              ref: `judge:${deps.judge.id}`,
              content: {
                rationale: output.rationale,
                issues: output.issues,
                confidence: output.confidence,
                rubricRef,
                rubricHash,
                judgeModel: deps.judge.id,
                calibration,
                decision:{minimumRating:minimumRating??null,normalizedRating,scale:"0-5",passed},
              },
            },
          ],
          status: passed ? "passed" : "failed",
        }
      } catch (err) {
        const result=skipped(`AI Judge 不可用或输出解析失败: ${String(err)}`)
        result.evidence.push(...await judgeAuditEvidence(err,input.saveEvidence))
        return result
      }
    },
  }
}
