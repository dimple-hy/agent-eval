# 任务清单

| ID | 优先级 / 状态 | 工作包 | 依赖 | 验收 |
| --- | --- | --- | --- | --- |
| BENCH-03.1 | P1 / done | 四个内部业务家族：订阅补差、阶梯计费、配额分配、SLA日历 | 内部45题目标仍缺 | CP076新增四个独立定义/来源，56条客观评价匹配；214测试1286断言/check/33定义校验通过，尚未真实调用或候选发布 |
| INT-01.16 | P1 / done | 四道新内部题逐题真实一次验证 | BENCH-03.1 | CP077四题各1次真实正式100/configok，共172459观测Tokens/163475ms；源库只读完整任务/配置/产物/手算复核通过，不代表稳定性或退化闭环 |
| BENCH-03.2 | P1 / done | 四题候选审核包及只读归档核验 | INT-01.16 | CP078 run-qJAhZ9四题各14条评价通过，原状态指纹不变，候选25ID/13发布/12ready；无checked/published转换 |
| BENCH-03.3 | P1 / done | 双轮发布清单变更与受保护首轮归档 | 内部45还含15长任务/恢复/Skill，不能以单轮计算题替代 | CP079/080原生idle后先归档再变更；release-change-check三规则、独立手算及缺证据测试通过；34定义/230测试1427断言/check通过，旧题不改 |

| INT-01.17 | P1 / done | 发布清单真实双轮一次验收 | CP079归档与release-change-check | CP080/run-MAMSXD真实1提交1尝试，formal100/configok、66519Tokens/56524ms，首轮字节归档和后续消息hash/顺序已核验；未重采样 |

| BENCH-03.4 | P1 / in_progress | 双轮真实来源审核及候选迁移 | INT-01.17 | CP080/review-15aEtI原始过程九条评价全匹配；受控归档负例非Agent失败，源试次/Trace/产物不变；候选迁移尚未完成，不重跑模型 |

| ID | 优先级 / 状态 | 工作包 | 依赖 | 验收 |
| --- | --- | --- | --- | --- |
| RUN-02.6 | P1 / done | 产品落地页v2真实浏览器与公开内容/样式/交互契约 | 旧题只查文件与字符串 | CP072 browser-final共14组70条评价符合预期，双视口图已查看，check/198测试1109断言/29定义四历史校验通过，旧失败保留 |
| INT-01.15 | P1 / done | 落地页v2真实Agent试测与失败定位 | RUN-02.6 | CP073一次真实执行done/configok，正式71.4失败；唯一失败源于#intro段落与容器选择器不一致，原报告不改；实际双视口图已查看，不计成功或真实退化闭环 |
| RUN-02.7 | P1 / done | 落地页v3修复公开段落契约不一致 | CP073实际产物p#intro | CP074真实85条评价全匹配，原真实v2 HTML五条当前规则passed仅作fixture；旧正式失败及v2来源归档保持，不倒填正式v3试次 |
| BENCH-01.22 | P1 / done | 落地页v3历史真实产物与候选审核包 | CP074及明确AI复核 | CP075 run-gTRL3P当前35条审核评价匹配，21ID/13发布/八ready；原报告hash不变，sourceVersion2失败保持、formalV3AgentTrialClaimed=false，draft未发布 |

| ID | 优先级 / 状态 | 工作包 | 依赖 | 验收 |
| --- | --- | --- | --- | --- |
| INT-01.14 | P1 / done | 团队汇总v2真实执行及候选审核材料 | CP-068精确口径 | CP069 run-EeUdla一次真实正式100/configok，原产物与手算核验，candidate review-KykEIu草稿14组反例通过，20ID/13发布 |
| REL-01.16 | P1 / done | 团队汇总v2真实同题配对比较 | 新精确口径及真实模型可用 | CP070 run-RA71lz，两模型正式100/configok，2提交/2尝试，1有效配对delta0；未观察退化，不创建缺陷或复验，历史/基线保留 |
| BENCH-01.21 | P1 / done | 七份候选草稿发布前批量核验 | 已完成的七份readiness | CP071 run-tCZriP七份hash/定义/当前fixture全部通过；默认不发布，仍13。显式授权问题已发送且未答，不执行--publish |

