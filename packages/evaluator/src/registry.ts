import type { EvaluationResult, Evaluator, EvaluatorInput } from "@octoagent-eval/protocol"
import type { JudgeClient } from "./judge-client"
import { artifactManifestEvaluator } from "./evaluators/artifact-manifest"
import { fileCheckEvaluator } from "./evaluators/file-check"
import { jsonAssertEvaluator } from "./evaluators/json-assert"
import { textAssertEvaluator } from "./evaluators/text-assert"
import { traceMetricEvaluator } from "./evaluators/trace-metric"
import { createVlmJudgeEvaluator } from "./evaluators/vlm-judge"

export class EvaluatorRegistry {
  private readonly map = new Map<string, Evaluator>()

  register(evaluator: Evaluator): void {
    if (this.map.has(evaluator.id)) throw new Error(`评价器已注册: ${evaluator.id}`)
    this.map.set(evaluator.id, evaluator)
  }

  get(id: string): Evaluator {
    const e = this.map.get(id)
    if (!e) throw new Error(`未知评价器: ${id}`)
    return e
  }

  tryGet(id: string): Evaluator | undefined {
    return this.map.get(id)
  }

  list(): Array<{ id: string; version: string }> {
    return [...this.map.values()].map((e) => ({ id: e.id, version: e.version }))
  }

  async run(id: string, input: EvaluatorInput): Promise<EvaluationResult> {
    return this.get(id).evaluate(input)
  }
}

export interface BuiltinRegistryOptions {
  judge: JudgeClient
  loadRubric?: (ref: string) => string | null
}

export function createBuiltinRegistry(opts: BuiltinRegistryOptions): EvaluatorRegistry {
  const registry = new EvaluatorRegistry()
  registry.register(fileCheckEvaluator)
  registry.register(jsonAssertEvaluator)
  registry.register(textAssertEvaluator)
  registry.register(artifactManifestEvaluator)
  registry.register(traceMetricEvaluator)
  registry.register(createVlmJudgeEvaluator({ judge: opts.judge, loadRubric: opts.loadRubric }))
  return registry
}
