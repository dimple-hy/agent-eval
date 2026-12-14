import yaml from "js-yaml"
import { z } from "zod"
import type { TaskVersion } from "@octoagent-eval/protocol"
import {
  DIFFICULTIES,
  EVALUATOR_IDS,
  EXECUTION_MODES,
  INTERACTION_STRATEGIES,
  MODULES,
  checkpointExecutionIssue,
} from "@octoagent-eval/protocol"

/** YAML 原始形状(与 §6 任务 YAML 对齐,字段 snake_case) */
export const TaskYamlSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.number().int().positive().default(1),
  module: z.enum(MODULES),
  difficulty: z.enum(DIFFICULTIES),
  critical: z.boolean().default(false),
  coverage: z.object({
    primary_capability: z.string().trim().min(1),
    framework: z.string().trim().min(1),
    language: z.string().trim().min(1),
    family: z.string().trim().min(1),
    source_id: z.string().trim().min(1),
  }).strict().optional(),

  input: z.object({
    prompt: z.string().min(1),
    attachments: z.array(z.string()).default([]),
  }),

  execution: z
    .object({
      mode: z.enum(EXECUTION_MODES).default("api"),
      repeat: z.number().int().positive().default(1),
      timeout_seconds: z.number().positive().default(900),
      max_infra_retries: z.number().int().min(0).default(1),
      interaction: z.enum(INTERACTION_STRATEGIES).default("scripted"),
      checkpoint_paths: z.array(z.string()).optional(),
      script: z
        .array(z.object({ when: z.enum(["agent_asks", "after"]), reply: z.string() }))
        .optional(),
    })
    .default({}),

  budget: z.object({
    tokens: z.number().positive(),
    target_duration_seconds: z.number().positive(),
  }),

  expected: z
    .object({
      artifact_type: z.string().optional(),
      entry_file: z.string().optional(),
      required_outputs: z.array(z.string()).default([]),
    })
    .default({}),

  evaluators: z
    .array(
      z.object({
        key: z.string().min(1),
        name: z.string().optional(),
        evaluator_id: z.enum(EVALUATOR_IDS),
        params: z.record(z.unknown()).default({}),
        weight: z.number().nonnegative().default(1),
        is_required: z.boolean().default(false),
        metric_id: z.string().optional(),
      }),
    )
    .min(1, "任务至少需要一条验收规则"),

  scoring: z
    .object({
      profile: z.string().default("default-v1"),
      pass_score: z.number().nonnegative().default(70),
      evidence_coverage_required: z.boolean().default(true),
    })
    .default({}),
}).superRefine((task,ctx)=>{
  const issue=checkpointExecutionIssue({checkpointPaths:task.execution.checkpoint_paths,interaction:task.execution.interaction,script:task.execution.script},{requiredOutputs:task.expected.required_outputs,entryFile:task.expected.entry_file})
  if(issue)ctx.addIssue({code:z.ZodIssueCode.custom,path:['execution','checkpoint_paths'],message:issue})
})

export type TaskYaml = z.infer<typeof TaskYamlSchema>

export interface ParseResult {
  ok: boolean
  task?: TaskVersion
  errors?: string[]
}

/** 解析并校验单个任务 YAML,输出领域对象(字段转 camelCase) */
export function parseTaskYaml(text: string): ParseResult {
  let raw: unknown
  try {
    raw = yaml.load(text)
  } catch (err) {
    return { ok: false, errors: [`YAML 语法错误: ${String(err)}`] }
  }
  const parsed = TaskYamlSchema.safeParse(raw)
  if (!parsed.success) {
    const errors = parsed.error.issues.map(
      (i) => `${i.path.join(".")}: ${i.message}`,
    )
    return { ok: false, errors }
  }
  const y = parsed.data
  const task: TaskVersion = {
    id: y.id,
    version: y.version,
    name: y.name,
    module: y.module,
    difficulty: y.difficulty,
    critical: y.critical,
    ...(y.coverage ? {coverage: {primaryCapability:y.coverage.primary_capability,framework:y.coverage.framework,language:y.coverage.language,family:y.coverage.family,sourceId:y.coverage.source_id}} : {}),
    prompt: y.input.prompt,
    attachments: [], // 由 loader 填充(带 sha256/size)
    execution: {
      mode: y.execution.mode,
      repeat: y.execution.repeat,
      timeoutSeconds: y.execution.timeout_seconds,
      maxInfraRetries: y.execution.max_infra_retries,
      interaction: y.execution.interaction,
      script: y.execution.script,
      ...(y.execution.checkpoint_paths?{checkpointPaths:y.execution.checkpoint_paths}:{}),
    },
    budget: {
      tokens: y.budget.tokens,
      targetDurationSeconds: y.budget.target_duration_seconds,
    },
    expected: {
      artifactType: y.expected.artifact_type,
      entryFile: y.expected.entry_file,
      requiredOutputs: y.expected.required_outputs,
    },
    evaluators: y.evaluators.map((e) => ({
      key: e.key,
      name: e.name ?? e.key,
      evaluatorId: e.evaluator_id,
      params: e.params,
      weight: e.weight,
      isRequired: e.is_required,
      metricId: e.metric_id,
    })),
    scoring: {
      profile: y.scoring.profile,
      passScore: y.scoring.pass_score,
      evidenceCoverageRequired: y.scoring.evidence_coverage_required,
    },
  }
  return { ok: true, task }
}

export interface ParsedTaskFile {
  sourcePath: string
  result: ParseResult
}

/** 将领域对象序列化回任务 YAML(字段转回 snake_case),用于任务编辑回填。js-yaml 自动省略 undefined 字段。 */
export function serializeTaskYaml(task: TaskVersion): string {
  const raw = {
    id: task.id,
    name: task.name,
    version: task.version,
    module: task.module,
    difficulty: task.difficulty,
    critical: task.critical,
    coverage: task.coverage ? {primary_capability:task.coverage.primaryCapability,framework:task.coverage.framework,language:task.coverage.language,family:task.coverage.family,source_id:task.coverage.sourceId} : undefined,
    input: {
      prompt: task.prompt,
      attachments: task.attachments.map((a) => a.path),
    },
    execution: {
      mode: task.execution.mode,
      repeat: task.execution.repeat,
      timeout_seconds: task.execution.timeoutSeconds,
      max_infra_retries: task.execution.maxInfraRetries,
      interaction: task.execution.interaction,
      script: task.execution.script,
      checkpoint_paths: task.execution.checkpointPaths,
    },
    budget: {
      tokens: task.budget.tokens,
      target_duration_seconds: task.budget.targetDurationSeconds,
    },
    expected: {
      artifact_type: task.expected.artifactType,
      entry_file: task.expected.entryFile,
      required_outputs: task.expected.requiredOutputs,
    },
    evaluators: task.evaluators.map((e) => ({
      key: e.key,
      name: e.name === e.key ? undefined : e.name,
      evaluator_id: e.evaluatorId,
      params: e.params,
      weight: e.weight,
      is_required: e.isRequired,
      metric_id: e.metricId,
    })),
    scoring: {
      profile: task.scoring.profile,
      pass_score: task.scoring.passScore,
      evidence_coverage_required: task.scoring.evidenceCoverageRequired,
    },
  }
  return yaml.dump(raw, { noRefs: true, lineWidth: -1, noCompatMode: true })
}


export function parseTaskDefinition(text: string): TaskYaml {
  return TaskYamlSchema.parse(yaml.load(text))
}
export function dumpTaskDefinition(definition: unknown): string {
  return yaml.dump(TaskYamlSchema.parse(definition), {noRefs:true,lineWidth:-1,noCompatMode:true})
}
