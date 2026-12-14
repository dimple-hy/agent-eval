# 开发运行与验收手册

CP-003 更新：当前 `.env.example` 已存在，复制前确认 `.env` 是否已存在，避免覆盖配置。类型检查和构建已通过，下面旧环境缺失及失败描述以 PROGRESS 最新记录为准。

`bun run test:browser` 现逐题运行八道交互题的正确、行为缺陷及缺失产物样例，保存截图、样例哈希、版本及逐规则结果。浏览器不可用时标 blocked 并非零退出。`--validate-only` 只检查定义、参数与内联脚本语法。`bun run benchmarks:audit` 重建任务覆盖矩阵。

`bun test tests/unit/queue-recovery.test.ts` 使用临时磁盘数据库验证运行时重建、取消、失联与重试耗尽、过期回写和评价历史。失联以过期认领时间注入，不证明真实进程 kill 或远端恢复已通过；测试清理临时数据。

CP-004：普通沙箱仍受限制，经环境权限审核后 HTTP、Chrome 与 OctoAgent 连接可用。不可把 CP-003 环境阻塞继续当成本轮结论。真实接入本轮提交一次，触发10000 Token上限，输出缺失且配置未核实，不是通过。证据见 PROGRESS。

新增命令：

- `EVAL_BASE_URL=http://127.0.0.1:14310 bun run test:ui --output <证据目录>`：以真实 Chrome 加载11个生产入口、记录页面运行错误、内部HTTP失败和截图。空库页面检查不覆盖所有交互。
- `bun run test:process --output <证据目录>`：脚本自行分配端口、创建隔离临时数据并启动 Bun 子进程，检查重复端口、完成后重启、运行中取消、SIGKILL和60秒自然租约到期；关闭全部自己启动的子进程，保留目录及证据。仅用 Demo adapter，不调用模型，不代替远端取消或恢复验收。
- `bun run benchmarks:audit --browser-evidence data/goal-acceptance/CP-004/browser/summary.json`：核对当前任务版本、正反例哈希及逐规则结果，再关联矩阵。省略参数只生成材料清单，不声明浏览器已通过。

新增客观材料与校准工具：

- `bun run test:task-fixtures --output <目录>`：当前运行HIDDEN-INSIGHT-001@2八组客观样例，模型规则不运行，不自动签审。
- `bun run benchmarks:audit --browser-evidence <summary.json> --task-fixture-evidence <summary.json>`：核对版本、输入/样例hash和规则结果后关联矩阵。
- `bun run judge:calibration-audit --input <manifest.json> --output <report.json>`：见[JUDGE_CALIBRATION](JUDGE_CALIBRATION.md)，核对已有标注与三次真实评分，工具不发起模型调用。
- `bun scripts/judge-vision-probe.ts --octoagent-url <本机服务> --provider <ID> --model <ID> --output <目录>`：一次真实随机图像盲测，仅内存使用现有凭据，需相应模型调用授权。
- `bun run test:octoagent --base-url <URL> --unlimited-tokens`：用户已于2026-12-11授权本轮真实验收不设Token上限，仍保留120秒时限。参数显式记录于summary；不变更任务默认预算。
- `bun scripts/real-business-smoke.ts --base-url <URL> --unlimited-tokens`：独立目录两条真实业务路径，原Agent不改，Insight另建本次试验配置；实际模型调用与重试计数按summary。
- `bun scripts/reevaluate-business.ts --data-dir <本次隔离业务目录>`：只接受real-octoagent-business来源，复用原产物和真实用量复评，不调用Agent/Judge，验证旧评价和尝试不变。

## 环境与配置

从仓库根目录执行。依赖由 Bun workspace 管理，packageManager 声明 1.3.13；本轮实际执行 Bun 为 1.4.0。当前没有完成跨版本兼容验收。安装按 `bun install --frozen-lockfile`，已有依赖无需每轮重装。

配置由 `apps/server/src/config.ts` 加载根 `.env` 并与启动环境合并，环境变量优先；空值按具体字段解析处理。不要打印 `.env`。当前 `.env.example` 存在，复制前避免覆盖既有 `.env`。

| 配置 | 用途 |
| --- | --- |
| `PORT` | 服务端端口，默认 4310 |
| `EVAL_DATA_DIR` | 独立数据目录，默认仓库 data |
| `OCTOAGENT_BASE_URL`、`OCTOAGENT_API_KEY`、`OCTOAGENT_WORKSPACE_ROOT` | 真实服务、鉴权和共享工作区 |
| `HTTP_BRIDGE_BASE_URL`、`HTTP_BRIDGE_API_KEY` | Bridge 接入 |
| `AI_JUDGE_BASE_URL`、`AI_JUDGE_API_KEY`、`AI_JUDGE_MODEL` | OpenAI-compatible Judge |
| `AI_JUDGE_STUB_MODE` | 未配置真实 Judge 时的 skip/score；stub 仅用于调试 |
| `EVAL_CHROMIUM_PATH` | 本机 Chrome/Chromium 可执行路径 |
| `EVAL_BASE_URL` | HTTP smoke 的被测服务地址；不是 OctoAgent 地址 |

