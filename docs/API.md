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
| POST | /experiments/:id/stop | 停止(中止未完成任务；待执行试次取消后仍安排评价，实验保持 stopped) |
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

## 版本化评价与回归接口

| 方法与路径 | 请求与结果 |
| --- | --- |
| POST /tasks/validate | 输入 yaml，检查任务结构、重复验收项与评价器注册情况 |
| POST /tasksets/:id/versions | 发布任务集当前版本，返回 id 和任务版本映射，可在创建实验时传 taskSetVersionId |
| POST /experiments/preflight | 输入实验草案，返回试次数与逐任务、逐变体的能力校验 |
| GET /trials/:id | 新增 attempts 与 evaluationRuns，旧记录可能为空 |
| POST /trials/:id/reevaluate | mode 为 judge 时重新评价，为 recompute 时可传 sourceId 从历史观测重算 |
| GET /evaluation-runs/:id | 读取冻结的评价器记录、观测、证据、适用指标和判定 |
| POST /evaluation-runs/:id/reviews | 提交 reviewer、verdict、reason 和 evidenceId，追加判定版本，旧版本冲突返回 409 |
| POST /baselines | 输入 experimentId 和 variantId，保存已完成实验的样本与评价版本 |
| GET /baselines 或 /baselines/:id | 列表或不可变样本快照 |
| GET /baselines/:id/compare/:variantId | 按任务版本和重复序号定位候选结果，返回配对覆盖和分差 |
| POST /regressions | 输入 baselineId、candidateId（均为试次 ID）、reason 及可选 issueRef，确认退化 |
| GET /regressions 或 /regressions/:id/draft | 查看已确认问题或下载任务 YAML 草稿 |

同实验对比响应新增 pairs 和每个变体的 formalResults。正式判定通过率的分母为已有正式判定的试次数。旧实验缺少重复序号时不生成配对分差。


## 任务库与实验可信流程（2026-12-10）

- 前端 `/tasks` 为统一任务库，`?tab=sources` 管理来源、`?tab=review` 验证与发布；旧 `/benchmarks` 地址重定向到验证页。
- `GET /api/tasks?allVersions=true` 返回全部任务版本及其 `status`。默认返回最新版本；系统诊断题默认隐藏，可用 `includeDiagnostics=true` 查看。
- `POST /api/tasks/:id/fixtures` 支持 `{version,good,bad,badCases}`，`badCases` 为缺陷名称到文件对象的映射。正确样例须全部通过，每条非 Trace 关键规则须至少命中一个失败样例，所有缺陷样例不得跳过评价。返回 `uncoveredRules`。重新验证会撤销已有校验／发布，状态回到草稿；归档不自动解除。
- `POST /api/experiments` 增加 `mode: debug|formal`（兼容旧调用，默认 debug）及 `taskVersions: {任务ID:版本号}`。省略版本时创建时冻结最新版。正式实验要求已发布任务及真实 Agent，归档任务禁止新建、复制或启动。历史实验仍可查看。
- `POST /api/experiments/preflight` 返回 `{ok,checkedAt,trialCount,taskVersions,checks}`。每项检查包含 `key/status/message`，状态为 passed/failed/warning。检查策略、任务版本、声明能力、附件、评价器、目录读写及所需服务。连接与协议检查不是能力验收。Judge 检查会产生少量模型用量。正式实验启动时再次预检。
- `POST /api/experiments/:id/clone`：`{strategy:snapshot|latest,name?}`。snapshot 保留任务、Agent 与评分档快照；latest 使用最新任务、Agent 与评分档。两种方式均遵守发布／归档约束。
- `POST /api/diagnostics`：`{agentConfigId,taskId}`，执行所选任务依赖诊断。
- `POST /api/diagnostics/octoagent/acceptance`：`{agentConfigId}`，创建并启动独立的真实接入验收。需要读取随机输入 nonce 并生成对应 JSON，通过常规执行、采集、评价管线验证。会调用模型。缺配置回读时保留待核实，不冒充通过。诊断任务不计入 Benchmark 建设数量。
- `GET /api/diagnostics/acceptance` 返回最近20次验收的实验链接、会话创建／完成／产物／配置阶段及 accepted。
- `POST /api/regressions/:id/retest`：`{expectedUpdatedAt,agentConfigId?}`。问题必须在处理中或待复验；保留原任务和评分规则。省略 Agent 时使用原候选快照，指定 Agent 时使用其当前配置。返回新实验并建立关联，启动由用户在实验详情操作。
- 关闭回归问题必须提供通过该问题创建的关联实验，且原任务版本的全部重复试次通过。前端直接选择关联实验，不再要求手工复制 ID。
- 新评价报告保存 `experimentMode` 与 `explanation`，包含公式、适用范围、指标权重与评级、缺失证据、关键失败及处理建议。历史报告可复评补齐。
- 概览默认只对正式实验统计通过率与证据覆盖，支持包含调试实验；待核实结果不计入通过率分母，同时显示已判定数量。实验用途与评价证据完整度分开记录。

