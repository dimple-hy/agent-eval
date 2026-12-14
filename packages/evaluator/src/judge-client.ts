import { z } from "zod"
import type { TaskVersion } from "@octoagent-eval/protocol"

export interface JudgeRequest {
  task: TaskVersion
  /** 成果摘要/证据内容(截断),不进库,仅用于评分 */
  evidenceSummary: string
  images?: Array<{url: string; label: string}>
  rubric?: string
}

export interface JudgeOutput {
  rating: number
  ratingMax: number
  rationale: string
  issues: string[]
  confidence: "high" | "medium" | "low"
}

export interface JudgeClient {
  id: string
  judge(req: JudgeRequest): Promise<JudgeOutput>
}

const JudgeOutputSchema = z.object({
  metricId: z.string().nullish(),
  rating: z.number(),
  ratingMax: z.number().positive().max(100).default(5),
  rationale: z.string().default(""),
  issues: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]).default("low"),
})

export interface JudgeClientConfig {
  baseURL?: string
  apiKey?: string
  model?: string
  providerConfigURL?: string
  providerId?: string
  /** stub 模式:skip = 直接不可用(评价标记 skipped);score = 固定分 */
  stubMode: "skip" | "score"
}

/** 无外部模型时的 stub(确定性,CI 可用) */
export function createStubJudgeClient(mode: "skip" | "score"): JudgeClient {
  return {
    id: mode === "skip" ? "stub-skip" : "stub-score",
    async judge() {
      if (mode === "skip") {
        throw new Error("AI Judge 未配置(stub-skip),评价将标记 skipped")
      }
      return {
        rating: 4,
        ratingMax: 5,
        rationale: "stub 固定评分:结构完整、无明显错误。",
        issues: [],
        confidence: "low",
      }
    },
  }
}

/** OpenAI-compatible AI Judge 客户端(与被测模型解耦) */
export function createOpenAIJudgeClient(cfg: { baseURL: string; apiKey?: string; model: string; fetchImpl?: typeof fetch }): JudgeClient {
  return {
    id: `openai:${cfg.model}`,
    async judge(req) {
      const rubricText = req.rubric ? `\n\n评分 Rubric:\n${req.rubric}` : ""
      const res = await (cfg.fetchImpl ?? fetch)(`${cfg.baseURL.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(60000),
        headers: {
          "content-type": "application/json",
          ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: cfg.model,
          response_format: { type: "json_object" },
          temperature: 0,
          messages: [
            {
              role: "system",
              content:
                "你是严格的 Agent 成果质量评审。输出严格 JSON,字段:metricId(string,可空),rating(0-5 数字),ratingMax(默认5),rationale(中文理由),issues(string数组),confidence(必须为字符串,仅限 high、medium、low 三者之一)。不得输出其它文本。",
            },
            {
              role: "user",
              content: [
                {type: "text", text: `任务:${req.task.name}\n需求:${req.task.prompt.slice(0, 4000)}\n成果证据:\n${req.evidenceSummary.slice(0, 12000)}${rubricText}`},
                ...(req.images ?? []).flatMap(image => [{type: "text", text: image.label}, {type: "image_url", image_url: {url: image.url}}]),
              ],
            },
          ],
        }),
      })
      if (!res.ok) {
        throw new Error(`AI Judge HTTP ${res.status}`)
      }
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
      const content = json.choices?.[0]?.message?.content
      if (!content) throw new Error("AI Judge 响应缺少 choices[0].message.content")
      const raw = JSON.parse(content)
      // 兼容模型输出数值型 confidence(0-1)或非法字符串:映射到 high|medium|low,缺失时走 schema 默认 low
      const c = raw?.confidence
      raw.confidence =
        typeof c === "string" && ["high", "medium", "low"].includes(c)
          ? c
          : typeof c === "number"
            ? c >= 0.75
              ? "high"
              : c >= 0.4
                ? "medium"
                : "low"
            : undefined
      const parsed = JudgeOutputSchema.safeParse(raw)
      if (!parsed.success) {
        throw new Error(`AI Judge 输出未通过结构校验: ${parsed.error.message}`)
      }
      const d = parsed.data
      return {
        rating: Math.max(0, Math.min(d.ratingMax, d.rating)),
        ratingMax: d.ratingMax,
        rationale: d.rationale,
        issues: d.issues,
        confidence: d.confidence,
      }
    },
  }
}

/** Resolve an existing local provider at call time; never copy its credential to files or evidence. */
export async function resolveJudgeConnection(cfg: {baseURL?:string;apiKey?:string;model?:string;providerConfigURL?:string;providerId?:string}, fetchImpl: typeof fetch = fetch) {
  if (!cfg.model) return undefined
  if (cfg.baseURL) return {baseURL:cfg.baseURL,apiKey:cfg.apiKey,model:cfg.model}
  if (!cfg.providerConfigURL || !cfg.providerId) return undefined
  const url = new URL(cfg.providerConfigURL)
  if (url.protocol !== "http:" || !["localhost","127.0.0.1","[::1]"].includes(url.hostname)) throw new Error("Judge provider reference must be a local HTTP config endpoint")
  const response = await fetchImpl(url.toString(), {signal:AbortSignal.timeout(5000)})
  if (!response.ok) throw new Error("Judge provider config unavailable")
  const body = await response.json() as {provider?:Record<string,{options?:{baseURL?:unknown;apiKey?:unknown}}>}
  const options = body.provider?.[cfg.providerId]?.options
  if (typeof options?.baseURL !== "string" || typeof options.apiKey !== "string" || !options.apiKey) throw new Error("Judge provider endpoint or credential unavailable")
  if (!["http:","https:"].includes(new URL(options.baseURL).protocol)) throw new Error("Judge provider endpoint must use HTTP/HTTPS")
  return {baseURL:options.baseURL,apiKey:options.apiKey,model:cfg.model}
}

export function createJudgeClientFromEnv(env: {
  AI_JUDGE_BASE_URL?: string
  AI_JUDGE_API_KEY?: string
  AI_JUDGE_MODEL?: string
  AI_JUDGE_STUB_MODE?: string
  AI_JUDGE_PROVIDER_CONFIG_URL?: string
  AI_JUDGE_PROVIDER_ID?: string
}, fetchImpl?: typeof fetch): JudgeClient {
  const base = env.AI_JUDGE_BASE_URL?.trim()
  if (base && env.AI_JUDGE_MODEL?.trim()) {
    return createOpenAIJudgeClient({
      baseURL: base,
      apiKey: env.AI_JUDGE_API_KEY?.trim() || undefined,
      model: env.AI_JUDGE_MODEL.trim(),
      fetchImpl,
    })
  }
  if (env.AI_JUDGE_PROVIDER_CONFIG_URL?.trim() && env.AI_JUDGE_PROVIDER_ID?.trim() && env.AI_JUDGE_MODEL?.trim()) {
    return {id:`provider:${env.AI_JUDGE_PROVIDER_ID}:${env.AI_JUDGE_MODEL}`, async judge(req) {
      const connection=await resolveJudgeConnection({providerConfigURL:env.AI_JUDGE_PROVIDER_CONFIG_URL,providerId:env.AI_JUDGE_PROVIDER_ID,model:env.AI_JUDGE_MODEL},fetchImpl)
      if (!connection) throw new Error("Judge provider config unavailable")
      return createOpenAIJudgeClient({...connection,fetchImpl}).judge(req)
    }}
  }
  return createStubJudgeClient(env.AI_JUDGE_STUB_MODE === "score" ? "score" : "skip")
}