修改配置后重启对应服务并重做预检。地址应从当前可用环境核对；历史 `127.0.0.1:54705` 仅是曾使用地址，不作为每台机器通用默认值。连接成功仍需配置回读和实际文件验收。

## 检查矩阵

| 命令 | 验证范围 | 不能证明什么 |
| --- | --- | --- |
| `bun run typecheck` | 根 TypeScript | Vue 生产构建和运行态 |
| `bun run check` | 根 TS → Vue 类型 → 生产构建 | 任一步失败即停止，不能推断后续通过 |
| `bun test` | 单元、进程内路由、Demo 闭环、注入协议等 | 真实远端模型或真实浏览器 |
| `bun run benchmarks:validate` | YAML、附件、评价器注册 | 业务审核与浏览器行为有效 |
| `bun run test:browser` | 八道交互题的真实 Chromium 正反例及缺失产物 | 真实 Agent 成功或业务审核发布 |
| `bun run test:http` | 已启动服务的页面、静态资源、接口与深链 | 全部 UI 操作及真实执行 |
| `bun run selfcheck` | 已落库评分等内部一致性 | 模型或业务答案正确；使用前确认目标数据目录 |

根 check 成功后再跑全量测试，避免测试读取旧 `apps/web/dist` 而误判新构建。当前基线失败见 PROGRESS，修复后再执行这一顺序。纯文档修改检查文件完整性、相对链接和 diff，不添加镜像实现的测试。

## 启动与 HTTP 验收

默认用户数据不要用来重置或故障注入。创建临时数据目录后，使用未占用端口；以下 14310 只是示例，须先确认未占用。

```bash
bun run build:web
EVAL_DATA_DIR="$(mktemp -d /tmp/agent-eval-acceptance.XXXXXX)" PORT=14310 bun run --cwd apps/server start
```

上面的启动进程保持运行，在另一个终端执行：

```bash
EVAL_BASE_URL=http://127.0.0.1:14310 bun run test:http
```

记录实际临时目录与启动进程。验收结束仅停止自己启动的进程，保留必要证据；不要终止未知的已有服务。`bun run start`/`npm start` 会先构建再启动，开发时可分别运行 `bun run dev:server`、`bun run dev:web`。

## 浏览器和真实服务验收

设置可用的 `EVAL_CHROMIUM_PATH` 后运行 `bun run test:browser`。已知正确样例应 passed，已知缺陷样例应 failed；脚本成功表示正反例符合预期，不代表缺陷样例应“通过”。八道交互题均逐题检查；新增任务仍需各自材料和证据。

真实接入先核对 Agent 类型、模型、共享工作区和预检，再使用诊断/接入验收。当前入口包含 `POST /api/diagnostics/octoagent/acceptance`，需要实际 `agentConfigId`；它会提交真实模型任务并产生费用与数据，只有在相应真实调用已授权后运行。随机 nonce 从输入文件读取、输出文件校验与配置回读分别核验。详细请求以 routes/diagnostics 与 API 文档为准。

随后在 Design 和 Insight 各完成业务任务，记录实验、试次、尝试、评价、输入输出哈希、实际配置和可采集用量。取消、重启、超时与失联测试使用独立数据和受控任务；每次记录注入点、预期收敛、最终状态、是否重复调用及证据保留情况。

## 证据记录格式

```text
日期/时区、任务 ID、代码提交与工作区差异说明：
环境（运行时、浏览器、服务及模型版本，不含密钥）：
命令或人工步骤、被测数据目录：
退出码、通过/失败/未执行、必要错误摘要：
实验/试次/评价 ID、文件与截图证据位置：
限制、清理/保留情况、下一项：
```

正式交付标准见 PLAN。mock、进程内测试、实际端口、真实浏览器、真实模型必须分别报告。

真实取消专项：`bun scripts/real-cancel-smoke.ts --base-url <URL> --unlimited-tokens`。仅在真实调用授权下运行，每次创建隔离数据并最多提交1次Agent任务。等待实际busy后调用平台stop，验证远端HTTP确认、状态清除、本地取消/评价/实验stopped。用量可能未知，不能填0。脚本关闭自己的HTTP监听，不停止外部依赖服务。

CP-012：test:browser当前为v3五组样例（正确/交互缺陷/主题缺陷/溢出缺陷/缺失），8题160条评价。browser-style-target-smoke.ts用实际Chrome验证缺失/重复样式目标应failed。review-ui-smoke.ts使用临时库验证旧发布版本入口和证据历史；TEST AI不计业务审核数量。