当前总目标为 [GOAL](GOAL.md)，已授权自主开发。CP-078：候选25ID/13发布、仓库33当前定义；check及216测试1295断言通过，当前/历史来源校验通过。Judge30案例90成功材料齐但真实标签/合议/批准缺，非空Harness与Skill联合真实回读、固定Harness v3及团队汇总v2正式100分通过。新同题A/B为1有效配对/delta0，未观察退化；尚未确认有效退化，120发布与720仍未完成。CP-053/055/056/057旧validate日志实际失败，CP-058已纠正归档并保留原证据，不能沿用旧“通过”声明。

更新日期：2026-12-14。状态仅用 `todo`、`in_progress`、`blocked`、`done`、`deferred`。`done` 必须有证据；`blocked` 写问题 ID 和解锁条件。优先级表示接续顺序，不表示本轮授权开发。

| ID | 优先级 / 状态 | 工作包与涉及位置 | 依赖 | 验收条件与证据 |
| --- | --- | --- | --- | --- |
| DOC-01 | P0 / done | 根 AGENTS、长程文档、README 入口 | 无 | 当前目标、任务、检查、问题及接续位置齐全；见 PROGRESS CP-001 |
| ENG-01 | P0 / done | 修复适配器测试类型错误；`tests/unit/octoagent-adapter.test.ts` | 2026-12-10 已授权自主开发 | `bun run typecheck` 通过且保留取消目录断言；ISSUE-001 |
| ENG-02 | P0 / done | 建立全仓新鲜验证基线 | ENG-01 | `bun run check`、`bun test`、`bun run benchmarks:validate` 均通过；不复用旧 dist 证明新构建 |
| RUN-01 | P0 / done | HTTP 启动与页面验收；`scripts/http-smoke.ts` | ENG-02；可用测试端口 | 新隔离数据目录启动服务，`test:http` 通过，14310隔离目录 HTTP 七项通过；中断后已确认14310无监听，见PROGRESS CP-004 |
| RUN-02 | P0 / done | Chrome 正反例与八道新增交互题验证 | Chrome 可执行环境 | `test:browser` 正确样例通过、缺陷样例失败；CP-004八题v2，24组样例、72条评价匹配预期，截图及逐规则证据见data/goal-acceptance/CP-004/browser/summary.json |
| INT-01 | P0 / done | OctoAgent 真实接入、Design/Insight、取消与配置回读 | 可访问端点、凭据及实测范围 | CP-007真实随机文件/Design/Insight/模型回读，CP-009远端取消，CP-010真实失联；非空Harness/Skill/variables仍需真实回读，不能由期望补齐 |
| INT-01.1 | P0 / done | 用户指定 127.0.0.1:54705 的真实接入验收 | 2026-12-10 用户已授权小规模接入验收；需可连接的执行环境 | CP-007原生模型回读及unlimitedTokens后，run-eCKGrd/summary.json accepted=true；原失败历史保留；父项业务/故障标准单列 |
| EVAL-01 | P1 / blocked | 截图 Judge 校准与重复性 | RUN-02、图像模型、双人标注材料 | 按建设方案建立校准与独立验证集，记录模型/Rubric/图像哈希、误判和波动；ISSUE-004 |
| REL-01 | P1 / blocked | 重启、幂等、租约、过期回写、复评历史、配对与回归实测 | ENG-02；真实运行部分依赖 RUN-01/INT-01 | 每个故障有注入方式、预期、实际、证据和清理记录；真实退化经修复复验闭环 |
| BENCH-01 | P1 / blocked | 审核现有 20 题，维护来源、业务和能力覆盖矩阵 | RUN-02；业务评审 | 按独立 ID 分别统计定义/校验/审核/发布量，每条关键规则有缺陷样例 |
| BENCH-02 | P1 / blocked | 外部来源试点与扩展至 120 题 | BENCH-01；数据获取和来源/业务审核 | 120 道审核发布，集合目标 60/30/30；上游/改造标识、许可和家族隔离可查；ISSUE-005 |
| EXP-01 | P2 / blocked | 双配置三次重复实测与报告 | INT-01、EVAL-01、BENCH-02、REL-01；预算/配置授权 | 目标 720 次，实际终态/正式判定/有效配对与费用单列；ISSUE-004/005 |
| ACCEPT-01 | P2 / blocked | 汇总最终验收与交付运行说明 | 全部相关工作包 | PLAN 最终检查逐项有证据；无依据的“稳定完成”结论为不通过 |
| GOAL-01 | P0 / done | 建立最终交付 Goal 与自主执行约定 | 用户最新授权 | GOAL.md、PLAN、DECISIONS ADR-005；最终 Goal 仍为 in_progress |
| REL-01.1 | P1 / done | 本地磁盘恢复与取消专项，修复重试上限和停止漏评价 | ENG-02 | queue.ts、routes.ts、queue-recovery.test.ts；7项专项通过，两项先失败后修复；CP-003 |
| RUN-02.1 | P0 / done | 八题v2正反例、缺失产物及结果归档脚本 | ENG-02 | browser-fixtures.ts、browser-smoke.ts、8个YAML；定义与脚本语法检查通过；实际浏览器仍blocked |
| BENCH-01.1 | P1 / done | 20题定义与覆盖材料审计 | 当前定义 | benchmarks:audit 重建 BENCHMARK_AUDIT；20个独立ID，审核/发布数未核实 |

