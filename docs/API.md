# Eval Server REST API (V0.2)

- Base URL: `http://localhost:4310/api`(Vite dev 已把 `/api` 代理到 4310)
- 所有请求/响应均为 JSON。错误响应:`{ "error": { "code": string, "message": string } }` + 4xx/5xx。
- 列表接口分页统一为 `?limit=&offset=`。
- 时间戳均为 epoch 毫秒。

## 通用对象形状

```
AgentCapabilities { agent, module: design|studio|insight|make|harness|external,
  multiTurn, fileInput, imageInput, streamingEvents, contextMetrics,
  configInjection, faultInjection, crossSession }   // 均为 boolean(除 agent/module)

AgentConfig { id, name, kind, adapter: "demo"|"octoagent"|"http-bridge",
  modelProviderId, modelId, harness, skill, capabilities: AgentCapabilities,
  configSnapshot, version, createdAt }

TaskVersion { id, version, name, module, difficulty, critical, prompt,
  attachments: [{ path, sha256, size }],
  execution: { mode, repeat, timeout_seconds, max_infra_retries, interaction, script? },
  budget: { tokens, target_duration_seconds },
  expected: { artifact_type?, entry_file?, required_outputs: string[] },
  evaluators: [{ key, name, evaluator_id, weight, is_required, metric_id, params }],
  scoring: { profile, pass_score, evidence_coverage_required },
  task_set_id, createdAt }

TaskSet { id, name, category, description, taskCount }

Experiment { id, name, type: "single"|"ab", taskVersionIds: string[],
  repeatCount, budget, scoringProfileId, passScore, evidenceCoverageRequired,
  status: "created"|"running"|"completed"|"stopped"|"failed", createdAt,
  variants: [{ id, label, agentConfigId, agentConfigSnapshot, variables }],
  summary: { trialCount, completedCount, passCount, passRate, coverageRate,
    scoreAvg, scoreByVariant: { [variantId]: { scoreAvg, passRate, coverageRate } } } }

Trial { id, experimentId, variantId, variantLabel, taskVersionId, taskVersion,
  status: created|queued|running|collecting|evaluated|done|failed|aborted|budget-exceeded,
  attempt, startedAt, finishedAt, infraRetryCount, agentError,
  expectedConfig, actualConfig, configCheck: "ok"|"config-mismatch"|"config-unverified"|null,
  traceCount, artifactCount, score?: { score, coverageRate, pass, formal },
  workspaceDir }

TraceEvent { id, trialId, traceId, seq, ts, type, span?, data? }
  // type: session.start|session.end|user.message|assistant.message|tool.start|tool.end|artifact.created|context.compact|error|retry|user.intervention
  // span: { parent?, name, durationMs }

Artifact { id, trialId, kind: input|generated|modified|intermediate, path,
  sha256, size, phase, source, isFinal, mime }

Evaluation { id, trialId, evaluatorId, evaluatorVersion, status,
  startedAt, finishedAt, error? }
Observation { id, evaluationId, trialId, metricId, rawValue, unit?, scale? }
Evidence { id, observationId, evaluationId, type: file|assert|log|reason, ref, content? }
Score { trialId, metricId, name, dimension, rating, weightedScore,
  coverageState: scored|missing|skipped, scorerVersion, rawValue }

CompareResult {
  experimentId, profileId, passScore, evidenceCoverageRequired,
  variants: [{ id, label, agentConfigName, trials, completed,
    passCount, passRate, coverageRate, scoreAvg, scoreMedian,
    scoreByMetric: { [metricId]: { avg, min, max, count, weight, dimension } },
    scoreByDimension: { [dimension]: { avg, weight, count } },
    scoreDistribution: [number] }],
  dimensionMeta: [{ id, name, weight }],
  metricMeta: [{ id, name, dimension, weight }] }

SelfCheck { recomputeConsistencyRate, recomputeChecked, recomputeConsistent,
  traceCollectionRate, artifactCollectionRate, totalTrials,
  coveredTrials, failedRecompute: string[] }

Meta { modules: string[], evaluators: [{id, description}],
  metrics: [{id, name, dimension, weight}], dimensions: [{id, name, weight}],
  scoringProfiles: [{id, name, version}], adapters: string[], taskSets: TaskSet[] }
```

