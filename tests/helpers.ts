import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { inProcessClient } from "./in-process-client"
import { createRuntime, type Runtime, type ServerConfig } from "@octoagent-eval/server"

const repoRoot = resolve(import.meta.dir, "..")

export interface TestEnv {
  runtime: Runtime
  dataDir: string
  request: ReturnType<typeof inProcessClient>
  cleanup(): void
}

export function createTestEnv(opts: { seed?: boolean } = {}): TestEnv {
  const dataDir = mkdtempSync(join(tmpdir(), "octoagent-eval-test-"))
  const config: ServerConfig = {
    port: 0,
    repoRoot,
    dataDir,
    benchmarksDir: join(repoRoot, "benchmarks"),
    rubricsDir: join(repoRoot, "rubrics"),
    autoSeedDemoAgent: true,
    autoSeedTasks: true,
    octoagent: {},
    httpBridge: {},
    judge: { stubMode: "skip" },
  }
  const runtime = createRuntime(config, { seed: opts.seed ?? true })
  const request = inProcessClient(runtime.app)
  return {
    runtime,
    dataDir,
    request,
    cleanup() {
      runtime.close()
      rmSync(dataDir, { recursive: true, force: true })
    },
  }
}

/** 依次消化队列中的 execute / evaluate 任务(等价于 server 调度循环) */
export async function drainQueue(runtime: Runtime, maxIterations = 1000): Promise<void> {
  for (let i = 0; i < maxIterations; i += 1) {
    const execJob = await runtime.queue.claim("execute")
    if (execJob) {
      await runtime.queue.runClaimed(execJob, () => runtime.ctx.executionWorker.runTrial(execJob.payload.trialId as string))
      continue
    }
    const evalJob = await runtime.queue.claim("evaluate")
    if (evalJob) {
      await runtime.queue.runClaimed(evalJob, () => runtime.ctx.evaluationWorker.runTrial(evalJob.payload.trialId as string))
      continue
    }
    return
  }
}