Token 预算目前按单次执行限制。OctoAgent 依据已观测消息的 Token 累计检测超限并调用 abort；缺失或延迟上报时不能保证硬限额。整场预算现已接入：`totalTokens`、`totalDurationSeconds`，以及 `maxCost` 配合 `tokenCostPerMillion` 的金额估算限制。整场累计所有尝试（含重试），将剩余额度传给执行器；已耗尽或存在未知用量时停止后续执行。金额不是实际账单。请求具有超时与取消信号；无可信完成信号的长期静默判为基础设施异常。


### 表单、附件、趋势与报告

- `POST /api/tasks/definition`：传 `{yaml}` 获得经过校验的表单定义，传 `{definition}` 获得 YAML。新建表单通过标准来源导入接口保存，初始状态为草稿。
- `PUT /api/tasks/:id` 增加可选 `assets:[{path,base64}]`。新版本附件按内容哈希归档，复用已有附件时无需上传；附件路径禁止绝对路径、反斜杠和上级目录。新版本保留来源信息，审核及样例验证不继承。
- 预算支持 `tokens`（单次）、`totalTokens`（整场）、`totalDurationSeconds`（整场墙钟时长）、`maxCost` 与 `tokenCostPerMillion`（每百万 Token 估算单价，货币单位由使用者保持一致）。启动后的最早尝试时间作为整场起点，包含重试。额度在任务边界核算，再传入本次执行；当前调度器单进程每次只运行一个执行作业。尚不提供多执行进程间的共享金额预留。
- 实验详情返回 `experiment.budgetState`，包含已采集 Token、未知用量次数、整场剩余额度和估算金额。运行中尚未结束的尝试用量以适配器检测为准，不能将其视为无延迟的硬账单上限。
- `GET /api/insights`：默认只统计正式实验；`includeDebug=true` 包含调试。返回可比口径分组的趋势、发生阶段及初步归属、模块×难度覆盖矩阵。趋势对有完整证据的任务先计算任务内均分，再按任务平均；同时展示试次数量。未标注任务家族不推断为独立页面家族。
- `GET /api/experiments/:id/report?format=html|json`：下载导出时最新评价快照的报告，包含冻结配置及评价记录。JSON 递归脱敏敏感配置键，HTML 对文本转义；HTML 适合打印，JSON 适合复核与归档。历史评价原始版本仍通过评价详情读取。

作业恢复：执行作业在开始前失联可在 `maxAttempts` 内重新认领，达到上限后收敛为基础设施失败并进入评价；执行中失联标为远端状态未知，不自动重复调用。评价重试耗尽追加未核实记录，保留历史评价。过期认领者禁止回写。

执行尝试追溯（2026-12-11）：`GET /api/trials/:id` 的 `attempts` 在进入 running 时即包含开始快照，`result.status` 为 running，尚无 `finishedAt`/`usage`。正常结束补齐同一尝试；失联恢复将该尝试标为 failed，未知 Token/费用仍不填零。`traceEvents` 在事件脱敏后实时保存；正常结束按本 Trace 原子替换，不重复计数。运行中失联不重新执行；尚未采集的工作区文件仍保留于隔离目录，不冒充已归档产物。

评价器 `json-records-match@1.0.0`：params为 `{path, reference, key: "id", fields: ["name", "team", "tokens", "month"]}`。path必须是产物，reference必须是任务冻结附件并匹配SHA-256；比较records数组，忽略记录顺序，按唯一键逐字段严格比较，拒绝缺失、额外、重复、类型变化及错误值。参考无效/缺失或同名产物覆盖导致hash不符时skipped且无观测；输出无效或错误时failed。当前HIDDEN-INSIGHT-001@2采用该规则；不覆盖@1。

Token预算：实验`budget.unlimitedTokens=true`显式取消任务单次Token上限；若同时提供tokens，以unlimitedTokens为准。totalTokens、maxCost及时间限制仍生效。默认不设置该标记时继续使用任务预算。诊断POST /api/diagnostics/octoagent/acceptance也接受boolean unlimitedTokens；CLI通过--unlimited-tokens传入，summary记录实际选择。

