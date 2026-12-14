# OctoAgent 测评平台 (V0.2)

长程开发与跨会话接续请从 [AGENTS.md](AGENTS.md) 和 [长程任务文档入口](docs/long-running/README.md) 开始。最新任务状态、检查结果及阻塞分别见 [TASKS](docs/long-running/TASKS.md)、[PROGRESS](docs/long-running/PROGRESS.md)、[KNOWN_ISSUES](docs/long-running/KNOWN_ISSUES.md)；最终目标见 [GOAL](docs/long-running/GOAL.md)，所有模块均为其实现任务。

Agent 能力测评平台:任务导入 → 实验创建 → Demo/真实 Agent 执行 → Trace/产物采集 → 客观+AI 评分 → 实验对比 的最小可信闭环。

建设目标见 [建设方案与实施计划](docs/OctoAgent-Eval-建设方案与实施计划.md)，当前实现与真实验收状态以长程文档为准；运行时使用 **Bun**(替代方案中的 Node),前后端契约见 [`docs/API.md`](docs/API.md)。

## 目录结构

```
packages/
  protocol/       领域类型 / 19 指标 V4.0 口径 / Trace / 队列 / 端口契约(§5-§12)
  task-schema/    任务 YAML Zod 校验 + 附件 sha256 解析(snake_case → camelCase)
  evaluator/      评价器(文件检查 / JSON 断言 / 文本断言 / 产物清单 / Trace 统计 / VLM Judge)
  scoring/        加权评分 + 证据覆盖率 + 复评一致(§11.2)
  adapters/       Demo Agent / OctoAgent API 适配器 / HTTP Bridge
apps/
  server/         Express + SQLite(bun:sqlite)+ 持久化作业队列 + 调度器(端口 4310)
  web/            Vue3 + Vite + Element Plus + ECharts(端口 5173,/api 代理到 4310)
workers/
  execution-worker/  执行:工作空间准备 / 超时 / infra 重试 / 状态机 / 产物扫描 / Trace 脱敏
  evaluation-worker/ 评价:跑评价器 → 观测/证据 → 综合分 → 落库
benchmarks/       dev / regression / hidden 三套样例任务(YAML)+ assets
rubrics/         AI Judge 评分 Rubric(markdown)
tests/           单元 + 集成闭环测试(bun test)
docs/            API 契约(前后端共用)
```

## 快速开始

