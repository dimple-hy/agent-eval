import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

/** 读取仓库根目录 .env(简单解析 KEY=VALUE,支持 # 注释与引号)。Bun 只会自动加载启动目录的 .env,
 *  而 dev:server/seed 的工作目录是 apps/server,这里显式加载根目录 .env 兜底。 */
function loadRootEnv(repoRoot: string): Record<string, string> {
  const p = join(repoRoot, ".env")
  if (!existsSync(p)) return {}
  const out: Record<string, string> = {}
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith("#")) continue
    const eq = t.indexOf("=")
    if (eq <= 0) continue
    const key = t.slice(0, eq).trim()
    let val = t.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (key) out[key] = val
  }
  return out
}

export interface ServerConfig {
  browserExecutablePath?: string
  port: number
  repoRoot: string
  dataDir: string
  workspaceRoot?: string
  benchmarksDir: string
  rubricsDir: string
  autoSeedDemoAgent: boolean
  autoSeedTasks: boolean
  octoagent: { baseURL?: string; apiKey?: string; workspaceRoot?: string }
  httpBridge: { baseURL?: string; apiKey?: string }
  judge: { baseURL?: string; apiKey?: string; model?: string; providerConfigURL?:string; providerId?:string; calibrationPolicyPath?:string; stubMode: "skip" | "score" }
}

export function loadConfig(env: Record<string, string | undefined> = Bun.env as Record<string, string | undefined>): ServerConfig {
  const repoRoot = resolve(import.meta.dir, "../../..")
  // 根目录 .env 兜底 + 启动环境变量(优先级更高)合并;空字符串视为未配置
  const merged: Record<string, string | undefined> = { ...loadRootEnv(repoRoot), ...env }
  const dataDir = merged.EVAL_DATA_DIR ? resolve(repoRoot, merged.EVAL_DATA_DIR) : join(repoRoot, "data")
  return {
    browserExecutablePath: merged.EVAL_CHROMIUM_PATH?.trim() || undefined,
    port: Number(merged.PORT ?? 4310),
    repoRoot,
    dataDir,
    workspaceRoot:merged.EVAL_WORKSPACE_ROOT?.trim()?resolve(repoRoot,merged.EVAL_WORKSPACE_ROOT.trim()):undefined,
    benchmarksDir: join(repoRoot, "benchmarks"),
    rubricsDir: join(repoRoot, "rubrics"),
    autoSeedDemoAgent: merged.AUTO_SEED_DEMO_AGENT !== "false",
    autoSeedTasks: merged.AUTO_SEED_TASKS !== "false",
    octoagent: {
      baseURL: merged.OCTOAGENT_BASE_URL?.trim() || undefined,
      apiKey: merged.OCTOAGENT_API_KEY?.trim() || undefined,
      workspaceRoot: merged.OCTOAGENT_WORKSPACE_ROOT?.trim() || undefined,
    },
    httpBridge: {
      baseURL: merged.HTTP_BRIDGE_BASE_URL?.trim() || undefined,
      apiKey: merged.HTTP_BRIDGE_API_KEY?.trim() || undefined,
    },
    judge: {
      calibrationPolicyPath: merged.AI_JUDGE_CALIBRATION_POLICY?.trim() ? resolve(repoRoot,merged.AI_JUDGE_CALIBRATION_POLICY.trim()) : undefined,
      providerConfigURL: merged.AI_JUDGE_PROVIDER_CONFIG_URL?.trim() || undefined,
      providerId: merged.AI_JUDGE_PROVIDER_ID?.trim() || undefined,
      baseURL: merged.AI_JUDGE_BASE_URL?.trim() || undefined,
      apiKey: merged.AI_JUDGE_API_KEY?.trim() || undefined,
      model: merged.AI_JUDGE_MODEL?.trim() || undefined,
      stubMode: merged.AI_JUDGE_STUB_MODE === "score" ? "score" : "skip",
    },
  }
}