## 更新规范

开始时选最高优先级、依赖已满足且在授权范围内的任务。工作包过大时拆为 `INT-01.1` 等子项，保留父项及其整体出口；父项不能因一个子项完成就标 done。任务调整记录原因，已完成项保留证据引用。阻塞后有新信息时先验证解锁条件，不沿用旧环境结论。

新增任务模板：`ID / 优先级 / 状态 / 目标 / 路径 / 依赖 / 验收 / 证据 / 阻塞`。每次最多让当前实际推进的工作包处于 in_progress；本次文档任务完成后不自动把后续开发标为进行中。

| REL-01.2 | P1 / done | 实际子进程启动、重复端口、重启、运行中取消及SIGKILL租约恢复；scripts/process-smoke.ts | 已解除本地监听限制 | CP-004/process-final/summary.json为passed；自然租约到期，attempt=1、评价=1、Trace保留；拥有进程已清理，不替代远端恢复 |

| RUN-01.1 | P0 / done | 生产页面运行检查，scripts/ui-smoke.ts | RUN-01 | CP-004/ui/summary.json：11入口passed，含截图；不代表全部操作 |
| BENCH-01.2 | P1 / done | 覆盖矩阵关联真实浏览器证据，scripts/benchmark-audit.ts | RUN-02 | CP-004：核对版本、样例hash和72条评价；业务审核仍未完成 |

| BENCH-01.3 | P1 / done | 隐藏洞察题输入与开发集隔离，补逐记录数据正确性；benchmarks/hidden、packages/evaluator | BENCH-01有效性审计 | CP-005：v2独立64条合成输入；8组40条客观评价匹配；4项专项39断言；check及全量测试见PROGRESS，仍待业务审核 |

| EVAL-01.1 | P1 / done | 校准证据结构、独立集与重复性统计工具；packages/evaluator、scripts | 无真实调用；外部标注仍blocked | CP-006：审计模块/CLI/指南，6专项34断言；核对评审来源、独立集、三次复评和文件hash；真实校准仍未完成 |

| INT-01.2 | P0 / done | 真实Design/Insight业务路径、无Token上限；scripts/real-business-smoke.ts | INT-01.1 | CP-007：run-6MhtXG/reevaluation-summary.json passed，旧报告与尝试未变；Design100分、Insight84.9986分、formal=true；费用金额未知 |
| EVAL-01.2 | P1 / done | 可用图像Judge选择及内存凭据引用，judge-vision-probe.ts、judge-client.ts | 用户委托选择 | CP-007真实随机三色图盲测passed，1430 observed Tokens；不代替质量校准。只保存非秘密引用 |

| EVAL-01.3 | P0 / done | 未校准Judge不得产生正式结论的门禁与批准策略引用；judgment/registry/runtime | EVAL-01.1/02；真实校准仍缺材料 | CP-008：先复现2 fail，修复后12专项通过；全仓91项通过，UI11入口通过；无真实批准策略，校准父项未完成 |