原生OctoAgent配置回读：优先增强metrics.config；缺增强接口时从所有已观察assistant的modelID/providerID回读，来源标native-assistant-metadata，Trace类型config.readback。展示名称不再作为原生运行约束；非空Harness/Skill/variables仍需真实回读，不从期望补齐。旧试次保持冻结expectedConfig。空期望无可核验约束，config-unverified。策略版本effective-fields-v2。

Judge可配置本机HTTP provider配置引用（AI_JUDGE_PROVIDER_CONFIG_URL、AI_JUDGE_PROVIDER_ID、AI_JUDGE_MODEL）；运行时在内存读取既有凭据，不复制到本地.env或证据。预检仍只证明协议连接，图像盲测与质量校准另列。上游错误正文不进入Judge错误信息。

原生流式Trace按部件ID和阶段去重，工具事件包含callId。trace-metric@1.2.0工具计数合并同一callId的起止，并包含只观察到完成状态的调用；旧无callId事件继续按start计数。历史评价版本保留。

trace-metric@1.3.0：estimated_tokens规则优先使用所有已启动尝试的已归档实际Token总和，证据source=observed_tokens、ref=usage:observed_tokens；若任一尝试用量未知，总量保持未知，仅在原规则明确允许且Trace存在估算时使用标明的估算。没有观测不填0，已观测0可保留。评价bundle/input增加observedTokens；复评新增评价版本，不改原结果或执行尝试。

Judge正式准入：vlm-judge/screenshot-judge@1.1.0证据包含calibration状态。只有实际模型与实际Rubric匹配经核验的批准策略，才标approved并记录policyId/auditSha256/judgeId/rubricHash；其他保留参考观测，正式覆盖与判定保持待核实。GET /api/operations增加judgeCalibration:{status,policyId,issue}，配置状态支持内存provider引用。正式预检增加judge.calibration，未批准则失败且不调用Judge。AI_JUDGE_CALIBRATION_POLICY指定已签审策略，详见JUDGE_CALIBRATION。策略加载只核验已有材料，不生成审批或真实调用。

OctoAgent取消确认：适配器的session.end新增remoteAbortAcknowledged（boolean；尚无会话时null），表示远端abort HTTP是否成功，不等于任务正常完成。取消失败/连接异常保留false。仅本地aborted不足以证明远端取消；实测脚本另查busy前态和idle/状态表清除。未知取消用量不填0。

任务审核证据（CP-011）：fixtures响应增加archiveRef、definitionHash、taskSnapshotRef、evaluatorVersions、原文件samples和完整results。审核绑定不可变验证包；checked/published重新核对定义、样例、截图、附件及评价器版本，失效返回409。reviewerType为human/ai/unspecified，省略为unspecified。GET /api/tasks/:id/reviews?version=N读取精确版本审核历史。GET /api/benchmarks的published按独立任务ID跨历史版本统计；versionCount/publishedVersionCount统计版本，最新草稿不掩盖旧发布，行publishedVersion提供旧版本入口。重新验证撤销当前状态，历史审核和验证包仍保留。

Trace脱敏（CP-013）：tokens与estimatedTokens确切字段的有限非负数保留，便于追溯预算判定；字符串、非法数字、对象及其他凭据键仍脱敏。旧误脱敏记录不回填。预算故障只用独立实验监测阈值，不改变unlimitedTokens选择。

退化确认（CP-014）：POST /regressions除任务/重复配对外，必须满足非空相同policyHash，且可信passed→failed，或双方formal且有限score下降；其他400。比较页使用同一资格计算。确认绑定核验过的具体evaluation run，不以再次查询最新报告替换。可信执行失败可无完整数字评分，仍可按判定确认。

Judge规则阈值（CP-016）：vlm-judge/screenshot-judge@1.2.0可在params设置minimumRating（有限0~5，含边界）。以5×rating/ratingMax归一后比较，原量表观测保留；reason证据增加decision:{minimumRating|null,normalizedRating,scale:"0-5",passed}。未设置保持旧评分完成语义。非法阈值在任务导入/验证时报错，运行评价skipped且不调用模型；非法评分也不产生观测。低于阈值的未批准Judge仍只能作参考，不能绕过正式校准门禁。AUTONOMY@4、ROBUST@2采用最低3分，新任务仍草稿。