## 端点清单

### 健康与自检
| Method | Path | 说明 |
|---|---|---|
| GET | /health | `{ ok, version, uptime, db, workers }` |
| GET | /selfcheck | 自检:评分重算一致率 / Trace 采集完整率 / 产物采集完整率 |

### 元数据
| Method | Path | 说明 |
|---|---|---|
| GET | /meta | 模块/评价器/19 指标/维度/评分档/适配器/任务集 一览(表单与总览用) |

### 任务
| Method | Path | 说明 |
|---|---|---|
| POST | /tasks/import | body `{ taskSet?: {name,category,description}, tasks: [{ yaml: string, sourcePath? }] }` → 批量导入,返回 `{ imported, skipped, errors: [{id?, message}] }` |
| GET | /tasks | `?taskSetId=&module=&limit=&offset=` 当前版本任务列表,含 taskSetId |
| GET | /tasks/:id | 任务详情:全部版本 + 每个版本的 evaluators/attachments |
| GET | /tasks/:id/yaml | `?version=` 返回任务 YAML(`{ id, version, yaml }`),用于编辑回填,默认最新版本 |
| PUT | /tasks/:id | body `{ yaml }` 编辑任务 → **自动升为新版本**(`version = 当前最大版本 + 1`,原版本不可变),返回 `{ task, version }` |
| GET | /tasksets | 任务集列表 |

### Agent
| Method | Path | 说明 |
|---|---|---|
| POST | /agents | 注册 Agent。body `{ name, kind, adapter, modelProviderId?, modelId?, harness?, skill?, capabilities }`,写入配置快照 |
| GET | /agents | 列表(含最新版本) |
| GET | /agents/:id | 详情(含全部版本快照) |
| GET | /agents/:id/capabilities | `?taskId=` 能力预检 → `{ check: { ok, kind?, missing?, reason? }, capabilities }` |
| PATCH | /agents/:id | 编辑 Agent（部分字段更新，version 自动 +1，重写配置快照）→ `{ agent }` |
| DELETE | /agents/:id | 删除 Agent。若已被实验变体引用 → `409 { code: "agent_in_use" }`；加 `?force=true` 强制删除(实验内快照保留,历史不受影响) → `{ deleted, id, referencedVariants }` |

### 实验
| Method | Path | 说明 |
|---|---|---|
| POST | /experiments | body `{ name, type: "single"|"ab", taskVersionIds: string[], repeatCount, budget?, variants: [{ label, agentConfigId, variables }], scoringProfileId?, passScore?, evidenceCoverageRequired? }` → 创建(快照) |
| POST | /experiments/:id/start | 生成 trials 并入队执行 |
| POST | /experiments/:id/stop | 停止(中止未完成任务) |
| GET | /experiments | 列表(含 summary) |
| GET | /experiments/:id | 详情(含 variants + trials + summary) |

### Trial(执行)
| Method | Path | 说明 |
|---|---|---|
| GET | /trials | `?experimentId=&status=&variantId=&limit=&offset=` |
| GET | /trials/:id | 详情:Trial + traceEvents + artifacts + evaluations + scores + score 汇总 |
| POST | /trials/:id/abort | 中止执行 |
| POST | /trials/:id/reevaluate | 历史复评(重跑评价+评分,不重跑 Agent)→ 返回新 scores |

### 评价
| Method | Path | 说明 |
|---|---|---|
| GET | /evaluations | `?trialId=&status=` 评价记录列表(含 observations + evidence 计数) |
| GET | /evaluations/:id | 详情(observations + evidence) |

### 产物
| Method | Path | 说明 |
|---|---|---|
| GET | /artifacts/:id | 产物元数据 |
| GET | /artifacts/:id/content | 产物文件内容(按 mime) |

### 分析
| Method | Path | 说明 |
|---|---|---|
| GET | /analysis/experiments/:id/compare | 实验组对比(CompareResult) |
