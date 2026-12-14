import { join } from "node:path"
import type { ServerConfig } from "./config"
export type { ServerConfig } from "./config"
import { EvalDB } from "./db"
import { ArtifactStore } from "./storage"
import { SqliteQueue } from "./queue"
import { createEvaluationPorts, createExecutionPorts } from "./ports"
import { createBuiltinRegistry, createJudgeClientFromEnv,createAuditedJudgeClient } from "@octoagent-eval/evaluator"
import { createExecutionWorker } from "@octoagent-eval/execution-worker"
import { createEvaluationWorker } from "@octoagent-eval/evaluation-worker"
import { createAdapter } from "@octoagent-eval/adapters"
import { seedDatabase, readRubric } from "./seed"
import { createApp } from "./app"
import type { ApiContext } from "./routes"
import { loadJudgeCalibration } from "./judge-calibration"
import type { ExecutionWorker } from "@octoagent-eval/execution-worker"
import type { EvaluationWorker } from "@octoagent-eval/evaluation-worker"

export interface Runtime {
  app: ReturnType<typeof createApp>
  ctx: ApiContext
  db: EvalDB
  store: ArtifactStore
  queue: SqliteQueue
  executionWorker: ExecutionWorker
  evaluationWorker: EvaluationWorker
  config: ServerConfig
  close(): void
}

export function createRuntime(config: ServerConfig, opts?: { seed?: boolean }): Runtime {
  const db = new EvalDB({ path: join(config.dataDir, "eval.db") })
  const store = new ArtifactStore(config.dataDir,config.workspaceRoot)
  const queue = new SqliteQueue(db)

  if (opts?.seed ?? true) {
    seedDatabase({ db, store, config })
  }

  const executionPorts = createExecutionPorts({ db, store, queue })
  const evaluationPorts = createEvaluationPorts({ db, store, queue })

  const judge = createAuditedJudgeClient(fetchImpl=>createJudgeClientFromEnv({
    AI_JUDGE_BASE_URL: config.judge.baseURL,
    AI_JUDGE_API_KEY: config.judge.apiKey,
    AI_JUDGE_MODEL: config.judge.model,
    AI_JUDGE_STUB_MODE: config.judge.stubMode,
    AI_JUDGE_PROVIDER_CONFIG_URL: config.judge.providerConfigURL,
    AI_JUDGE_PROVIDER_ID: config.judge.providerId,
  },fetchImpl))
  const calibration=loadJudgeCalibration(config.judge.calibrationPolicyPath)
  const evaluators = createBuiltinRegistry({
    judge,
    browserExecutablePath: config.browserExecutablePath,
    loadRubric: (ref) => readRubric(config.rubricsDir, ref),
    judgeCalibration:calibration.approval,
  })

  const executionWorker = createExecutionWorker({
    ports: executionPorts,
    resolveAdapter: (bundle) => {
      const baseURL = config.octoagent.baseURL
      return createAdapter(bundle.agent.adapter, {
        octoagent: baseURL
          ? { baseURL, apiKey: config.octoagent.apiKey, workspaceRoot: config.octoagent.workspaceRoot }
          : undefined,
        httpBridge: config.httpBridge.baseURL
          ? { baseURL: config.httpBridge.baseURL, apiKey: config.httpBridge.apiKey }
          : undefined,
      })
    },
    logger: (msg, meta) => console.info(`[worker/exec] ${msg}`, meta ?? ""),
  })

  const evaluationWorker = createEvaluationWorker({
    ports: evaluationPorts,
    evaluators,
    logger: (msg, meta) => console.info(`[worker/eval] ${msg}`, meta ?? ""),
  })

  const ctx: ApiContext = {
    db,
    store,
    queue,
    executionWorker,
    evaluationWorker,
    evaluators,
    judgeId:judge.id,
    judgeCalibration:calibration.approval,
    judgeCalibrationIssue:calibration.issue,
    config,
    startedAt: Date.now(),
  }

  const app = createApp(ctx)

  return {
    app,
    ctx,
    db,
    store,
    queue,
    executionWorker,
    evaluationWorker,
    config,
    close() {
      db.close()
    },
  }
}
