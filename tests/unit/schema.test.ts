import { describe, expect, test } from "bun:test"
import { parseTaskYaml } from "@octoagent-eval/task-schema"

const SAMPLE = `
id: DESIGN-L3-001
name: 员工Token使用看板
version: 1
module: design
difficulty: L3
critical: true

input:
  prompt: 根据设计系统生成看板页面
  attachments:
    - assets/design-system.json

execution:
  mode: api
  repeat: 3
  timeout_seconds: 900
  max_infra_retries: 1
  interaction: scripted
  script:
    - when: agent_asks
      reply: "只需要本月"

budget:
  tokens: 200000
  target_duration_seconds: 600

expected:
  artifact_type: html
  entry_file: index.html
  required_outputs:
    - "dist/*.html"

evaluators:
  - key: artifact_runnable
    evaluator_id: file-check
    params: { path: "index.html", check: exists }
    weight: 10
    is_required: true
    metric_id: Q05
  - key: data_accuracy
    evaluator_id: json-assert
    params: { path: "dist/data.json", assert: "records.length >= 30" }
    weight: 15
    metric_id: Q02

scoring:
  profile: default-v1
  pass_score: 70
  evidence_coverage_required: false
`

describe("task-schema", () => {
  test("合法 YAML 解析并转 camelCase", () => {
    const r = parseTaskYaml(SAMPLE)
    expect(r.ok).toBe(true)
    const t = r.task!
    expect(t.id).toBe("DESIGN-L3-001")
    expect(t.module).toBe("design")
    expect(t.difficulty).toBe("L3")
    expect(t.execution.timeoutSeconds).toBe(900)
    expect(t.execution.maxInfraRetries).toBe(1)
    expect(t.execution.interaction).toBe("scripted")
    expect(t.execution.script).toHaveLength(1)
    expect(t.budget.targetDurationSeconds).toBe(600)
    expect(t.expected.requiredOutputs).toEqual(["dist/*.html"])
    expect(t.evaluators[0]!.isRequired).toBe(true)
    expect(t.evaluators[0]!.metricId).toBe("Q05")
    expect(t.scoring.passScore).toBe(70)
    expect(t.scoring.evidenceCoverageRequired).toBe(false)
  })

  test("缺 evaluators 报错", () => {
    const bad = SAMPLE.replace(/evaluators:[\s\S]*$/, "evaluators: []")
    const r = parseTaskYaml(bad)
    expect(r.ok).toBe(false)
    expect(r.errors!.join("")).toContain("至少需要一条验收规则")
  })

  test("非法 YAML 语法报错", () => {
    const r = parseTaskYaml("id: [unclosed")
    expect(r.ok).toBe(false)
  })

  test("未知模块报错", () => {
    const bad = SAMPLE.replace("module: design", "module: 3d-print")
    const r = parseTaskYaml(bad)
    expect(r.ok).toBe(false)
    expect(r.errors!.join("")).toContain("module")
  })

  test("默认值: version=1 / critical=false / interaction=single-turn 缺省", () => {
    const minimal = `
id: T-001
name: 简单任务
module: make
difficulty: L1
input:
  prompt: 生成文件
budget:
  tokens: 1000
  target_duration_seconds: 60
evaluators:
  - key: k1
    evaluator_id: file-check
    params: { path: "a.txt", check: exists }
`
    const r = parseTaskYaml(minimal)
    expect(r.ok).toBe(true)
    const t = r.task!
    expect(t.version).toBe(1)
    expect(t.critical).toBe(false)
    expect(t.execution.mode).toBe("api")
    expect(t.execution.interaction).toBe("scripted")
    expect(t.scoring.profile).toBe("default-v1")
    expect(t.expected.requiredOutputs).toEqual([])
  })
})
