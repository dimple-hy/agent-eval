# OctoAgent 测评平台 (V0.2)

Agent 能力测评平台:任务导入 → 实验创建 → Demo/真实 Agent 执行 → Trace/产物采集 → 客观+AI 评分 → 实验对比 的最小可信闭环。

依据 `docs/OctoAgent-Eval-开发方案.md`(V0.2 落地版)实现;运行时使用 **Bun**(替代方案中的 Node),前后端契约见 [`docs/API.md`](docs/API.md)。

## 目录结构

```
packages/
  protocol/       领域类型 / 19 指标 V4.0 口径 / Trace / 队列 / 端口契约(§5-§12)
  task-schema/    任务 YAML Zod 校验 + 附件 sha256 解析(snake_case → camelCase)
  evaluator/      评价器(文件检查 / JSON 断言 / 文本断言 / 产物清单 / Trace 统计 / VLM Judge)
  scoring/        加权评分 + 证据覆盖率 + 复评一致(§11.2)
  adapters/       Demo Agent / OctoAgent API 适配器 / HTTP Bridge
apps/
  server/         Express + SQLite(bun:sqlite)+ 进程内队列 + 调度器(端口 4310)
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

环境要求:仅需要 [Bun](https://bun.sh) ≥ 1.2(本仓库在 bun 1.3.13 验证)。

```bash
bun install          # 安装依赖(workspaces)
cp .env.example .env # 可选:配置端口 / OctoAgent 地址 / AI Judge
bun run seed         # 初始化 data/eval.db:内置评分档 + 7 个 Demo Agent + benchmarks 任务
bun run dev:server   # 后端 http://localhost:4310
bun run dev:web      # 前端 http://localhost:5173(/api 代理到 4310)
```

验证:

```bash
curl http://localhost:4310/api/health
curl http://localhost:4310/api/selfcheck   # 复评一致率 / Trace / 产物采集率
bun test             # 全量测试(38 项,含闭环集成)
bun run typecheck    # 全仓 TS 检查
```

## 快速闭环(Demo 模式)

1. 打开 `http://localhost:5173`,进入「任务」查看 `benchmarks/` 导入的 9 道任务。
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

- **运行时**:环境无 node/npm,统一使用 Bun(1.3.x)。`bun test` 替代 Vitest,`bun run` 替代 npm scripts;代码与测试用例按 Vitest/supertest 的 API 编写,迁移成本极低。
- **SQLite**:用 Bun 内置 `bun:sqlite` 替代 better-sqlite3(接口内聚在 `apps/server/src/db.ts`,可替换)。
- **AI Judge**:未配置时走确定性 stub(`AI_JUDGE_STUB_MODE=skip|score`),`vlm-judge` 评价标记为 `skipped`,不进正式分。配置 OpenAI-compatible 地址后自动切换真实评审。
- 其余(数据模型、状态机、API、评分口径)与方案一致。

## 测试

- `tests/unit/` — 表达式解析、评分引擎(含复评一致)、任务 schema、产物分类、配置校验状态机、OctoAgent 适配器(Bun.serve mock)。
- `tests/closed-loop.test.ts` — 导入 → 建实验 → Demo 执行 → 客观评分 → A/B 差异 → 复评一致 → selfcheck 100% 的端到端闭环。