| REL-01.3 | P0 / done | 真实OctoAgent停止、远端abort响应与busy收敛证据；adapter/real-cancel脚本 | 真实连接已通过；用户无Token上限授权 | CP-009：run-b43dXh passed；busy→平台stop200→远端取消2xx确认→not-listed，本地aborted/evaluated、实验stopped，1次任务、用量未知 |

| REL-01.4 | P0 / done | 真实任务执行中平台SIGKILL及自然租约恢复；scripts/real-recovery-smoke.ts | REL-01.2/3、真实端点 | CP-010：run-ALdFFU passed；真实busy后仅SIGKILL自己平台，60秒自然租约，execute/evaluate各1尝试、verdict unverified、用量未知，拥有进程及远端状态清理 |

| BENCH-01.4 | P1 / done | 任务审核样例/评价证据归档、定义绑定、审核主体与独立发布版本计数；routes-benchmarks/BenchmarksView | 用户委托实际AI审核；不代填人工 | CP-011：不可变原文件/定义/评价和历史审核包，跨版本独立计数；真实Chrome通过，96测试509断言通过；未发布真实题库 |
| BENCH-01.5 | P1 / done | 八交互题v3视觉约束及具名业务审核 | BENCH-01.4；真实浏览器 | CP-012：v3真实Chrome160条评价匹配，16张桌面/移动实图AI具名审核；用户明确允许后候选库8个独立ID审核发布，共享1家族。未达120题 |
| REL-01.5 | P1 / done | 独立受控Token上限故障的远端确认；普通真实实验仍无Token上限 | 真实连接、取消确认 | CP-013：run-KNgtzy passed，15730实际Tokens超过10000监测阈值，远端确认true/状态清除，1尝试已评价；修复数值Tokens误脱敏，97测试515断言 |

| REL-01.6 | P1 / done | 退化确认接口的可比较判定约束与真实修复复验准备 | 已有配对/复验流程 | CP-014：先复现误确认，再统一接口/比较资格；98测试527断言通过、check通过；仅技术门禁完成，真实闭环仍缺证据 |

| BENCH-02.1 | P1 / done | 外部题源许可/固定版本与首个改造试点 | 用户授权开发及来源核验 | CP-015：固定MiniWoB提交及MIT原文件，Git blob/SHA256匹配；改造草稿12真实评价通过、双视口AI复核；99测试534断言，21定义无错；候选发布仍8 |

| EVAL-01.4 | P1 / done | Judge关键规则显式质量阈值与参考/正式门禁兼容 | EVAL-01.3 | CP-016：Judge1.2统一量表显式minimumRating、非法参数/评分缺证据；102测试584断言、check通过；AUTONOMY4/ROBUST2仍草稿，真实校准未完成 |

| BENCH-01.6 | P1 / done | 脏数据修复题逐记录与统计真实性，不以行数/自报代替正确性 | 现有ROBUST输入、EVAL-01.4 | CP-017：ROBUST@3及token-cleaning-check，客观8组56评价通过；冻结33→32条/fixed5，106测试607断言；Judge/Trace/业务与来源仍未审核，不发布 |

| REL-01.7 | P1 / blocked | 真实双配置退化复验试点准备与证据闭环 | 真实服务及已修正退化资格 | 只读核对实际可用模型，选择有限试点；确有可比较退化才确认，不制造或伪写失败 |

| REL-01.8 | P0 / done | 执行工作区与开发仓库指令隔离，可配置外置根目录及正式预检门禁 | 已验证原生服务向上加载AGENTS源码 | CP-019：外置根/真实路径正式门禁与108测试618断言通过；run-TeIvCI实际外置nonce与模型回读accepted=true，20888 Tokens；仍非OS沙箱 |

| REL-01.9 | P0 / done | 未完成原生消息占位0用量不能冒充已观测总量 | CP-020真实w3基础设施失败记录 | 零值须有终止消息证据，正值/预算监测保留，负值/非有限/用户消息不计；旧证据以勘误保留 |

| BENCH-02.2 | P1 / done | 其余四类MiniWoB交互改造 | CP-021固定MIT原文件 | CP-023：4题48实际评价/16实图AI审核；用户明确允许后连checkbox共5题候选发布；候选13独立ID/dev13，25定义；非官方MiniWoB成绩 |