token-cleaning-check@1.0.0：params为{path,reference,mode:records|report}。reference须为冻结附件并匹配SHA256。first-id-then-repair-v1先保留各有类型id首条，再将空/非字符串team填未分配、非数值或负tokens填数字0；保留name/month及其他合法原值。records模式按id逐字段严格比较id/name/team/tokens/month，忽略顺序但拒绝重复、遗漏、额外与错值。report模式精确比较total/duplicatesRemoved/fixed/remainingInvalid，fixed只计保留行被修复字段，允许额外解释。参考无效skipped，输出缺失/非法/不符failed，无法读取输出skipped；证据记录原参考hash和规则版本，不泄露期望答案到Agent输入。ROBUST@3追加这两条关键规则，仍未发布。

执行工作区（CP-019）：EVAL_WORKSPACE_ROOT可指定仓库外执行根；未设置兼容当前dataDir/workspaces，数据/证据归档不移动。GET /operations的configuration.workspaceRoot显示实际执行根。真实适配器预检新增workspace.isolation：开发仓库内路径formal失败/debug警告，realpath规范化防符号链接绕过；路径无法核对失败。workspace读写探针改在实际执行根。外置目录不提供OS权限沙箱，旧试次workspaceDir不迁移或删除。

原生用量（CP-022）：未完成assistant初始化0不建立已观测用量；完成步骤报告0保留，有限正值继续预算监测，用户消息不贡献模型用量。旧误计有独立勘误时按未知解释，不覆写历史。native assistant明确错误且不busy/retry时以infra_error收敛，Trace reason=native-assistant-error；保留abort确认，不存上游错误正文。

### 任务版本覆盖元数据

任务YAML可选 `coverage`，提供时必须完整声明 `primary_capability`、`framework`、`language`、`family`、`source_id` 五个非空字符串（拒绝此对象的未知字段）。API返回的 TaskVersion 对应为 `coverage: {primaryCapability, framework, language, family, sourceId}`。例如：

```yaml
coverage:
  primary_capability: interaction
  framework: vanilla-dom
  language: javascript
  family: project-ui-component-template-v3
  source_id: internal-ui
```

这些是作者声明的任务覆盖分类，不是Agent实际配置或素材权利批准。旧版本缺省该字段，不推断或补写。修改分类通过现有创建新任务版本接口；实验继续引用原冻结版本，审核样例定义hash包含分类，新分类须重新核验。来源登记与候选库状态仍由来源/审核接口管理；本字段不替代许可审核或发布状态。

### invoice-reconciliation-check@1.0.0

客观对账规则参数为 `{path, reference}`：reference必须是任务冻结附件且SHA256匹配。输入包含固定asOf、invoices（id/customer/due/amountCents）和payments（id/invoiceId/amountCents/status=posted|void）。整数分金额、有效ISO日期、唯一ID和付款关联须合法；缺失、损坏、重复、孤立付款或安全整数溢出使规则skipped，不算Agent失败。

评价器按公开口径归集posted付款，计算非负欠款/超付和严格早于截止日的逾期，按发票ID排序。输出JSON与规定结构和逐字段值严格相等（不接受额外字段、字符串金额、错序或漏行）。输出缺失/无效/错误为failed，产物存在但无法读取为skipped。证据包含输入hash、规则契约、匹配状态和预期发票数，不把推导答案加入Agent附件。

执行尝试快照中的 `usage.observedTokens` 可保留中断前已观测的部分Token，独立于 `usage.tokens` 总用量。OctoAgent取消/异常退出若只有部分观测，保留observedTokens及durationMs而不填tokens；无观测保持缺省，不填0。报告正式用量与成本不能用observedTokens冒充完整总量，未完成账单仍未知。历史快照不回写；事后从原生会话读取的已完成步骤用量只能作为单独补充证据。

任务来源与家族一致性：`POST /benchmarks/import` 中若任务含coverage，coverage.family/sourceId必须分别匹配该次登记的family/source.id，冲突400且不导入。来源ID与family输入去首尾空白。通用`POST /tasks/import`与`PUT /tasks/:id`填写coverage时，sourceId必须已登记；前者按既有批量接口将失败放入errors，后者400。

所有导入入口均检查历史来源登记和版本coverage中的家族，禁止跨集合；同任务ID的不同版本也不能移动到其他集合。新版本显式更改家族可在本集合进行，会同步该版本来源元数据并置draft，不改旧版本。通用导入若省略coverage，会继承同ID已有来源登记；全新旧式任务没有分类时保持未声明，不推断家族独立或已审权利。上述结构一致性不替代实际素材家族/许可和业务审核。

