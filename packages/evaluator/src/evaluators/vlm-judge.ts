import type { Evaluator, EvaluatorInput } from "@octoagent-eval/protocol"
import type { JudgeClient } from "../judge-client"
import { skipped } from "../helpers"

export interface VlmJudgeDeps {
  judge: JudgeClient
  loadRubric?: (ref: string) => string | null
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
 * params: { rubric?: string(路径), rubricText?: string }
 */
export function createVlmJudgeEvaluator(deps: VlmJudgeDeps): Evaluator {
  return {
    id: "vlm-judge",
    version: "1.0.0",
    async evaluate(input) {
      const params = input.criterion?.params ?? {}
      const metricId = input.criterion?.metricId ?? "Q03"
      const rubricRef = typeof params.rubric === "string" ? params.rubric : undefined
      const inline = typeof params.rubricText === "string" ? params.rubricText : undefined
      const rubric = inline ?? (rubricRef && deps.loadRubric ? deps.loadRubric(rubricRef) ?? undefined : undefined)

      try {
        const output = await deps.judge.judge({
          task: input.task,
          evidenceSummary: await buildEvidenceSummary(input),
          rubric,
        })
        return {
          observations: [
            { metricId, rawValue: output.rating, scale: { kind: "rating", ratingMax: output.ratingMax } },
          ],
          evidence: [
            {
              type: "reason",
              ref: `judge:${deps.judge.id}`,
              content: {
                rationale: output.rationale,
                issues: output.issues,
                confidence: output.confidence,
                rubricRef,
                judgeModel: deps.judge.id,
              },
            },
          ],
          status: "passed",
        }
      } catch (err) {
        return skipped(`AI Judge 不可用或输出解析失败: ${String(err)}`)
      }
    },
  }
}