| EVAL-01.5 | P1 / done | 30个真实渲染校准候选案例及独立标注材料 | 已核验本地题/页面素材 | 冻结Rubric/图像/代码/动作上下文，10校准+20独立验证且家族隔离，标注不代填；不冒充已校准 |

| EVAL-01.6 | P1 / done | 单个校准候选真实Judge三次复评试点 | 冻结案例包、已授权Judge接入 | 实际请求/原响应hash/调用与已观测用量，失败即停，不碰验证集、不生成批准策略 |

| EVAL-01.7 | P1 / done | 独立标注导出导入审计与争议清单 | 冻结30例材料、盲评导出格式 | 不修改原材料，不代填标签，校验材料绑定/覆盖/身份及正式资格 |

| BENCH-01.7 | P1 / done | 版本化任务覆盖元数据往返与持久化 | 现有任务版本协议 | 能力/框架/语言/家族/来源显式可选，旧版本不回填，新增版本冻结并参与定义hash |

| BENCH-01.8 | P1 / done | 发票回款对账业务题及逐项客观验收 | 内部合成输入、版本化覆盖字段 | 分金额/部分付款/作废/超付/逾期边界；坏样例不以总数相同蒙混；不自动发布 |

| INT-01.3 | P1 / done | 对账题真实Agent验收与冻结分类回读 | BENCH-01.8、真实连接 | 单任务/外置工作区/无Token上限；实际文件、评价、配置、用量可查；不自动发布 |

| BENCH-01.9 | P1 / done | 对账题候选不可变审核包及发布就绪核验 | INT-01.3、客观反例 | 绑定定义/原始样例/评价器/AI复核hash，不发布未授权题 |

| EVAL-01.8 | P1 / done | 失败校准候选真实Judge三重复 | 冻结校准集、已授权Judge | 一个失败案例三次原始请求/响应和用量，不触验证集/改标签/生成策略 |

| EVAL-01.9 | P1 / done | 剩余8校准候选真实三重复及分层统计 | EVAL-01.8、冻结bank和模型 | CP-032计划24；实际7提交/6成功，第三案例首请求60秒TimeoutError，余项未调用；ISSUE-023；验证集封存，不填标签/策略 |

| BENCH-01.10 | P1 / done | 覆盖审计显式呈现版本化分类及缺失 | BENCH-01.7 | CP-032：1/26完整声明、25版本缺失分别列出，不推断或改发布；benchmarks:audit/typecheck通过 |

| REL-01.10 | P1 / done | 新候选MiniMax真实有限比较 | REL-01.7、已修计量/错误收敛、外置目录 | CP-033：新目录配置实际双提交，均300秒取消/未核实，2评价0正式0配对；远端确认not-listed；不确认退化，父项仍blocked |

| REL-01.11 | P1 / done | 原生会话长尾只读诊断 | CP-033两个已取消会话 | 仅归档消息结构/完成原因/工具状态/用量元数据，不存正文或凭据，不新增付费请求 |

| REL-01.12 | P1 / done | 中断尝试保留部分观测用量 | REL-01.11 | CP-034：先复现取消后42Tokens丢失，再修复observedTokens，完整tokens仍缺省；125测试702断言/check通过 |

| EVAL-01.10 | P1 / done | 首个边界/交互缺陷校准候选真实复评 | 冻结bank，未调用案例 | 两案例各三次，首错停止，冻结Rubric/验证集，不重跑超时好例 |

| EVAL-01.11 | P1 / done | 剩余三未调用校准候选真实复评 | EVAL-01.10部分证据已得 | 失败/边界/交互各一例三次，首错停止，不重试旧超时 |

| EVAL-01.12 | P1 / done | 唯一缺例的显式时限有界恢复 | 9例正常、旧单次60秒超时证据 | 试点记录120秒请求时限，最多3次首错停止；输入/模型/Rubric/图像不变，旧证据保留 |

| EVAL-01.13 | P1 / done | 独立验证前冻结方法与阈值 | 全10校准模型证据、0验证调用 | CP-036：method-freezes/run-DtdgT8，Rubric/模型/代码hash/阈值/20验证ID冻结；不是批准策略，验证请求未发 |