### inventory-replenishment-check@1.0.0

参数 `{path,reference}`，reference为SHA256匹配的冻结库存输入。公开合同按固定asOf的UTC自然日归集闭区间[asOf,asOf+leadDays]预计到货，过期或晚到不计；available=onHand-reserved，target=dailyDemand*(leadDays+safetyDays)，缺口截到0。只有缺口大于0才按ceil(max(shortage,minOrder)/packSize)*packSize下单；金额是整数分，按SKU排序严格匹配规定JSON结构/类型/各字段与汇总。

来源缺失/hash不符、非法日期/整数、重复SKU或到货ID、预留超过现货、packSize为0、算术溢出均为skipped；错误/缺失输出为failed，已存在但无法读取输出为skipped。证据记录参考hash和契约inventory-window-pack-minimum-v1，不把推导答案加入附件。不从此固定规则推导真实采购建议。

### 实验导出报告实际分母（JSON/HTML）

`GET /experiments/:id/report?format=json|html`保留原experiment/profile/trials，并新增summary及按冻结计划枚举的pairs；每个trial显式绑定同次查询的evaluationRunId/report，附精简attempts（序号/状态/usage）。导出仍是当前最新评价快照，不覆盖旧导出。

- plannedTrials按冻结任务×重复×变体计算；createdTrials、completedTrials（执行done）、executionFailedTrials、abortedTrials、budgetExceededTrials、terminalTrials分别统计，取消不冒充完成。executionAttempts含正在执行的未落盘尝试，recordedAttempts仅已归档尝试。
- evaluatedTrials、pendingEvaluations、decidedTrials（可信passed/failed）、formalScoredTrials（formal且有限数值）、passed/failed/unverified及decisionCoverage分开。可信执行失败可无正式数值分；evidenceCoverage无评价样本为null。HTML非正式得分标“参考”。
- plannedPairs按冻结任务/版本/repeat与首变体对每个候选计算，未创建试次亦保留计划槽。validPairs是同非空策略的可信判定配对，numericPairs进一步要求两边正式有限数值。pairs保留实际trial/evaluation IDs、delta、regression、invalidReasons及numericInvalidReasons；缺冻结版本/缺试次/缺评价/未核实/缺策略/策略不同比较分别说明。
- knownObservedTokens是已知完整或部分观测之和；totalTokens只在所有实际尝试均done且总用量已知时给数值，其他为null。旧未完成零占位不作为观测。monetaryCost仍null；只有总Tokens和冻结单价齐备才给estimatedCost，估计不等于账单。

这些统计不替代全量实验或低样本结论审核。结构和历史源数据均保留，导出前可用不同格式交叉核对计数。

### timesheet-union-check@1.0.0

参数 `{path,reference}`，reference须为SHA256匹配的冻结工时输入。固定UTC分钟精度半开窗口，按员工分别合并裁剪后的班次并集；休息亦取并集，只扣与班次并集的交集。paid=worked-unpaid，overtime=max(0,paid-个人regularLimitMinutes)，payCents=(paid+overtime)*rateCentsPerMinute。保留零工时员工，按employeeId排序，输出结构/类型/逐行/汇总精确匹配公开合同。

未知或重复员工/事件ID、非法日期/窗口/区间、非整数或安全整数溢出、参考缺失/hash损坏均skipped；输出缺失/错误为failed，已有但不可读输出为skipped。证据包含参考hash与clipped-union-intersection-pay-v1契约，推导答案不作为附件。本固定公式是合成任务规则。

### dependency-schedule-check 1.0.0

评价器参数为`{path, reference}`，reference必须绑定任务附件及冻结SHA256。内部无限资源CPM图由`tasks:[{id,durationMinutes,dependsOn}]`组成。输出严格比较`projectDurationMinutes`、按ID排序的`records`（taskId/earliestStart/earliestFinish/latestStart/latestFinish/totalFloat）和所有零松弛`criticalTaskIds`。无后继任务共享项目截止时间，零时长与孤立节点保留。循环、未知/重复依赖或身份、不安全整数属于参考缺证据；错误/缺失产物失败，输出不可读缺证据。不是资源受限排程或执行轨迹评价。

### 冻结输入的跨集合隔离