运行时使用 [Bun](https://bun.sh)，packageManager 声明 1.3.13；当前检查环境为 1.4.0，跨版本兼容尚未验收。

```bash
bun install --frozen-lockfile # 安装锁定依赖(workspaces)
cp .env.example .env # 可选:配置端口 / OctoAgent 地址 / AI Judge
bun run seed         # 初始化 data/eval.db:内置评分档 + 7 个 Demo Agent + benchmarks 任务
bun run dev:server   # 后端 http://localhost:4310
bun run dev:web      # 前端 http://localhost:5173(/api 代理到 4310)
```

验证:

```bash
curl http://localhost:4310/api/health
curl http://localhost:4310/api/selfcheck   # 复评一致率 / Trace / 产物采集率
bun test             # 全量测试（含闭环集成与任务库工作流）
bun run typecheck    # 全仓 TS 检查
```

## 快速闭环(Demo 模式)

1. 打开 `http://localhost:5173`,进入「任务」查看 `benchmarks/` 导入的任务。
2. 新建实验:选任务(如 `DESIGN-L3-001`),变体 A 用 **Demo Agent·正常**,变体 B 用 **Demo Agent·数据缺陷**。
3. 启动实验,等待全部 trial 完成。实验详情与「对比」页展示两组的综合分、维度得分、Q02 正确性差异。
4. Demo 是无外部依赖的确定性执行(不用 LLM、不用 AI Judge),用于 CI 与联调演示。

Demo Agent 故障模式(通过变量 `variables.demo.mode` 或 Agent 配置 `harness.demoMode`):

| mode | 表现 |
|---|---|
| `default` | 正常完成,全部断言通过 |
| `missing-output` | 漏交一个产物(Q04 完整率下降) |
| `partial` | 只交入口文件 |
| `wrong-data` | 数据量不足(违反 Q02 断言,评分明显下降) |
| `slow` | 完成但耗时偏高(E01 下降) |
| `timeout` | 持续运行直到 worker 超时中止 |
| `error` | Agent 执行失败,但保留已产出成果照常评价(failed 终态) |
| `config-mismatch` | 回读配置与期望不一致(config-check=mismatch) |

## 核心口径(与开发方案一致)

- **版本不可变快照**:任务按 `id+version` 入仓,重复导入跳过;Agent 配置在创建实验时冻结为 `configSnapshot`,历史可追溯。
- **失败分类**:`infra_error` 可重试(≤ `max_infra_retries`);agent 失败保留产物并照常评价。
- **证据覆盖率**:综合分仅对 `coverage=scored` 的指标加权;覆盖率 < 100% 时给出参考分(`formal=false`),不视为正式通过。
- **19 指标 V4.0**:Q(质量)/A(自主)/E(效率)/R(鲁棒)/I(交互)五维,权重合计 100,综合分 0-100,`passScore` 默认 70。
- **复评一致**:观测的 `scale` 随观测入库,评分纯确定性;`/api/selfcheck` 持续校验「重算分 = 已存分」。
- **Trace 脱敏**:递归打码 `token/secret/api_key/authorization` 等字段、截断超长字符串(§10)。
- **配置校验**:expected 全部键存在且相等 → `ok`;缺键/值不同 → `config-mismatch`;读不到回读配置 → `config-unverified`。

## 与开发方案的差异

- **运行时**:统一使用 Bun。`bun test` 替代 Vitest,`bun run` 替代 npm scripts;代码与测试用例按 Vitest/supertest 的 API 编写,迁移成本极低。
- **SQLite**:用 Bun 内置 `bun:sqlite` 替代 better-sqlite3(接口内聚在 `apps/server/src/db.ts`,可替换)。
- **AI Judge**:未配置时走确定性 stub(`AI_JUDGE_STUB_MODE=skip|score`),`vlm-judge` 评价标记为 `skipped`,不进正式分。配置 OpenAI-compatible 地址后自动切换真实评审。
- 其余(数据模型、状态机、API、评分口径)与方案一致。

## 测试

- `tests/unit/` — 表达式解析、评分引擎(含复评一致)、任务 schema、产物分类、配置校验状态机、OctoAgent 适配器(注入 fetch 的协议测试)。
- `tests/closed-loop.test.ts` — 导入 → 建实验 → Demo 执行 → 客观评分 → A/B 差异 → 复评一致 → selfcheck 100% 的端到端闭环。

## 浏览器评价与任务集管理

当前任务库包含 20 道任务（dev 17、regression 2、hidden 1），新增邮箱校验、选项卡、弹窗、筛选、分页、搜索、计数器和折叠面板八道交互题。120 道为建设目标。公开数据集尚待导入和审核。

`npm start` 会先构建 Vue 前端，再启动同端口服务。默认地址为 `http://localhost:4310`。开发模式继续使用 `bun run dev:server` 和 `bun run dev:web`。端口已被占用时可通过根目录 `.env` 的 `PORT` 指定服务端口。

浏览器评价使用 Playwright Core 和本机 Google Chrome。可在 `.env` 设置 `EVAL_CHROMIUM_PATH` 指向 Chromium 可执行文件。页面依赖应包含在产物中，评价浏览器只读取当前任务的归档文件。评价器包括 `render-check`、`browser-assert`、`responsive-check`、`accessibility-check`、`design-system-check`、`visual-compare` 和 `screenshot-judge`。像素比较必须显式提供参考图和阈值，截图 Judge 需要配置支持图像输入的模型。

Benchmark 管理页支持包含来源、修订版、许可、页面家族与 Base64 附件的 JSON manifest。导入后验证正确及缺陷样例，再经人工审核发布。来源许可由导入者确认。源任务经修改后应使用内部任务 ID，并保留原任务引用。

验证命令如下。

```bash
bun run check                # 后端、共享包、Vue 类型检查与生产构建
bun test                     # 业务路由、执行、评分和回归测试，先完成生产构建
bun run benchmarks:validate  # 任务 YAML、附件与评价器检查
bun run test:browser         # 真实 Chromium 正确／缺陷页面交互验收
bun run test:http            # 已启动服务的页面、资源与接口检查
```

业务路由测试使用进程内 HTTP 请求，适配器测试注入 fetch，验证路由、协议和状态处理。真实端口与 Chromium 验收通过独立命令执行，失败保留非零退出码。


## 任务库与可信实验流程

任务与 Benchmark 已合并为「任务库」，依次通过任务列表、来源管理、验证与发布维护题目。
正式实验只使用已发布版本和真实 Agent；调试实验可使用草稿与 Demo。任务版本在创建时冻结，复制时可选择按原快照复现或使用最新配置。

「运行状态」提供所选任务依赖诊断和真实 OctoAgent 接入验收。接入验收调用模型，验证随机输入读取、输出采集和配置回读；能连接服务并不等于验收通过。
评分证据页解释得分与待核实原因；回归问题可直接创建关联复验实验，完成后选择关联结果关闭。

更新后重启后端并刷新页面。数据库启动时自动增加实验用途字段，已有实验按调试实验保留。
详细接口及边界见 `docs/API.md`。本轮工作流测试位于 `tests/workflow.test.ts`。

任务表单支持新建、编辑验收规则与上传附件。实验可分别配置单次和整场预算（Token、墙钟时长与按填写单价估算的金额）；详情展示已采集用量与剩余额度。新增「趋势与报告」页，按可比评分口径展示趋势、失败原因与任务覆盖；实验详情可下载 HTML／JSON 报告。最新测试数量及结论见 [PROGRESS](docs/long-running/PROGRESS.md)，不以历史通过代替本轮验证。

八道交互题已升级为 v2，补充边界、实际内容与可见性检查。`bun run test:browser` 逐题运行正确、缺陷及缺失产物样例，并保存截图和 `summary.json`；浏览器不可用时退出非零并标为 blocked。`bun run test:browser --validate-only` 仅验证定义及内联脚本语法，不证明浏览器行为。`bun run benchmarks:audit` 重建 [任务覆盖审计](docs/long-running/BENCHMARK_AUDIT.md)。