| EVAL-01.14 | P1 / done | 冻结方法的独立验证采集器 | EVAL-01.13、完整校准调用 | 同请求协议、材料/代码hash核验、原响应/调用/用量和逐次checkpoint，首错停，不改阈值或标注 |

| BENCH-01.11 | P1 / done | 覆盖与来源家族一致性及导入路径隔离 | 版本化coverage、现有来源登记 | CP-038：统一声明一致性，显式新版本同步登记/旧版本不变，通用导入跨集合拒绝；129测试725断言/check通过 |

| BENCH-01.12 | P1 / done | 库存补货规划题与逐SKU金额验收 | 任务覆盖协议/来源隔离 | 整包/最低起订/预留库存/到货窗口边界手算与反例，草稿不自动发布 |

| INT-01.4 | P1 / done | 库存补货题真实单次验收 | BENCH-01.12、真实服务 | 单任务、隔离数据/外置工作区、无Token上限，回读/文件/逐SKU评价有证据；不发布 |

| REL-01.13 | P1 / done | 库存边界真实缺陷的模型配对与回退复验 | CP-040可信失败与独立手算 | CP-041同实验MiniMax/DeepSeek双真实100分，2正式/1有效配对/delta0；未确认退化或复验，CP-040旧失败保留；父项仍未完成 |

| REL-01.14 | P1 / done | JSON/HTML导出报告明确分母与配对无效原因 | CP-041真实有效配对、现有报告 | 未创建/未评价/未核实/不同策略分别列出，可信判定与正式数值分开，未知用量费用不填0；历史不变 |

| BENCH-01.13 | P1 / done | 库存题候选不可变审核包 | CP-039/040/041 | 原始真实成功/失败与客观反例/定义/hash/AI复核绑定，不自动checked或published |

| BENCH-01.14 | P1 / done | 重叠工时与休息并集核算业务题 | 内部合成区间、客观评价 | 窗口裁剪/半开边界/并集与交集/零工时/加班金额，手算和语义反例，不自动发布 |

| INT-01.5 | P1 / done | 工时并集题真实单次验收 | BENCH-01.14、真实服务 | 隔离数据/外置目录/无Token上限，原始回收与可信配置/逐项计算可查，不自动发布 |

| BENCH-01.15 | P1 / done | 工时题候选不可变审核材料 | CP-044/045 | 原始真实成功/16客观/AI核对/hash绑定，默认只读发布核验，不自动发布 |

| EVAL-01.15 | P1 / done | 30案例90响应签审证据包 | 已完成校准/独立验证、冻结方法 | 原字节归档与hash闭合、空白独立标注保留、无人工数据不得生成正式manifest或批准 |

| BENCH-01.16 | P1 / done | Make DAG最早/最迟时间与关键路径规划题 | 内部合成依赖图、客观评价 | 并行分支/多终点/零时长/松弛手算与反例，循环和不安全参考拒绝；不自动发布 |

| INT-01.6 | P1 / done | Make依赖规划真实单次验收 | BENCH-01.16、真实端点 | 隔离数据和外置目录，配置/文件/逐行手算/实际用量；不自动发布 |

| BENCH-01.17 | P1 / done | Make依赖规划不可变候选审核包 | CP-048/049 | 15客观/原始真实成功/具名AI复核/hash及只读发布核验，不自动发布 |

| BENCH-02.3 | P1 / done | 冻结附件内容跨集合隔离 | 现有任务来源门禁 | 不同ID/家族/路径仍拒绝同SHA跨集合，历史版本参与，不回写旧数据 |

| BENCH-02.4 | P1 / done | 修复回归看板题dev输入复用 | CP-051只读审计 | 新版本独立合成输入及逐记录规则/正反例，不覆盖旧历史，不声称业务发布 |

| RUN-02.4 | P1 / done | 回归看板真实浏览器表格验收 | CP-052独立数据 | 新版本渲染/36行五字段可见断言，空白/错值/隐藏/缺产物实测，截图可查 |

| INT-01.7 | P1 / done | 回归看板v3真实Agent交付验收 | RUN-02.4、真实端点 | 单提交、隔离目录、36记录/双视口/配置及用量；保留失败不重跑至成功 |