来源导入、通用任务导入和PUT任务新版本统一拒绝：任一附件SHA256已经出现在其他taskSetId的任一历史版本。换路径、任务ID或家族不能绕过；同集合共享不拒绝。错误包含“附件内容不能跨任务集”及SHA256，不返回附件正文。来源导入HTTP400整批拒绝；通用导入按项记录errors且该项不写入；PUT HTTP400不创建版本。此项为保守字节隔离，不证明语义家族隔离或历史数据已修复。

### runtime-config-check 1.0.0

参数`{fields:["harness","skill"]}`可选择harness/skill/variables的非空不重复子集。仅从Worker提供的trial.expectedConfig/actualConfig读取：各选中字段须是非空对象并深层一致，且trial.configCheck=ok才通过。缺冻结期望/实际回读/平台确认skipped；实际深层不符failed。证据仅记录字段名/不一致字段/确认状态，不保存配置值。产物中的config.applied或Trace自述不能代替回读。`POST /tasks/:id/fixtures`不具备运行时试次上下文，含此必需规则的任务在纯产物fixture中保持缺证据，不伪造正式通过。

### css-variable-check 1.0.0

浏览器参数含`variableProbes:[{variable:"--accent",value:"#7c3aed",expectedStyles:[{selector:"h1",property:"color",value:"rgb(124, 58, 237)"}]}]`，探针非空且最多20个，只接受CSS自定义变量名。每个视口在documentElement上临时以important覆写变量，核对唯一匹配元素的真实getComputedStyle，再在finally恢复原内联值与优先级；未有原值时移除覆写。不匹配/多个元素失败，缺浏览器能力仍缺证据；原有render/design-system等模式不应用变量探针。不能把声明变量或注释出现名称当作实际响应。

### 运行时配置预检

实验预检对`runtime-config-check`规则使用冻结变体Agent快照及同一变体variables，经与执行一致的buildExpectedConfig构建期望。规则参数无效或选中期望字段不是非空对象时，返回`runtime-config.expected`：debug warning、formal failed；字段齐全仅表示可尝试运行，消息明确实际生效仍须回读。消息不包含配置值。只有`css-variable-check`的任务也属于浏览器依赖，启动预检不能遗漏Chrome探测。正式启动仍执行预检，debug诊断不因此被改为强制阻断。

### Judge调用归档（vlm-judge/screenshot-judge 1.3.0）

运行时以外层fetch观察器包装既有Judge客户端，保持请求及评分解析不变。每条评价的`judge-call:N`日志记录客户端HTTP尝试的请求体SHA、状态、时长、成功响应SHA/引用、提供方响应ID/实际模型和`usage.total_tokens`（缺失或非法为null）。只归档2xx原响应，HTTP失败不保存正文；不归档提供方配置GET、地址或请求头。网络/解析失败仍保留可取得的调用证据，旧stub没有真实调用记录。

这些是客户端观测，不证明提供方账单；金额及未知用量保持null，Judge用量独立于Agent执行尝试。原有报告的执行Token不自动变成Agent+Judge总量，旧缺失用量不回填。运行时评价新版本保留历史，校准门禁不因归档而改变。

### 导出报告的Agent/Judge计量范围

`summary.agentKnownObservedTokens/agentTotalTokens`为执行尝试，`judgeKnownObservedTokens/judgeTotalTokens`为全部已持久化历史评价（含复评），不是只取最新评分。每个试次`judgeUsage`列出历史评价ID、规则、客户端尝试和响应引用。旧Judge规则缺归档、调用Token未知或评价作业pending/running时，Judge总量和归档合计保持null；没有Judge规则且历史上下文完整时可明确0。当前任务版本缺失也不能推断0。

`combinedKnownObservedTokens`仅已观测部分，`combinedTotalTokens`仅在两侧完整时给值。`usageScope=persisted-execution-attempts-and-evaluation-history`，明确排除预检探针、校准及未记录的提供方内部重试，不证明完整账单。`monetaryCost`仍null。兼容旧字段`knownObservedTokens/totalTokens/estimatedCost`仍为Agent执行范围；不能把这些旧字段当Agent+Judge总量。JSON/HTML均明确展示范围与缺口，读取不覆盖历史评价/尝试/基线。

### 持久化运行时试次审核材料

`POST /tasks/:id/fixtures`可传`{version,goodTrialId,bad?,badCases?}`。goodTrialId必须来自本库相同任务版本、done且configCheck=ok的试次，冻结变体适配器须octoagent/http-bridge；Demo/未知来源、缺非空期望或实际回读均拒绝。当前仅用于含runtime-config-check的任务。good产物直接从该试次最终归档读取并核验hash，仅支持UTF-8；请求不得同时传非空good替换，路径有不同字节的多个版本也拒绝。