内部候选库：EVAL_DATA_DIR=data/delivery-candidate AUTO_SEED_TASKS=false AUTO_SEED_DEMO_AGENT=false PORT=14310 bun run --cwd apps/server start。先检查端口可用；此库8个已发布独立ID，共享一个组件模板家族。发布清单ui-v3-publication.json，AI审核记录在CP-012。不要把此库重置为临时测试库。prepare-ui-library.ts --stage verify会重验并撤销当前审核状态，不作为日常启动命令；--stage publish --review需已授权的真实审核材料。

预算故障专项：real-cancel-smoke.ts --budget-fault（与--unlimited-tokens互斥），只在隔离单次任务启用10000观测Token故障阈值，等待实际busy，超限后检查远端HTTP确认、idle、本地budget-exceeded及用量；这是滞后监测阈值，不保证提供方硬上限。普通实验不受此专项阈值影响。

CP-019执行目录隔离：EVAL_WORKSPACE_ROOT可设置仓库外绝对目录，数据库/归档仍在EVAL_DATA_DIR。未设置时兼容旧data/workspaces布局；真实适配器正式预检会拒绝开发仓库内目录，调试会警告。检查真实路径，符号链接不能绕过。目录读写探针在实际执行根内创建/清理专用临时目录，不删除已有试次文件。外置目录不能代替OS权限沙箱，也不证明远端不会加载全局Harness指令。

候选库启动示例需补环境：EVAL_WORKSPACE_ROOT=/private/tmp/agent-eval-execution/delivery-candidate；生产环境选择能保留未归档文件的专用外置目录，tmp可能被系统清理。数据库保存的旧workspaceDir不迁移或删除。

MiniWoB扩展（CP-023）：generate-miniwob-expansion只生成固定四题定义/来源，禁止同版本静默改动。miniwob-expansion-smoke会在候选库实际重验并将当前审核状态撤回草稿，属于题库准备命令，不能当日常只读检查；不要在已发布库无意重跑。publish-miniwob-candidate默认只读核验定义/不可变验证包/图片/AI审核，--publish才做状态变更，需用户明确授权；本轮五题已授权且发布完成。重复发布前先读publication-state和当前库，不能用定义数代替审核发布数。所有脚本均不运行Agent/Judge，官方MiniWoB环境未运行。

- `bun scripts/real-invoice-smoke.ts --base-url <URL> --unlimited-tokens`：提交一项真实发票对账任务，独立data/invoice-acceptance/run-*数据库及/private/tmp/agent-eval-execution/cp-029/run-*执行目录。沿用只读选择的真实模型，为本次试验新建Insight配置，不改原配置。保留600秒任务时限和任务既有基础设施重试策略；记录实际尝试/评价/配置/用量/冻结coverage，不发布题库。运行前须有真实小规模调用授权；本轮已授权，不代表全量实验。目录外置不是OS沙箱。

- `bun scripts/real-invoice-smoke.ts --task-id INSIGHT-STOCK-001 --base-url <URL> --unlimited-tokens`：复用单任务数据验收，限定已明确的内部数据题。库存选择独立data/stock-acceptance和cp-040外置执行根；省略task-id仍执行原发票任务并保留原目录约定。不是发布命令，需已有真实小规模调用授权；本轮已授权。记录完整/部分用量、配置、冻结coverage、产物hash和实际评价，未知不填0。

- `EVAL_WORKSPACE_ROOT=<仓库外路径> bun scripts/real-regression-smoke.ts --task-id INSIGHT-STOCK-001 --baseline-provider huoshan --baseline-model MiniMax-M4 --candidate-provider huoshan --candidate-model volcengine/deepseek-v4.1-flash --base-url <URL>`：同任务版本1的真实单重复A/B，两Insight配置，任务时限600秒/无Token上限；仅比较门禁成立才关联缺陷并最多一次配置回退复验。默认旧UI任务仍版本3/300秒。CP-041已实际取得两组正式100分/有效配对1/差值0，无退化或复验；不要因想完成退化验收而重复直至失败，旧单次失败单独保留。

- `bun scripts/real-invoice-smoke.ts --task-id INSIGHT-TIME-UNION-001 --base-url <URL> --unlimited-tokens`：工时任务单次真实验收，独立data/timesheet-acceptance及cp-045仓库外目录，固定600秒任务时限。脚本按明确映射选择三个内部题，旧发票默认与库存目录约定保持；摘要记录预算和实际执行根。不是候选发布命令。

CP-058验证记录约束：多命令调用必须逐项核对实际退出码及日志，或使用明确失败即停的执行方式；不能用最后一个命令exit0推导之前validate通过。历史来源用PROVENANCE.historicalArchives归档完整旧定义与hash，严格校验但不计当前定义数量。CP-053/055/056/057旧validate失败已由CP-058纠正记录，不覆盖原日志。