| BENCH-02.5 | P1 / done | 回归看板v3多产物候选审核包 | CP-053/054 | regression集合/HTML+JSON/浏览器缺陷与真实成功hash绑定，保持draft |

| EVAL-01.16 | P1 / done | Harness配置生效拒绝仅产物自述 | 冻结expectedConfig及真实actualConfig | 新版本必需回读规则，非空Harness/Skill深比较，缺证据skipped，不输出配置正文 |

| RUN-02.5 | P1 / done | Studio公开设计系统与CSS变量响应验收 | 原Studio题缺规范 | 新版本公开starter/颜色间距/表格，真实双视口和动态变量正反例，不代替Judge |

| INT-01.8 | P1 / done | 启动预检覆盖运行时配置与CSS变量浏览器依赖 | CP-056/057 | 冻结变体含variables，非空期望提示与正式阻断，CSS-only评价需浏览器探针 |

| BENCH-02.6 | P1 / done | 当前与历史来源分离且严格验证 | CP-058发现旧v2条目失效 | 原v2定义hash精确恢复、历史归档/附件/身份校验，29当前定义通过，旧失败日志保留 |

| INT-01.9 | P1 / done | Studio v2真实交付及参考/正式分离 | RUN-02.5、恢复端点 | 单提交/双视口/动态变量/真实配置用量，不绕过Judge批准门禁 |

| EVAL-01.17 | P1 / done | Judge外层HTTP用量与原响应归档 | 保持冻结judge-client不变 | 成功原字节/请求hash/用量，HTTP失败不存正文，未知与Agent分开 |

| REL-01.15 | P1 / done | 报告分离Agent/Judge全历史用量 | CP-060原响应用量 | 历史复评计入，不以最新有用量掩盖旧未知；合计完整性与活动评价保留 |

| BENCH-01.18 | P1 / done | Harness持久化运行时试次审核入口 | CP-056运行时规则 | 本库非Demo已完成试次/原产物/配置指纹绑定，负例标受控变异，缺真实回读不能通过 |

| INT-01.10 | P1 / done | 原生Harness system注入及独立消息哈希回读 | 本机原生PromptInput协议只读核对 | 仅明确system子集，未知Harness/Skill/variables零HTTP拒绝，不把extra.skills声明当加载 |

| INT-01.11 | P1 / done | 冻结本地Skill原生工具加载回读 | 只读Skill发现/工具协议核验 | 严格本地输入与内容hash，排除user激活声明，真实联合验收另记 |

| INT-01.12 | P1 / done | 原生Agent显式选择与Skill权限预检 | CP-064 octo_ai明确deny Skill | CP-065：原生Agent/权限门禁及独立元数据回读；192测试1075断言/check/来源校验通过。真实run-rspH4c配置ok、runtime通过，整体产物层级失败50分，保留历史，不改全局权限 |

| INT-01.13 | P1 / done | 联合探针v2明确顶层JSON契约及真实来源fixtures验证 | INT-01.12；CP-065层级歧义 | 保留v1正式失败，不放宽断言；新v2公开根字段模式后独立一次验证，不能计为新题量或能力退化闭环 |

| BENCH-01.19 | P1 / done | Harness v3固定本地Skill、明确根字段与真实来源候选审核 | CP-066联合probe通过 | 归档v2、绑定固定Skill输入、真实试次/逐规则缺陷/具名AI审核，保持draft，未经授权不发布 |

CP-067 BENCH-01.19证据：run-ildSfE，1提交1尝试/67775Tokens/34737ms，formal100/configok；真实来源18条正反例评价符合预期，AI审核及publication-readiness归档，候选draft，发布仍13。v2历史兼容测试显式加载归档，最新192测试1075断言/类型/当前及历史校验通过。原生Goal当前usageLimited，不能由工具自行恢复；最终验收仍未完成。

| BENCH-01.20 | P1 / done | Token洞察v2精确团队汇总与零基数口径 | 现v1只检查数量/首行 | 归档v1、独立冻结输入、全部团队/月汇总/排名/环比逐项校验与反例；不覆盖旧实验 |