服务端为原产物生成保留名`bad:runtime-config-mismatch-controlled`，只在评价内复制并变异实际配置，不写回原试次；明确标注`controlled-config-mutation-not-real-agent-failure`。其他产物负例沿用原运行时上下文，不接受请求自填实际配置。runtimeSource记录源试次、适配器、配置/产物状态指纹及描述符归档引用，不导出配置值。新checked/published转换重新核对源DB/归档与指纹，改变后拒绝；不自动回写历史审核。

纯产物good/bad旧调用保持兼容，仍不能满足Harness必需运行时回读。`taskFixtureCurrent`对runtimeSource包需传第五参数EvalDB，否则返回false；普通旧包不受影响。此来源是本机持久化执行记录，不是独立提供方签名认证；测试构造记录不能当真实Harness验收。

### 原生OctoAgent配置支持范围

原生适配器支持`agent.harness={system:"非空覆写文本",agent:"原生Agent名称"}`子集，两键可单独使用；system最长12000字符，agent为1–64位ASCII字母/数字/下划线/短横线，不接受额外键。向每次prompt_async发送明确选择的agent与system。新实验冻结期望规范为`harness.systemSha256`，完成后只从原生user消息system字段计算实际hash：缺失或多消息冲突不由期望补齐。模型/提供方仍从assistant元数据回读，附harnessReadbackSource。实际配置/配置回读Trace不复制system正文；原始Agent配置仍按既有规则保存，勿放凭据。旧实验期望不回写。

其他非空Harness键、未支持格式的Skill及variables当前未实现逐试次注入，原生适配器在创建会话前返回unsupported_config（零HTTP，不作为infra重试）；预检debug警告/formal失败。可使用明确支持对应协议的HTTP Bridge，不能声称原生支持全部配置。extra.skills客户端声明或用户消息里的“已加载”文字不当作真实Skill证据。

### 冻结本地原生Skill子集

原生配置支持`skill={entries:[{name,path,contentSha256}]}`，最多5个唯一小写ASCII名称，path固定`.agents/skills/<name>/SKILL.md`，contentSha256是修剪后的正文SHA256。当前输入格式限定LF、两行name/description frontmatter及非空<=24000字符正文；文件本身也须匹配任务冻结inputManifest，拒绝越界符号链接和缺文件。

模型提交前还会调用本机GET /skill，核对注册来源路径和正文；随后在任务文本中明确要求调用原生skill工具。只有assistant的已完成skill ToolPart、匹配input/metadata名称、试次内本地目录和原生格式正文才产生实际skill.entries回读。user激活记录、extra.skills声明、单纯文件读取不算；缺真实加载则配置不匹配，不能正式通过。配置回读只保存路径/名称/内容hash，不复制正文。

非空本地Skill必须显式指定harness.agent。模型提交前GET /agent要求唯一、非隐藏、primary/all档案，并按原生最后匹配规则确认全部Skill为allow；deny/ask/未知模式均拒绝。预检debug警告/formal失败，执行端invalid_config且不创建会话。实际harness.agent只从全部assistant元数据一致值回读，不从请求补值。该检查不代表其他工具权限齐全。CP-065真实octo_insight联合回读匹配；探针产物字段层级失败，整体正式50分失败，原记录保留。

### 团队月度Token精确汇总

评价器`team-token-summary-check@1.0.0`的参数为`{path,reference}`。reference必须为任务冻结附件，hash或源数据异常记skipped；缺输出/JSON错误/逐项不匹配记failed。按两个指定月份的团队并集汇总，缺月填0，零用量仍计员工；排名含零团队，按本月量降序/团队名Unicode升序。growthBasisPoints使用整数BigInt计算，四舍五入半数远离0，前月0一律null；输出完整结构及类型严格相等，未知与0分开。旧任务与评价不重写，v2替代v1数量及首行检查仅对新实验生效。

浏览器步骤新增向后兼容的`action:"text-equals"`：必须明确传字符串`value`（允许空字符串），通过元素DOM `textContent`精确相等校验，不使用Playwright文本伪类，适用于`title`等不可见元数据。旧`text`仍为包含比较，旧参数、评价版本与结果不变。可见业务内容仍需独立`:visible`约束，精确DOM文本不代表元素可见。

### 四个独立合成业务评价器

