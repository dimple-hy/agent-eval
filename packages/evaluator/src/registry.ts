import {releaseChangeEvaluator} from './evaluators/release-change'
import {subscriptionProrationEvaluator} from './evaluators/subscription-proration'
import {tieredBillingEvaluator} from './evaluators/tiered-billing'
import {quotaAllocationEvaluator} from './evaluators/quota-allocation'
import {businessSlaEvaluator} from './evaluators/business-sla'
import {teamTokenSummaryEvaluator} from './evaluators/team-token-summary'
import {runtimeConfigEvaluator} from './evaluators/runtime-config'
import {dependencyScheduleEvaluator} from './evaluators/dependency-schedule'
import {timesheetUnionEvaluator} from './evaluators/timesheet-union'
import {inventoryReplenishmentEvaluator} from './evaluators/inventory-replenishment'
import { visualCompareEvaluator } from "./evaluators/visual-compare"
import { createBrowserEvaluator } from "./browser"
import type { EvaluationResult, Evaluator, EvaluatorInput } from "@octoagent-eval/protocol"
import type { JudgeClient } from "./judge-client"
import { artifactManifestEvaluator } from "./evaluators/artifact-manifest"
import { fileCheckEvaluator } from "./evaluators/file-check"
import { jsonAssertEvaluator } from "./evaluators/json-assert"
import { jsonRecordsMatchEvaluator } from "./evaluators/json-records-match"
import { tokenCleaningEvaluator } from "./evaluators/token-cleaning"
import { invoiceReconciliationEvaluator } from "./evaluators/invoice-reconciliation"
import { textAssertEvaluator } from "./evaluators/text-assert"
import { traceMetricEvaluator } from "./evaluators/trace-metric"
import { createVlmJudgeEvaluator } from "./evaluators/vlm-judge"
import type { JudgeCalibrationApproval } from "./calibration-files"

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
  browserExecutablePath?: string
  loadRubric?: (ref: string) => string | null
  judgeCalibration?: JudgeCalibrationApproval
}

export function createBuiltinRegistry(opts: BuiltinRegistryOptions): EvaluatorRegistry {
  const registry = new EvaluatorRegistry()
  registry.register(fileCheckEvaluator)
  registry.register(jsonAssertEvaluator)
  registry.register(jsonRecordsMatchEvaluator)
  registry.register(tokenCleaningEvaluator)
  registry.register(teamTokenSummaryEvaluator)
  registry.register(subscriptionProrationEvaluator)
  registry.register(tieredBillingEvaluator)
  registry.register(quotaAllocationEvaluator)
  registry.register(businessSlaEvaluator)
  registry.register(invoiceReconciliationEvaluator)
  registry.register(inventoryReplenishmentEvaluator)
  registry.register(timesheetUnionEvaluator)
  registry.register(dependencyScheduleEvaluator)
  registry.register(runtimeConfigEvaluator)
  registry.register(releaseChangeEvaluator)
  registry.register(textAssertEvaluator)
  registry.register(artifactManifestEvaluator)
  registry.register(traceMetricEvaluator)
  registry.register(createVlmJudgeEvaluator({ judge: opts.judge, loadRubric: opts.loadRubric, judgeCalibration:opts.judgeCalibration }))
  for (const id of ["render-check", "css-variable-check", "browser-assert", "responsive-check", "accessibility-check", "design-system-check"]) registry.register(createBrowserEvaluator(id))
  registry.register(createVlmJudgeEvaluator({judge: opts.judge, loadRubric: opts.loadRubric, judgeCalibration:opts.judgeCalibration}, true))
  registry.register(visualCompareEvaluator)
  if (opts.browserExecutablePath) {
    for (const evaluator of registry.list().map(item => registry.get(item.id))) {
      const evaluate=evaluator.evaluate.bind(evaluator)
      evaluator.evaluate=input => evaluate({...input,browserExecutablePath:opts.browserExecutablePath})
    }
  }
  return registry
}