新增`subscription-proration-check`、`tiered-billing-check`、`quota-allocation-check`、`business-sla-check`，版本均为1.0.0，参数统一`{path,reference}`。只从任务冻结附件计算期望，核验源字节SHA；输入/计算损坏记skipped，输出缺失、非JSON或完整结构/类型/顺序不符记failed。新`frozen-json.ts`辅助器仅用于四个新评价器，未改变既有评价器和历史结果。

- 订阅补差：UTC实际周期天数，分别半分向上舍入旧额抵扣与新额，再求带符号差额；周期末剩余0天，收款与退款分开汇总。
- 阶梯计费：边际区间逐档累进，折扣只作用用量费，基础费不打折，折扣后计税并逐账户舍入，不代表真实收费/税务政策。
- 整数配额：最大余数法，整数除法与余数精确运算；平局按ID，不以输入顺序或浮点近似决定；零权重保留，分配守恒。
- SLA：给定UTC周历/停工日与工作区间消耗分钟，恰好闭工保持闭工时刻、0时长原样立即到期，不推断地区节假日或时区制度。

金额、基点及配额中间乘法使用BigInt，最终JSON数值超安全整数范围时拒绝产生期望分数。四个任务输入均为独立内部合成家族，与外部75题来源目标分开计数。

内部归档审计可用`new EvalDB({path,readonly:true})`读取既有数据库：不创建目录/空库，不运行schema升级，拒绝SQL写入，并保留原有领域读取映射。缺失归档或不兼容schema须作为审计失败处理，不能自动修库或以空数据替代；默认读写模式和HTTP接口不变。

### 原生scripted轮次归档

任务可选`execution.checkpoint_paths`（领域模型为checkpointPaths）：1–10个唯一安全相对文件路径，不支持通配符/越界/符号链接，须明确列在required_outputs或entry_file；仅支持scripted及1–10个非空after步骤。旧任务未设置时不采集额外快照。预检仅原生OctoAgent可用，其他适配器拒绝执行；配置本身不代表已完成归档。

原生适配器在本轮助手真正终止且idle之后调用worker边界，等待文件字节与受保护Trace落盘后才发送后续消息；普通after也须观察到新的助手消息才能完成新轮，不能复用旧终止信号。首轮归档每文件上限1MiB，约束会注入首轮公开提示。归档不把后续reply或评价规则提前发送给Agent。

worker在内容寻址存储保存非最终产物（phase=scripted-turn-N），逻辑路径`__eval_checkpoints__/turn-N/<原路径>`不写回Agent目录。新Trace类型artifact.checkpoint仅worker可生成，适配器同名事件被忽略，Trace只保存文件ID/路径/大小/SHA与缺失/错误，不复制正文。所有归档写入仍经过作业租约检查；取消或归档失败不得发下一轮。Agent目录的同名保留前缀被排除，不作为可信归档。产物读取先匹配完整路径，普通后缀匹配不读取受保护快照，以免用历史版本替代最终结果。

已知未完成项：原生agent_asks尚无真实提问响应协议实现，当前在模型提交前unsupported_config拒绝，预检debug警告/formal失败，不再静默当after；语法保留供后续实现。轮次归档的真实双轮任务及对应运行时审核入口仍需实际验收，不从单元构造记录推导完成。

CP080新增release-change-check 1.0.0（params.reference、check=final/history/preserved）：从hash核验初始附件和冻结after文本的唯一change_request推导前后状态，不从Agent自报历史求参考。history/preserved仅接受worker事件所绑定的intermediate原字节、ID/SHA/phase及实际双轮顺序/回复hash/configok。缺少或不可读过程证据skipped；观察到首轮缺产物/越界、错误首轮、错误最终内容或notes字节改写failed。仅final通过不够正式准入，三条均required。暂不支持将该任务以无Trace的纯文本fixture认作完整审核通过。

CP080：POST /tasks/:id/fixtures 的goodTrialId支持release-change-check原生试次。服务从持久化库读取原始intermediate归档及最小过程事实；请求不能覆盖保留命名空间。每个负例继承原始过程，另生成checkpoint-content-controlled：只在内存副本改写首轮notes并同步受控元数据，从而验证history/preserved会拒绝，明确不是实际Agent失败。源试次、Trace、产物及报告不变。runtimeSource.stateSha256额外绑定原始受保护元数据和最小Trace，后续变更使审核过期。旧runtime-config包的指纹/变异标签保持兼容。无来源Trace的纯文本包仍不能通过过程审核。
