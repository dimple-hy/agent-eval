# 当前进度与检查证据

## CP-077：四题真实逐题一次通过及只读审计入口

INT-01.16 done。real-invoice-smoke新增四场景，先GET健康healthy，随后顺序实际执行每题一次（各日志退出0）。actual-summary.json汇总：

| 任务 / 原目录 | 试次 | Tokens / 执行毫秒 | 实际结论 |
| --- | --- | --- | --- |
| INSIGHT-PRORATE-001 / proration-acceptance/run-D5M5qv | 3fd03985-f742-4e92-ac8b-b135e36291e9 | 58927 / 47516 | formal100、configok、1提交1尝试 |
| INSIGHT-TIERED-BILLING-001 / tiered-billing-acceptance/run-QxmN41 | 1a53eaa1-d717-4aaf-baad-ff2d84d535b0 | 43173 / 46712 | formal100、configok、1提交1尝试 |
| MAKE-QUOTA-001 / quota-acceptance/run-wdyOcE | fc9bb1da-52ac-497a-9c8e-4d911118a78a | 25804 / 26573 | formal100、configok、1提交1尝试 |
| MAKE-SLA-001 / sla-acceptance/run-vmPcFm | 94413402-c802-4ffb-921e-d8c085295489 | 44555 / 42674 | formal100、configok、1提交1尝试 |

共4提交/4执行尝试，观测Agent Tokens172459、执行时间163475ms，Judge0；提供方内部HTTP次数与费用未知不填0。未重复采样，不是稳定性或有效配对退化闭环。源服务54034留用，四个临时API已关闭。

为真实归档核验增加EvalDB readonly选项，不建目录/空库、不运行schema/迁移，SQLite拒绝写入；默认读写保持。business-cohort-evidence使用该入口核对完整冻结TaskDefinitionHash/附件、非Demo快照、配置及config.readback/提交事件、原报告/产物SHA、独立手算、单次尝试，非仅信summary。review-business-cohort只读生成具名AI作者/审核者材料，review-nFbCax四题均actualAgentPositive=true，不是独立真人标签。API/ADR060同步。

最终check-complete.log退出0；bun-test-complete.log216 pass/1295断言/50文件；新候选脚本追加后typecheck-final.log退出0；diff通过。原check.log/typecheck-review.log因新只读测试漏TaskSetDef.description实际退出2，补齐有效写入参数使拒绝写入断言更严格；后续typecheck-complete.log曾因新脚本any索引退出2，明确选择列表类型后final退出0。全部原失败日志保留，不作为通过依据。

## CP-078：四题真实产物与独立缺陷审核包，全部保持草稿

BENCH-03.2 done。prepare-business-cohort --review-summary CP078/review-nFbCax/summary.json实际退出0（CP077/prepare-cohort.log），run-qJAhZ9。先重新只读核验四源及review文件hash，再逐题导入候选，使用原真实成功JSON作good、独立手算缺陷和缺产物作bad，各14条共56评价匹配，fixture verified/uncoveredRules[]；原四源状态指纹逐项核对保持。

四题readiness/原产物/完整定义/输入/AI及客观引用绑定，PROVENANCE补具名AI审核及真实/客观/候选引用。final-state.json只读确认候选25独立ID/13发布，新四题draft；共12ready草稿。validate-final.log退出0，33当前定义/五历史errors[]，完整coverage11/33；最终diff通过。新增模型调用0（此审核步骤）、发布0、对外部署0、默认库重置0、提交推送0。

原七题发布问题仍未答，新落地页和本四题不在该授权问题内。Goal active；内部定义28/45仍缺17（不等于已审核发布），75外部权利/真人Judge签审/120审核发布/有效实际退化修复复验/720未完成。下一BENCH-03.3继续内部业务家族或旧题口径，不因未获发布授权停止独立开发。

## CP-076：四个独立内部业务家族及精确评价

BENCH-03.1 done。新增INSIGHT-PRORATE-001、INSIGHT-TIERED-BILLING-001、MAKE-QUOTA-001、MAKE-SLA-001，四份独立合成输入/版本化coverage/sourceId/家族，均dev草稿，未修改原题或外部75来源目标。新增四个derive/evaluator及仅服务新题的frozen-json只读比较辅助器，protocol/registry/index注册，API/ADR059同步。按UTC实际天数分量舍入、累进折扣税序、整数最大余数/平局、UTC工作日历截止等口径明确；中间整数BigInt、最终超安全整数拒绝，参考坏损skipped/候选错failed。

business-cohort-fixtures是独立手算oracle，未作为附件或Agent输入。生成脚本拒绝覆写既有文件/ID。unit首次16 pass/169断言；补字段类型负例后unit-complete及全量复验，最终bun-test-complete.log为214 pass/1286断言/49文件。check.log退出0（根TS/Vue/生产构建），新CLI/真实场景追加后typecheck-complete退出0；validate-final退出0，33当前定义、五历史errors[]；diff通过。objective-final.log及objective/run-7KtIuE按每题14条共56评价全部匹配，0模型调用。旧objective/run目录保留，最终证据以run-7KtIuE为准。

四题尚未真实调用、候选导入或发布；原候选21ID/13发布/八ready保持。下一INT-01.16逐题一次真实执行，不重采样求通过，不把定义/客观夹具当真实模型验收。Goal active，其他最终缺项未完成。

## CP-075：落地页v3候选包，历史真实来源与正式结论分离

BENCH-01.22 done。prepare-landing-candidate --review CP074/ai-business-review.json实际退出0（prepare.log），run-gTRL3P。直接读取原v2未改HTML/原DB非Demo配置与报告hash、当前85条独立Chrome矩阵及已查看的原双视口图，导入候选v3草稿。API再运行35条正反例：原HTML当前五规则通过，空产物、错年价、隐藏特性、末卡样式、溢出、错标题均按预期；fixture verified且每条必需规则有负例。AI审核/sourceVersion2/sourceVerdict failed/sourceScore71.4286/formalV3AgentTrialClaimed=false在readiness显式分离，没有复制或伪造v3实际试次。

final-state.json只读确认21独立候选ID/13发布、落地页draft、原正式失败报告SHA8e169024...未变。业务审核及当前矩阵引用已写PROVENANCE；validate-final.log退出0，29当前定义及五份历史errors[]；typecheck.log退出0；最终diff通过。完整check与198测试1109断言48文件为同源CP074，本轮仅新增/检查审核脚本与元数据，没有冒称新增完整重测。新增模型调用0/发布0/对外部署0/默认库重置0/提交推送0；临时验证API已关闭，源服务54034留用。

当前八ready草稿，原七题发布问题仍未答，新落地页不在该授权问题内；默认只读批量脚本不会将它发布。Goal active；Judge真人双人标签/合议/批准、75外部素材权利、120审核发布、有效实际配对退化修复复验与720仍未完成。下一继续其他旧题实际验收契约与材料，或有权利依据的内部任务建设，不因未授权发布停止独立工作。

## CP-073：落地页v2实际交付，保留正式失败及验收脚本问题

INT-01.15试测与定位完成，不计成功。一次真实命令退出1，CP073/real-landing.log；data/landing-page-acceptance/run-snvef3，实验31419482-346c-47a5-9687-afdd90955285、试次b35f85df-8b40-40d3-b950-79ff3d861341、评价2ed8515f-022a-40be-a579-19f34bee11f1。1提交1尝试done/configok，112628Tokens/95978ms，Judge0/费用未知。正式true、failed、71.428571；render/billing/design_contract/responsive passed，content failed。源码HTML SHA1410bc69...、12426B，双视口原图已查看。

inspection.json准确归档两视口唯一失败step5：公开提示“#intro段落”，实际p#intro包含全部文字，评价器要求#intro p。原report SHA8e169024...保留，不改判、不作为真实配对退化。首次只读检查误用evaluation.evidence字段导致工具错误，改读取记录的独立evidence后定位；没有修改试次。下一v3修复规范/选择器一致性，以原HTML仅作历史样例，不再次模型采样。

## CP-074：明确p#intro并用原产物验证新v3

RUN-02.7技术修复完成。旧v2原字节/来源归档sources/history/DESIGN-L2-002-v2.*，当前v3明确简介为p#intro且选择器对应。原v2失败及评分字节保持；新v3未创建正式Agent试次。landingCases新增非段落/缺短语负例；browser真实17组85评价全部匹配，包含未改动原v2真实HTML在新v3五条规则全passed（仅fixture）。原双视口图与当前v3截图逐字节相同，AI审核明确来源版本2/原失败/无正式v3试次，不当新模型成功或真实退化闭环。

CP074/check.log退出0，bun-test.log198 pass/1109断言48文件；validate.log退出0，29当前定义及五份历史errors[]；CP075/typecheck.log退出0，diff通过。legacy-design-env明确删除新建TEST DB内大于1的当前版本再装载归档v1，不触默认库、保留原流程断言。API text-equals兼容实现同CP072，无额外生产变更。下一CP075只准备独立候选草稿、35条当前审核包，不发布、不调用模型。

## CP-072：产品落地页v2真实浏览器契约与旧空壳漏洞修复

RUN-02.6 done。DESIGN-L2-002@2明确可见内容、虚构演示定价24→240→24、单选状态、每卡白底/全边距/蓝色CTA、390/1440布局，v1原字节和来源严格归档。新增生成迁移、landing-page-fixtures与landing-page-browser-smoke。受控keyword-shell实际在v1四条非耗时规则全部passed（legacy-shell-acceptance.json），v2拒绝；这是评价漏洞的受控样例，不是实际Agent退化。

真实Chrome首轮browser.log为65评价但9组content误报，原因Playwright文本伪类忽略head的title；保留首轮日志，新增向后兼容text-equals明确DOM textContent精确比较及value参数验证，不改变旧text包含比较及旧评价版本。新增标题后缀负例后，browser-final.log退出0，14组70条评价全部匹配、uncoveredRules[]；双视口正例图已实际查看，final与查看图字节哈希一致（visual-comparison.json），controlled-visual-review明确不是Agent产物或美观Judge。

全仓首轮197测试有16失败，四组通用流程测试依赖旧简单v1；tests/legacy-design-env显式在新TEST DB装载归档v1，保留原断言，不修改默认库或生产种子。新版由真实浏览器独立矩阵验收。最终bun-test-complete退出0，198 pass/1109断言/48文件；check-complete退出0（根TS/Vue/生产构建）；validate-complete退出0，29当前定义及四份历史errors[]；diff通过。API/ADR058同步，完整coverage7/29。初次迁移生成命令编码错误未修改定义，随后Bun一次迁移成功；不从旧v1validate日志推导新v2已验收。

INT-01.15正在进行一次真实Agent验证，独立CP073，不发布、不调用Judge；候选仍20ID/13发布/七ready，现有七题授权未答。Goal active，其他最终缺项保持未完成。

## CP-070：团队汇总v2真实有效配对，未观察退化

REL-01.16 done（比较子项，不是退化闭环父项）。real-regression-smoke支持新v2；已只读确认两个模型存在。真实命令采用huoshan/volcengine/deepseek-v4.1-flash基线与huoshan/MiniMax-M4候选，退出0，CP-070/real-paired.log；data/regression-acceptance/run-RA71lz，实验26f68bf4-732b-4b01-81d9-476d06c6db09。2提交/各1尝试done，两个formal=true/passed/100/configok，报告validPairs=1、delta0、regression=false、低样本区间null。基线试次27b40c49-895c-4fdc-af83-86dd1ee99181用61280Tokens/50108ms，候选7f22a9ba-e9ab-4982-9f41-00e163de7219用73231Tokens/64632ms；合计134511 Agent Tokens，Judge0，费用未知。

脚本确认冻结基线及原评价逐字不变，JSON/HTML报告已导出。没有退化就未创建缺陷/复验，不能把此项标为最终退化闭环完成，也不再同配置采样求失败。真实执行与临时API均已结束；源服务54034留用。typecheck-complete退出0，diff通过；生产/全仓基线同CP068的check与197测试1105断言。

## CP-071：七份候选材料批量核验，保持草稿

BENCH-01.21 done（发布前核验，不是发布）。新增scripts/publish-delivery-batch.ts，固定七个具体readiness，先核对全部定义hash、AI/真实/客观/多文件引用、冻结定义与当前fixture（Harness带源DB重验）后才可进入API状态转换；默认零状态转换、零模型调用。真实默认命令退出0，CP070/seven-readonly-final.log与CP071/run-tCZriP/summary.json：verified7，before13/after13，全为draft。首次seven-readonly.log因回归看板旧包用refs而无顶层definitionFileSha256失败，保留日志；适配仅从冻结refs解析期望hash，未计算实际后填期望，所有引用仍逐个严格校验。

七题明确发布问题已通过异步工具发送，依据根AGENTS“本文件不授权发布”；未获答复，不执行--publish。既有13已授权发布无需重问。20候选ID、13发布、七ready草稿保持；默认库/外部部署/提交推送均无改动。Goal active；真人Judge/75外部来源权利/120审核发布/有效真实退化修复复验/720仍未完成。

## CP-069：团队汇总v2真实通过与候选草稿

INT-01.14 done。新增real-invoice-smoke场景及prepare-team-token-candidate。健康GET确认healthy、原生两模型存在布尔检查均归档，无凭据。真实命令带--task-id INSIGHT-L3-001 --unlimited-tokens，real-team-token.log退出0；data/team-token-acceptance/run-EeUdla，实验b7888a30-7196-4953-bb8b-12062fb5b70f、试次63b241b8-d528-407e-8223-bda8c4fec512、评价2ace31ed-f8fd-4503-ace9-0c2a450d1980，一提交一尝试done/44065Tokens/41124ms，formal100/configok，Judge0/费用未知。

原产物ae16c75c...与独立手算七团队/全部字段精确相等。prepare.log退出0，review-KykEIu归档AI具名审核及publication-readiness；14条正反例符合预期，fixture verified，candidate保持draft，20独立ID/13发布/七ready草稿。原试次DB只读核对模型期望与实际、报告及版本，source-audit.json额外确认冻结variant adapter octoagent及config.readback真实事件、候选数量。typecheck-final与validate退出0，生产代码同CP068/check-final及197测试1105断言；无新增模型复采样、无发布/默认库重置/提交推送。

下一REL-01.16：两个模型已只读确认存在，新增v2同题小规模A/B，真实退化才进入复验；不把单次成功或受控负例当能力退化闭环。

## CP-068：团队洞察v2精确汇总契约

BENCH-01.20 done。新增team-token-summary-check及protocol/registry/index注册；INSIGHT-L3-001@2用独立14条7团队两月数据，逐项核对零基数null、零量员工、缺月团队、并列排名、基点环比，安全整数/BigInt四舍五入；v1定义及旧附件来源精确归档，不改旧评价。手算独立oracle不进入Agent输入；smoke实际14组客观评价匹配，CP-068/objective/run-kOVHxi，0模型调用。

unit.log为5 pass/30断言；bun-test.log为197 pass/0 fail/1105断言48文件；check-final.log退出0；validate-final.log退出0，29当前定义/三份历史errors[]；diff通过。check.log最初失败因smoke Artifact遗漏mime，validate.log最初遗漏protocol ID枚举，分别补齐后通过，旧日志保留。API及ADR057同步。完整声明6/29。尚未真实Agent/候选导入/发布；下一INT-01.14。原生Goal由用户恢复active，旧usageLimited仅历史。

## CP-010：真实任务执行中平台进程失联恢复

日期2026-12-11，REL-01.4完成。新增scripts/real-recovery-smoke.ts，在独立data/recovery-acceptance/run-ALdFFU启动拥有的平台子进程，向真实OctoAgent提交1次任务；观察远端busy后SIGKILL仅该平台PID5319，再以同数据目录启动PID5334，等待60秒自然租约（未改数据库时钟）。

实际命令：`bun scripts/real-recovery-smoke.ts --base-url http://127.0.0.1:54705 --unlimited-tokens`，退出0，summary.json passed。试次6bb689ce-bd4f-44ad-90c7-a304eaad8890收敛failed/infra_error，评价46a8267b-c100-4db2-846f-b588e91ce1a0为unverified、formal=false。execute作业attempts=1，evaluate作业attempts=1，只有1个远端会话及1条submitted记录，未重复Agent任务。已持久化的session.start和user.message保留，尝试失败快照存在，usage=null，不将未知用量填0。

原生会话在平台失联后完成了文件任务，工作区仍有eval-probe.json，SHA-256=b9bf73a86b24a83f8e68508096e9c2890cc4b40e76822a7fa53db37ba047ad5f。该文件尚未归档，脚本只记录其存在与哈希，没有倒填过期作业结果或冒充正常完成。恢复后远端not-listed（idle契约见CP-009），没有残留运行会话；拥有的平台PID5334已SIGTERM关闭。54705依赖服务未终止。

验证：新增脚本根typecheck退出0（CP-009/typecheck-after-recovery.log）；其余代码全仓check/92项测试见CP-009。本次实际故障与先前Demo子进程测试分开，未调用Judge，未发布任务、未运行720次、未提交推送。

恢复、取消及核心真实接入/Design/Insight/配置回读均已有证据；真实退化修复闭环仍未完成。下一任务是可复现任务审核证据与版本计数；已发现八题旧正例虽功能通过，共用灰白样式未满足提示的蓝白设计，暂不发布，后续补明确样式规则与正反例再审核。

## CP-009：真实OctoAgent远端取消

日期2026-12-11；REL-01.3完成，真实进程失联/退化复验仍单列。新增scripts/real-cancel-smoke.ts，OctoAgentClient.abort返回远端HTTP成功与否；取消、Token超限、失联中止的Trace记录remoteAbortAcknowledged，失败或连接异常不冒充已确认。

实际命令：`bun scripts/real-cancel-smoke.ts --base-url http://127.0.0.1:54705 --unlimited-tokens`，退出0。隔离data/cancellation-acceptance/run-b43dXh/summary.json为passed；真实提交1个Agent任务，先观察到busy，再通过平台HTTP stop（200），remoteAbortAcknowledged=true，随后远端状态not-listed。已查阅原生SessionStatus实现：idle会从状态表移除；没有将任意失败HTTP当idle。

本地试次e3e162cf-96de-4669-bdab-573b80e09096为aborted，实验a5023261-183d-4375-a7d6-f42ef61579af保持stopped，评价41133d13-8fb0-4b6a-abb8-daa3cace952d完成，仅1次执行尝试。usage=null，费用未知不填0。取消迅速发生在busy后，不宣称已覆盖长工具子进程或所有模型流的取消。远端会话仅保存hash，未输出凭据或正文。脚本自己的HTTP监听已关闭，54705依赖服务仍由本会话保持。

专项：`bun test tests/unit/octoagent-adapter.test.ts`为7 pass、0 fail、33断言（CP-009/adapter-tests.log），覆盖2xx确认、500及连接异常。typecheck通过；最终check已退出0（CP-009/check.log）；新构建后全量92 pass、0 fail、468断言、20文件（bun-test.log）。未发布任务、未运行720次、未提交推送。

## CP-008：未批准Judge正式准入门禁

日期2026-12-11。EVAL-01.3技术子项完成；真实校准仍未完成，无已批准策略。先新增两项测试复现旧逻辑：真实Judge没有批准材料也可正式通过，0 pass/2 fail（gate-before.log）；修复后相关12项全部通过。

改动：judgment.ts仅把带匹配批准策略/审计hash/模型/Rubric的Judge观测计入正式覆盖，未批准的正负结果均待核实；原始观测保留。新增judge-calibration.ts，核对人工签审策略、审计及manifest哈希、原始材料完整性和评分，逐Rubric重算校准/验证目标。registry/runtime装配批准信息，vlm/screenshot-judge版本1.1.0，评价策略哈希含校准引用。正式预检在校准不就绪时失败且不调用模型。运行状态页显示真实校准状态，支持内存provider引用与验收Token选项。

文件：apps/server/src/{judgment,judge-calibration,preflight,runtime,operations,ports,config,routes}.ts，packages/evaluator的calibration-files、VLM及registry，OperationsView.vue，scripts校准与UI检查，相关专项测试、API/指南/ADR。

| 验证 | 实际结果 | 证据与限制 |
| --- | --- | --- |
| gate-before两项 | 0 pass、2 fail，成功复现 | CP-008/gate-before.log |
| gate-after与策略/统计/CLI专项 | 12 pass、0 fail、59断言 | CP-008/calibration-gate-tests-final.log；合成测试，不是真实校准 |
| bun run check | 退出0，根TS/Vue类型/生产构建通过 | CP-008/check-final.log；新增测试不完整TaskVersion类型问题已修复 |
| 新构建后bun test | 91 pass、0 fail、464断言、20文件，退出0 | CP-008/bun-test.log |
| 真实Chrome生产UI与新选项 | 11入口passed，退出0；验证两处Token选项实际选中/取消和输入禁用；校准状态存在 | CP-008/ui-final/summary.json及截图 |
| 首轮UI | 两处选择器定位到Element Plus隐藏原生input而超时 | 原CP-008/ui/summary.json保留；改为点击可见标签并断言状态，未force或跳断言 |
| UI脚本改后根typecheck | 退出0 | CP-008/typecheck-after-ui.log |

UI使用/tmp/agent-eval-cp008.uRiHr3独立数据、14310端口；拥有PID4958已SIGTERM清理，不操作用户服务。54705依赖服务仍保持以供Judge引用（核对规则见HANDOFF）。本检查点没有模型调用，没有生成/签审任何真实校准策略、没有发布任务。统计与策略测试的TEST ONLY评审声明和合成文件在临时目录并已清理，不能作为真实证据。

下一可执行工作包：真实远端取消；后续继续受委托的任务业务审核与120题扩展。最终PLAN仍有未完成项。

## CP-007：用户授权后真实接入、业务路径与Judge接通

日期2026-12-11（Asia/Shanghai）。用户明确回复“1.你看着填 2.token不设限制 3.你看着填”，委托选择Judge与任务审核安排，并取消Token上限。保持原最终Goal，不将此中间检查点当最终交付；120题审核发布、Judge校准、真实取消/退化复验和全量实验仍未完成。

### 实际完成与修复

- INT-01.1：无单次Token上限的随机文件验收通过。新原生回读从实际assistant元数据取得model/provider/runtimeAgent，不用期望值补齐，不要求原生服务实现不存在的metrics接口。展示名不作原生运行配置；旧试次保留冻结期望，非空Harness/Skill/variables仍要真实回读。最新`data/acceptance/run-z7H9iM/summary.json`为passed/accepted=true，试次09101cd4-0dd0-4953-badb-1413a85bb772，评价189c5419-562c-42be-bb72-9ee6c19790e3。
- INT-01.2：真实Design计数器@2完成并通过Chrome渲染、边界交互、响应式；真实Insight@1生成报告和结构化数据，质量规则均通过。两题分别独立实验，Insight为本次隔离库中的独立业务配置，不改用户Design配置。原始run-6MhtXG/summary.json因费用指标缺证据为failed，未覆盖。
- 实际Token补评：发现Insight尝试已归档269728 Tokens，旧评价只读Trace估算而skipped。新增observedTokens评价输入，全部已启动尝试均已采集时求和；任一未知保留未知，未启动预算拦截不当作未知实际调用。trace-metric@1.3.0优先实际值，证据明确observed_tokens；既有估算来源仍明确标估算。
- 用原产物/原用量复评两题，executionCalls=0，旧评价字节哈希与执行尝试均验证未变。`run-6MhtXG/reevaluation-summary.json`为passed。Insight新评价1cad38d5-6a87-4ebe-b1e8-9190eb0c2589，84.9986分、coverage=1、formal=true；Design新评价70edfc7f-adc0-4ac4-8c46-69991176624e，100分、formal=true。只证明当前版本规则，不代替其业务签审或任务来源审核。
- 流式Trace：原消息先有空parts，旧seenIds丢失后续工具/文本。现按稳定part及阶段去重，完成文本只记一次，工具callId合并计数；真实最新文件验收归档tool.end=2、assistant.message=1、config.readback=1，观察到完成状态的工具可按callId计数，不伪造未观察到的start。
- 实验预算与UI新增unlimitedTokens；整场已设置限制仍有效。测试覆盖无上限与整场上限同时存在，CLI明确记录所选预算。评价Worker日志改为referenceScore/referenceCoverage/published，避免全局参考口径的formal=false误导为适用指标正式判定。
- EVAL-01.2：从现有huoshan上游目录找到doubao-seed-2.1-pro，一次随机三色图盲测passed，observedTokens=1430，证据CP-007/vision-probe。仅证明这次图像输入，不是质量校准。配置只保存本机provider引用和模型，每次内存读取已有凭据，不复制API Key；见ADR-014。

### 本轮调用、证据与限制

本检查点实际Agent任务5次：run-3r1rEF（nonce通过但配置未核实）、run-eCKGrd（接入通过）、run-6MhtXG两条业务路径、run-z7H9iM（流式修复复验通过）。已观测Token分别23783、23738、206573/269728、23725，总547547；这是Agent任务数，不是其内部模型请求数。Judge图像探测1次、1430 Tokens。模型及计费口径不同，金额未采集，保持未知；未运行720次实验。CP-004另有1次触发10000上限的旧验收，11537 Tokens，仍保留失败历史。

首次两次业务脚本在创建实验前返回400，tasksSubmitted=0。实际原因为原Agent module=design不支持Insight，并非空库（只读确认任务20条）；脚本修正为独立业务配置后运行。第一次依赖服务启动因工作目录JSX配置失败，按其自身包目录启动成功，未修改UXAI源码。

原Electron端点已无监听，获权限审核后从现有UXAI源码启动依赖服务，127.0.0.1:54705，当前Bun PID2961、本会话session71698；后续操作必须重新核对。该程序启动时执行自身opencode-local.db一次性迁移，未重置/删除数据库。启动日志CP-007/octoagent-service.log。平台隔离HTTP监听已全部随脚本关闭；该依赖服务仍在供Judge引用使用，停止前要更新接续说明。

自动权限审核拒绝复制现有密钥到.env，原因是持久化秘密未获明确授权；命令未执行。删除该分支后采用获审核的内存方案，成功完成图像探测，仅写非秘密配置引用。未绕过审核，未复制或输出凭据。

### 验证

| 命令 | 实际结果 | 证据/边界 |
| --- | --- | --- |
| 原生回读/配置专项+workflow | 23 pass、0 fail、105断言 | CP-007/native-readback-tests-final.log；注入HTTP协议，不是真实模型 |
| 无上限/CLI/workflow专项 | 14 pass、0 fail、94断言 | CP-007/unlimited-tests.log |
| calibration+provider+adapter专项 | 14 pass、0 fail、71断言 | CP-007/targeted-final.log；统计与轮换凭据为测试材料 |
| 真实随机文件复验 | 退出0、accepted=true | run-z7H9iM/summary.json，23725实际Tokens |
| 真实Design/Insight | 原始退出1（Insight费用缺证据）；修复后只复评退出0 | run-6MhtXG两个summary均保留，不重跑模型 |
| Judge随机图像 | 退出0，识别3/3正确 | CP-007/vision-probe/summary.json，1次真实请求 |
| bun run check（最终生产构建） | 退出0，根TS/Vue类型/构建通过 | CP-007/check-final.log；新增测试一度缺name的本次类型问题已修复 |
| 新构建后bun test | 84 pass、0 fail、436断言、18文件，退出0 | CP-007/bun-test-final.log |
| benchmarks:validate | 20定义、errors=[] | 审核/发布数量尚未核实 |

下一可执行项：Judge未校准时的正式判定门禁；真实远端取消及故障闭环；按用户委托以明确AI身份审核/完善任务材料并扩展任务库。真实校准仍缺独立标注/验证材料，不能以图像探测或统计fixture代替。

## CP-006：校准材料审计工具

日期2026-12-11。EVAL-01.1完成技术子项，EVAL-01真实校准保持未完成。新增packages/evaluator/src/calibration.ts、scripts/judge-calibration-audit.ts、tests/unit/calibration*.test.ts、JUDGE_CALIBRATION.md及judge:calibration-audit命令。

核对30个标注案例、至少20个独立验证、四类样例、两名独立评审及争议合议、三次同模型/Rubric/图像调用、源文件SHA-256与响应评分。按案例统计中位数等级偏差、硬失败逐次识别、波动、逐类混淆和Wilson区间，不将三次重复当三倍独立样本。人工/AI来源明确；合成材料不满足正式证据，达到统计目标也只ready-for-business-review。

实际验证：`bun test tests/unit/calibration.test.ts tests/unit/calibration-cli.test.ts`为6 pass、0 fail、34断言；日志data/goal-acceptance/CP-006/calibration-tests.log。`judge:calibration-audit --help`退出0。测试是统计/文件合成fixture，不是30例真实校准。后续代码全仓验证并入CP-007；未调用模型、未代填真实人员或发布校准策略。

## CP-005：隐藏任务有效性与逐记录校验

日期2026-12-11；BENCH-01.3完成，BENCH-01/02审核发布父项仍未完成。发现HIDDEN-INSIGHT-001@1复用dev的32条输入，却要求至少50条输出。升级@2使用独立64条可复现合成输入；新增生成脚本和PROVENANCE.json，标draft与来源审核pending。旧数据库@1和实验快照不覆盖。

新增json-records-match@1.0.0，按稳定ID逐字段比较冻结附件；顺序变化可接受，遗漏、补造、重复、类型变化、错误值不通过。参考必须属于任务附件且哈希匹配，缺失/篡改参考为skipped，不生成0分。协议注册、评价器、隐藏YAML、API与ADR-010同步。

| 命令 | 实际结果 | 证据/限制 |
| --- | --- | --- |
| bun test tests/unit/json-records-match.test.ts | 4 pass、0 fail、39断言 | CP-005/json-records-match.log |
| bun run test:task-fixtures --output data/goal-acceptance/CP-005/hidden-fixtures | 8组、40条客观评价匹配，uncoveredRules=[] | 模型规则未运行，businessReviewed=false |
| bun run benchmarks:validate | 20定义、errors=[] | 校验manifest与输入hash/count，不是发布数 |
| 重跑generate-hidden-data.ts比较前后SHA-256 | 相同57fdc57bb4b547e88c59354bbdc0d95f3011ea9091a9d3222be6648f02c6ee4e | 64个ID与dev不重合 |
| bun run check | 退出0，类型与构建通过 | CP-005/check-final.log |
| 新构建后bun test | 70 pass、0 fail、359断言、14文件 | CP-005/bun-test.log |
| benchmarks:audit，关联browser和task-fixture-evidence | 退出0，8题浏览器与隐藏题客观样例关联 | BENCHMARK_AUDIT；19个其他来源尚未补齐 |

没有将合成输入当真实员工数据、没有补造题量或签审记录；120道审核发布仍未达成。

## CP-004：解除本地运行阻塞与真实进程追溯修复

日期：2026-12-11（Asia/Shanghai）。最终Goal仍in_progress。上一轮是实际进展：本地运行首次取得证据、一次真实任务改变了接入阻塞诊断、SIGKILL发现并修复追溯缺陷。保留现有混合工作区，未提交、推送、重置用户数据或运行720次实验。

### 完成与改动

- RUN-01：权限审核后在 `/tmp/agent-eval-cp004.yVoIQO`、14310启动服务器；HTTP七项通过。
- RUN-02：八题v2在真实Chrome运行24组正确/缺陷/缺失产物样例，72条评价均匹配预期；保存截图、样例SHA-256与逐规则结果。
- RUN-01.1：新增 `scripts/ui-smoke.ts`、`test:ui` 及根playwright-core开发依赖；真实Chrome加载11个生产入口，未发现页面异常或内部HTTP失败；截图和文本留档。仅覆盖初始页面及深链，不等于全部UI交互。
- REL-01.2：新增 `scripts/process-smoke.ts`、`test:process`。真实Bun子进程/HTTP验证重复端口失败且原服务健康、完成后重启保留历史、运行中取消、SIGKILL后60秒自然租约到期。首次执行暴露attempt丢失（process/summary.json）；修复后process-fixed和包含Trace检查的process-final均passed。全部脚本拥有进程已关闭，隔离数据保留。
- ISSUE-010修复：`ports.ts`在running时原子落盘attempt，`protocol/ports.ts`增加可选同步脱敏事件checkpoint，execution-worker逐事件落盘，正常归档仅替换本Trace以免重复；`queue.ts`失联恢复补失败快照。未知用量仍未知；旧认领者仍受租约隔离。专项先失败后通过，测试还核对开始记录、Trace不重复和预算未知尝试数。
- BENCH-01.2材料：`benchmark-audit.ts`增加 `--browser-evidence`，按当前版本、样例哈希与逐规则实际结果核验后关联覆盖表；不代替业务审核，审核/发布量仍null。

### 真实接入与限制

INT-01.1：权限审核后127.0.0.1:54705已连通；本轮仅提交1次随机文件任务。观察用量11537 Tokens，超过既定10000上限，终态budget-exceeded，输出nonce文件缺失、config-unverified，accepted=false。证据：`data/acceptance/run-Fn3YKo/summary.json`。实验e114e2e9-8588-4bbb-a69b-08b28fee9149；试次017c9f10-802c-45cc-ab2d-e4d0dea18e18；评价e1f848a3-86c7-4524-9f20-269952178f2f。不得据此宣称真实接入通过，也未扩大预算重跑。

Judge base/model/key未配置；双人标注及独立验证集缺失。120题审核发布及720次实验授权配置/预算未齐，父任务保持blocked。真实退化修复闭环和远端取消/恢复仍缺证据。

### 本轮命令与实际结果

| 命令 | 实际结果 | 证据与边界 |
| --- | --- | --- |
| bun run check（最终代码） | 退出0；TS、Vue类型、生产构建通过 | data/goal-acceptance/CP-004/check-final.log；既有chunk提示 |
| bun test（新构建后） | 66 pass、0 fail、320断言，退出0 | data/goal-acceptance/CP-004/bun-test-final.log；中断后实际重跑 |
| bun test tests/unit/queue-recovery.test.ts | 7 pass、0 fail、61断言 | queue-recovery-final.log；真实进程另列 |
| bun run benchmarks:validate | 20题、errors=[] | 定义数量，不是审核发布数量 |
| test:http，EVAL_BASE_URL=127.0.0.1:14310 | 七项PASS，退出0 | 页面、资源、API与深链；隔离目录 |
| test:ui --output data/goal-acceptance/CP-004/ui | 11入口passed，退出0 | summary.json及截图；真实Chrome |
| test:browser --output data/goal-acceptance/CP-004/browser | 8题passed，退出0 | summary.json；72条实际评价匹配 |
| test:process --output data/goal-acceptance/CP-004/process-final | passed，退出0 | summary.json；自然租约到期，attempt=1、evaluation=1、Trace保留；仅Demo adapter |
| test:octoagent --base-url http://127.0.0.1:54705 | 退出1，unverified，真实提交1次 | run-Fn3YKo/summary.json；费用未知不填0 |
| benchmarks:audit --browser-evidence data/goal-acceptance/CP-004/browser/summary.json | 退出0，20定义、8题浏览器证据关联 | BENCHMARK_AUDIT；reviewed/published=null |

本地执行普通沙箱仍可能EPERM，以上运行态通过来自环境权限审核，不是修改系统权限。最终进程复验曾遇自动审核超时（非风险拒绝），按工具允许重试一次后成功。中断后lsof确认14310无监听；未停止用户服务。

## CP-003：以最终交付为 Goal 自主推进

日期：2026-12-10（Asia/Shanghai）。用户已授权以最终交付为目标持续开发、测试、修复。Goal 为 in_progress，未宣称最终完成。保留既有混合工作区，不提交、推送或重置数据，未启动720次实验。

### 完成的工作包

- GOAL-01：建立 GOAL.md，更新 PLAN、README、DECISIONS；所有模块均为中间任务。无原生 Goal 接口，以仓库文档保存。
- ENG-01/02：现有适配器类型修复已成立，保留取消目录断言。根 tsconfig 新增 scripts，修复HTTP脚本模块声明，运行脚本也接受类型检查。
- REL-01.1：queue.ts 修复执行前失联超上限仍无限重排；routes.ts 修复停止待执行实验后漏评价。两项均先在测试中复现，再修复复验。7项专项覆盖磁盘数据库重建、待执行/运行中取消、失联去重、上限收敛、过期回写隔离和评价历史。临时数据由测试清理；不证明真实进程kill或远端取消已完成。
- RUN-02.1：八题YAML升级v2，增强数量上下限、唯一可见面板、取消不误删、筛选/分页/搜索内容及展开可见性。browser-fixtures.ts 提供正确/单缺陷页面；browser-smoke.ts另验证缺失产物，保存哈希、逐规则结果及截图，环境不足时blocked且非零退出。样例仅供评价侧使用。
- BENCH-01.1：benchmark-audit.ts及benchmarks:audit生成20题覆盖矩阵：dev17、regression2、hidden1；Design12、Insight4、Make2、Studio1、Harness1；L2共15、L3共5。定义数不等于审核发布数，本轮未签审或发布任务。

### 本轮实际验证

| 命令/操作 | 实际结果 | 证据及边界 |
| --- | --- | --- |
| bun run check | 退出0，根TS、Vue类型、新生产构建通过 | 有既有大chunk提示；不证明浏览器运行 |
| bun test（最终构建结束后重跑） | 退出0，66 pass、0 fail、312次断言、13文件 | data/goal-acceptance/CP-003/bun-test.log，含Demo及注入协议 |
| bun test tests/unit/queue-recovery.test.ts | 7 pass、0 fail、53次断言 | 两项先复现失败，修复后通过 |
| bun run benchmarks:validate | 退出0，20题，errors为空 | 定义/附件/评价器校验，不含审核 |
| bun run test:browser --validate-only | 退出0，8题，browserExecuted=false | 定义、参数与内联JS语法，不证明行为 |
| bun run benchmarks:audit | 退出0，20个独立ID及覆盖矩阵 | BENCHMARK_AUDIT.md |
| 隔离目录PORT=14310启动 | 退出1，Bun报EADDRINUSE，lsof无该端口监听 | 独立listen(0)探针明确EPERM；ISSUE-003 |
| bun run test:http（127.0.0.1:14310） | 退出1，FailedToOpenSocket | 无真实HTTP通过证据 |
| bun run test:browser | 退出1，八题全部blocked | data/browser-acceptance/2026-12-10T09-25-53-233Z/summary.json；Chrome启动SIGABRT，日志含EPERM |
| bun run test:octoagent --base-url http://127.0.0.1:54705 | 退出2，blocked，连接ECONNREFUSED，tasksSubmitted=0 | data/acceptance/run-HFYLeZ/summary.json；lsof仍有Electron监听，不能归因为业务故障 |
| Judge配置存在性 | base/model/key均未配置，stubMode=skip | 未输出值或密钥，未调用模型 |

### 剩余依赖

解决ISSUE-001/002/008/009。真实HTTP、Chrome及接入仍受ISSUE-003/007阻塞；Judge与双人标注缺失（ISSUE-004）；120道审核发布任务与来源审查未完成（ISSUE-005）；720次实测缺前置证据与配置/预算决定。PLAN最终八项不能整体勾选。当前没有自己启动的后台服务。

写入接续记录时本机执行传输短暂断开，恢复后继续完成记录；代码与测试结果均已核对。不要求用户逐阶段输入“继续”。

## CP-002：指定真实 OctoAgent 地址的验收尝试

日期：2026-12-10（Asia/Shanghai）。任务 INT-01.1；用户已授权 `http://127.0.0.1:54705` 的接入验收，不包含720次规模实验。此次只更新验收证据与接续记录，未修改业务代码，未停止已有服务。

| 验证 | 实际结果 |
| --- | --- |
| 端口与进程检查 | 54705 有 Electron IPv4 监听；4310 有 Bun 监听 |
| HTTP 状态接口 | curl 退出7，HTTP000 |
| 独立 TCP 探针 | connect EPERM，未建立连接 |
| 内嵌浏览器 | 当前会话没有可用浏览器路由，未打开目标页面 |
| 本机 Chrome 控制 | 权限未授予，未操作用户浏览器 |
| 平台配置只读核对 | “Demo Agent·正常”的 adapter 实际为 octoagent，存在模型配置；不据名称将其误判为 Demo |
| 真实会话、文件验收、配置回读 | 未执行；无实验／试次／评价 ID |
| 类型检查与测试 | 本次未重跑；此前业务改造已有独立记录，不将历史通过写为本次新证据 |

结论：INT-01.1 因执行权限受阻，记录 ISSUE-007。端点监听不等于真实验收通过；当前没有业务故障证据。下一步是在具备本机连接与浏览器访问能力的环境，从平台运行状态页针对实际 octoagent 配置执行接入验收，保存生成的实验、试次和配置／文件证据。

## 当前检查点

- 检查点：CP-001；日期：2026-12-10（Asia/Shanghai）。
- 本轮目标：补齐当前项目长程开发文档；DOC-01 已完成，后续业务开发未在本轮启动。
- Git HEAD：`848c7b7`（first commit）。大量已跟踪修改和未跟踪实现已存在，因此 HEAD 不是当前代码的完整快照。本轮不提交或归档业务差异。
- 当前实现已具备任务、实验、执行、评价、报告、回归及诊断相关代码。功能存在与真实验收完成分别记录。

## CP-001 本轮实际检查

| 检查 | 实际结果 | 结论边界 |
| --- | --- | --- |
| `git status --short`、代码/脚本/既有文档阅读 | 存在大量既有业务改动；`.env.example` 已删除 | 本轮保留原工作区，仅新增长程文档并追加 README 入口 |
| `bun run benchmarks:validate` | 退出 0；20 题，dev 17、regression 2、hidden 1；errors 空 | 仅定义、附件及评价器注册，不是审核发布量 |
| `bun run check` | 退出 2；根 TS 在 `tests/unit/octoagent-adapter.test.ts:186` 报 TS2769 | 后续 Vue 类型与生产构建未执行；ISSUE-001 |
| `bun test` | 退出 0；52 pass、0 fail、215 次断言、10 个文件 | 含 mock/进程内调用；静态页面测试使用已有 dist，不证明本轮新构建 |
| `bun run test:http`、`bun run test:browser` | 本轮未运行 | 旧轮次环境失败记录见实施验收记录，当前环境需重测 |
| 真实 OctoAgent / Judge / 720 次 A/B | 本轮未执行 | 不得声明真实闭环或全量目标完成 |
| 文档完整性、相对链接与差异检查 | 共 11 个新增文档（根 AGENTS + 目录下 10 个文件）就绪；本地 Markdown 链接检查通过；本轮文档空白检查通过 | 覆盖本轮交付文件，不将旧文档缺链计为已修复 |

## 与历史记录的区别

旧《实施验收记录》记录 44 项测试通过及当时的类型/构建通过。本轮实际测试为 52 项，但 check 失败；两者属于不同工作区状态，不能互相覆盖或合并。旧方案中 12 题与 README 早期 9 题均为历史基线；当前 YAML 数量以本轮校验为准，正式发布数量尚无新证据。

## 已交付与下一位置

已交付 AGENTS、长程文档入口、产品目标、架构导航、计划、任务、进度、决策、问题、测试与接续说明，并在项目 README 添加入口。

若后续授权继续开发，先执行 ENG-01，再 ENG-02；真实 HTTP/浏览器环境随后重测，外部模型和 Benchmark 依赖按任务表解锁。本轮没有将平台状态改写为“全部完成”。

## 后续检查点模板

```text
CP-编号 / 日期 / 任务 ID / 授权目标：
起始工作区与改动文件：
实现和行为变化：
验证命令、结果及证据：
新增或解决的问题/决策：
剩余限制和下一任务：
```

后续保留有用历史摘要，最新检查点置顶；同一条命令在不同代码或环境上的结果分别记录。

## CP-011 / 2026-12-11 / BENCH-01.4 完成

- 路径：protocol/eval/constants、server/task-fixtures/routes-benchmarks、BenchmarksView、tests/unit/task-review-evidence.test.ts、scripts/review-ui-smoke.ts、docs/API。原文件、定义、评价器版本和完整证据以哈希归档，审核绑定不可变包；发布重新检查定义/附件/样例/截图/评价器。审核身份明确human/ai/unspecified，不默认人工。发布按独立ID跨版本计数。
- 验证：bun run check通过（check-final.log，构建体积警告仍在）；bun test 96 pass、0 fail、509断言；bun run benchmarks:validate 20题无错误；git diff --check通过。证据根data/goal-acceptance/CP-011。专项19项146断言通过。
- 真实Chrome：bun scripts/review-ui-smoke.ts --output data/goal-acceptance/CP-011/review-ui，passed；隔离库发布TEST AI v1后新建v2草稿，旧版本入口、AI身份、两条审核包及下载hash匹配；截图/summary归档。临时库清理，无Agent/Judge调用，无真实业务审核或生产发布。
- 剩余：BENCH-01.5开始八题v3蓝白视觉契约；120题、来源审核、Judge真实校准、真实退化修复及720次仍未完成。

## CP-012 / 2026-12-11 / BENCH-01.5 完成

- 路径：八个benchmarks/dev/ui-*.yaml升v3、browser-fixtures/smoke/benchmark-audit/validate-benchmarks、browser.ts、prepare-ui-library、browser-style-target-smoke、PROVENANCE。公开main/body蓝白颜色和3px边框契约，主题映射Q01；缺/重复样式目标明确failed，design-system-check@1.1.0。三类独立缺陷及缺失产物。
- 命令：bun scripts/browser-smoke.ts --output data/goal-acceptance/CP-012/browser-final：8题、40组、160评价全部匹配，原HTML/截图/定义hash/评价器版本归档。另真实Chrome缺失与重复main专测2例passed。早期browser目录不含最终定义hash且主题指标曾Q04，只以browser-final验收。
- 逐页查看八题390/1440正例16张实图，检查提示/规则/正反例源码及实际结果。ai-business-review.json记录Codex AI身份、逐题理由和hash，不冒充双人或人工；共享project-ui-component-template-v3一个模板家族，非八个独立页面家族；内部使用，不声明外部分发许可。
- 候选库：data/delivery-candidate，八题通过应用API真实重验并不可变归档。初次新脚本误读TaskVersion.input导致失败，修为prompt；保留失败日志，修复后8题verified。发布操作被自动审批拒绝，依据AGENTS不授权发布；未执行被拒操作。用户随后明确“允许候选库审核发布”，再经审批执行成功，ui-v3-publication.json：8独立ID、dev8，checked/published历史及证据保留。不修改默认库，不对外部署。
- 验证：check-final.log通过，新增脚本类型错误已修复，typecheck-last.log通过；新构建后bun-test-final.log 96 pass/0 fail/509断言。benchmarks:validate 20题无错；audit核对当前YAML直接解析定义hash（文件夹taskSetId为导入元数据），160结果与隐藏40条关联。git diff --check通过。
- 剩余：120题、来源扩展/隔离、Judge校准、真实退化修复、720次未完成；搜索空状态可见性等断言可继续细化，当前AI审核不是穷尽错误证明。下一REL-01.5真实监测预算故障。

## CP-013 / 2026-12-11 / REL-01.5 完成

- 路径：scripts/real-cancel-smoke.ts新增--budget-fault；sanitize.ts、tests/unit/sanitize.test.ts。普通无限Token设置未改变，故障只在隔离诊断实验使用10000观测Token阈值。
- 首次run-BVn2fQ：1次任务、15744 Tokens，busy→超限→remoteAbortAcknowledged=true→not-listed，执行budget-exceeded且已评价；脚本断言失败，因为Trace.tokens被通用秘密规则误脱敏。没有改写失败summary。
- 新专项先复现0 pass/1 fail，再仅允许tokens/estimatedTokens确切键的有限非负数；字符串、负数、无穷/NaN、对象及token/apiToken/accessToken仍脱敏。修复后1 pass/6断言。
- 真实复验：bun scripts/real-cancel-smoke.ts --base-url http://127.0.0.1:54705 --budget-fault，data/budget-acceptance/run-KNgtzy/summary.json passed，1次任务、15730实际Tokens、约13.8秒，Trace数值和attempt一致；远端busy→abort HTTP确认true→not-listed；本地budget-exceeded/evaluated、实验completed，1尝试、1评价。trial56d440cb-2a8e-4f89-97ab-045553bf5e11，evalf8862143-6ba3-4adf-8376-5bc942b64384。config-unverified保留，不据此当正常能力通过。
- 两次故障任务共31474 observed Tokens，实际费用未知。阈值是滞后监测，不是提供方预先硬限。脚本拥有HTTP监听已关闭；54705历史PID2961本轮重新lsof确认，仍留供后续依赖，不停止用户服务。
- 新构建check-after-budget.log通过；新构建后bun-test-after-budget.log：97 pass、0 fail、515断言。证据根CP-012（预算工作沿用该日志目录）。真实退化修复和全量实验仍未完成。

## CP-014 / 2026-12-11 / REL-01.6 技术门禁完成

- 路径：server/paired.ts/routes.ts、tests/unit/regression-eligibility.test.ts。退化确认先核对冻结的实际评价版本：同非空策略hash的可信通过→失败，或双方正式且有限分数下降。待核实、策略不同、未下降禁止确认；比较页面与API复用资格函数。可信执行失败可以缺完整数字评分，仍保留分类退化。
- 先复现接口误将无退化配对确认（0 pass/1 fail），修复后专项及workflow共11项83断言通过。全量测试暴露Demo毫秒耗时导致“相同Agent”并非严格同分，改为在隔离测试明确构造等分报告；不放宽业务断言。最终98 pass/0 fail/527断言；check构建通过，最后路由查询与断言修改后typecheck通过。git diff --check、20题定义校验通过。日志data/goal-acceptance/CP-014。
- 不修改真实历史报告，不声称此单元/Demo用例满足真实退化修复闭环。真实闭环仍未完成。下一BENCH-02.1核验外部题源许可与首个改造试点。

## CP-015 / 2026-12-11 / BENCH-02.1 完成

- 上游：Farama-Foundation/MiniWoB-plusplus固定提交63ef788082fc5f51bd8f134ff8135831f6621457。web核对MIT声明，GitHub connector按精确提交fetch_file读取LICENSE及click-checkboxes HTML，原UTF-8字节保存在benchmarks/sources/miniwob-plusplus，Git blob SHA1与SHA256均核对一致；SOURCE.json及ADAPTATION.md留档。未运行上游Python/Selenium环境，不复制第三方图片。
- 新题MW-CHECKBOXES-001@1，module Make，dev，family=miniwob-checkboxes。由操作随机网页改为构建固定中文通知偏好表单，精确集合校验、成功/错误反馈、纠正重提与双视口；不能与上游成绩比较。同家族只放dev，不按随机变体增加独立家族数。
- scripts/external-pilot-fixtures.ts/smoke.ts：独立data/delivery-candidate应用API导入草稿、实际Chrome四组12条结果匹配；多选未剔除/溢出/缺失分别失败，good全部通过，uncoveredRules=[]。packet原文件/定义/评价版本/截图哈希归档；data/goal-acceptance/CP-015/pilot/summary.json passed。实际查看390/1440两张实图，AI具名审核文件ai-business-review.json。无Agent/Judge调用。新题保留draft，没有扩张此前8题发布授权，候选已发布数仍8。
- validate-benchmarks新增来源manifest原文件hash、Git blob、固定提交和同家族跨集合检查，--root支持隔离验证。provenance-cli测试真实篡改许可、定义、提交及隐藏集克隆，全部被拒；1项6断言通过。check-pilot.log通过，后续CLI/测试typecheck-pilot-final.log通过；新构建后99测试534断言通过，21定义无错，diff检查通过。日志部分在CP-014目录，实际浏览器和审核在CP-015/pilot。
- 首个来源试点完成，不代表120题/许可全库完成。Judge真实校准、真实退化闭环、规模实验仍未完成。下一EVAL-01.4补模型关键规则显式阈值，不把低质量返回一律当关键规则通过。

## CP-016 / 2026-12-11 / EVAL-01.4 完成

- 路径：vlm-judge.ts、routes-benchmarks.ts、validate-benchmarks.ts、tests/unit/judge-threshold.test.ts、AUTONOMY/ROBUST定义。Judge1.2.0支持显式minimumRating，统一0~5量表、包含边界；保留原始评分和decision证据。非法参数不调用模型、非法评分缺证据。无阈值兼容旧版本，未批准校准的失败仍参考。
- 先复现旧行为两项失败，再修复；阈值/校准专项8项73断言通过（随后增加任务接口验证）。最初新测试tuple类型错误已用as const修复，没有绕过类型检查。check-final.log通过，21定义校验和diff检查通过；新构建后bun-test.log 102 pass/0 fail/584断言。
- AUTONOMY从3升4、ROBUST从1升2；required模型规则最低3分。没有覆盖旧数据库版本，没有Judge/Agent调用，没有审核发布。真实逐规则正反例、校准批准和业务审核仍待完成，不能从单元测试推导这两题已通过。
- 首个外部试点和候选8发布保留；120题、真实Judge校准、真实退化修复、720次前置证据仍未完成。

## CP-017 / 2026-12-11 / BENCH-01.6 完成

- 路径：token-cleaning.ts、registry/index/protocol常量、json-records-match共享索引函数（原语义/版本不变）、ROBUST@3、unit/token-cleaning、robust-fixture-smoke、task-fixture-smoke/benchmark-audit、API。冻结原输入推导期望，不另附答案；公开首条去重/保留行修复/按字段计数，records五字段与report四个统计值分别严格验收。
- 输入只读核对33条/32唯一ID/1重复；保留行缺team2、负tokens1、非数字tokens2，fixed=5。测试独立手写小样例证明首条策略与字段计数，拒绝错值/类型/重复/额外/缺失/伪造统计；参考损坏skipped，缺输出failed。8专项63断言通过（含原隐藏题）。
- robust-fixture-smoke实际客观8组56评价匹配，uncoveredRules=[]，rulesNotRun明确Judge及Trace，modelRulesVerified/businessReviewed均false。原fixtures摘要failed保留：误将旧表达式==字符串零预期为failed；实际旧规则宽松passed，新严格规则正确failed，修正旧规则预期后另写robust-fixtures-final，不放宽新断言。脚本最初隐式any类型错误已修复。
- task-fixture-smoke补定义hash/评价器版本，重跑hidden-fixtures客观8组40评价通过。audit现支持多个--task-fixture-evidence，并校验定义hash；关联当前56+40条结果，旧无hash证据只留历史。目录data/goal-acceptance/CP-017。
- check-final.log通过；初次全测与构建重叠，不据此作新构建证据，构建完成后bun-test-final.log再跑：106 pass/0 fail/607断言。typecheck-final.log通过，21定义无错，diff检查通过。无Agent/Judge调用，无新发布。
- ROBUST@3仍未做Judge/Trace/真实业务/来源审核，不能因客观通过计发布；候选发布仍8。最终120题、Judge校准、真实退化修复、720次未完成。

## CP-018 / 2026-12-11 / REL-01.7 试点不可比较

- scripts/real-regression-smoke.ts与typecheck-regression.log通过。只读实际/provider目录后选择现有huoshan DeepSeek Flash及volcengine/glm-5.4；未改用户Agent配置，隔离新候选模型。真实两次任务，不是720次。
- data/regression-acceptance/run-xGzOWQ/summary.json：not-comparable。DeepSeek trialf515db27-6f5f-4976-80e7-4cc6a716febb done/config ok，100分、formal true、coverage1，1个index.html(7890B)、141301实际Tokens，约76.8秒；evalf2c8893d-6aff-4123-aabc-0797612b683f。
- GLM trial95a7dce3-e89b-46b1-88a9-c6700fc17f53在300秒时限内未取得产物/可信回读，aborted/config-unverified，verdict unverified/formal false，Token未知；Trace远端取消确认true。evalf6b3dcb7-ce2b-4500-911c-fe118f481441。已知模型目录不等于真实完成能力，不把参考0分/取消当质量退化。
- planned2/submitted2/evaluated2/正式数值评价1/可比配对0，delta null、regression false，未确认问题、未造复验或关闭。已冻结基线，旧评价与基线逐字不变；report.json/html/comparison/summary归档，自己的HTTP监听已关闭，依赖54705留用。实际费用未知。
- REL-01.7 blocked：ISSUE-019候选模型完成/回读未证实，后续选择另一可用配置或排查服务，不重复同一300秒失败。
- 新发现边界：ArtifactStore默认data/workspaces在仓库内，而原生source session/instruction.ts 124行起findUp AGENTS.md到worktree；可能把开发指令自动带入测评Harness。尚未实证具体指令内容进入此会话，不据此改写旧结果。REL-01.8先补外置工作区/正式门禁，继续独立任务。

## CP-019 / 2026-12-11 / REL-01.8 完成

- 路径：config/runtime/storage/preflight/operations、.env.example、workspace-isolation单测、TESTING/API。可选EVAL_WORKSPACE_ROOT默认undefined，执行外置而数据库/资产/证据仍在dataDir。正式真实适配器禁止仓库内工作区、debug警告，规范化符号链接，实际执行根读写探针不删除已有试次文件。运行状态显示实际根。
- 专项及workflow12项81断言通过；新增operations路径断言后全仓108 pass/0 fail/618断言（bun-test-final.log）。check.log通过，后续operations/API断言类型检查typecheck-final.log通过；diff检查通过。
- 实际：EVAL_WORKSPACE_ROOT=/private/tmp/agent-eval-execution/cp-019 bun scripts/real-acceptance.ts --base-url http://127.0.0.1:54705 --unlimited-tokens。data/acceptance/run-TeIvCI/summary.json passed/accepted true：1任务20888 observed Tokens、约20.2秒，trial7d8e7515-ae03-4348-9aa1-a93337ea7720，evalfd1f0ee7-e454-4ef3-9a39-79202235877d。数据库实际workspaceDir在/private/tmp仓库外，源输入与实际输出nonce相等，模型原生回读匹配；external-workspace-proof.json归档，未输出nonce值。真实费用未知。
- CP-018远端清理补证：首次猜测工作区缺少attempt-1导致只读ownership mismatch，无任何会话操作；改从数据库取实际路径后唯一拥有会话not-listed，remote-cleanup.json保存。原生消息元数据（不含正文/工具输入输出）表明GLM确有模型元数据和一次完成bash调用，后续在时限内未完成；取消后MessageAbortedError。仍不可比较，不将本地缺回读或未知总量改填为0，不宣称上游模型不可用。
- 局限：目录隔离不等于OS权限沙箱，也未认证全局Harness。旧仓库内试点保留并记录环境风险；不能据此宣布隐藏集隔离完成。无默认数据重置、无提交推送，依赖54705仍留供后续内存Judge引用。

## CP-020 / 2026-12-11 / 更换候选配置仍不可比较

real-regression-smoke新增candidate-provider和实际workspaceDir记录，类型检查通过。只读核验后，在/private/tmp/agent-eval-execution/cp-020对照huoshan现有模型与w3 DeepSeek-V4-Flash。run-enMpNN/summary.json not-comparable：基线trial8167d225-a9e8-46e4-bf99-5dae3f00ae8c done/config ok、100分/formal true/coverage1，77843 observed Tokens/约71秒、index.html12155B；eval747e8145-cc08-49ab-8d97-3d5e601c23cf。候选trialc36fca6c-8efc-429a-b717-0441c42a8442依既有max_infra_retries=1重试一次后failed/infra_error、无产物、config-unverified/unverified；eval8a7a635d-f74a-4b5d-aaae-76e6baa16b00。

计划2试次、2评价、3个execute attempt、Trace提交计2，正式数值1、可比0，delta null。未确认退化/生成复验/关闭；原评价/冻结基线不变，JSON/HTML报告归档，拥有HTTP已关闭。只读原生元数据确认两候选尝试均not-listed，只有UnknownError/未完成assistant占位0。usage-correction.json独立勘误候选总量为未知，不改旧snapshot/报告；原0不得作免费或零用量结论。金额未知。REL-01.7仍blocked ISSUE-019，不原样重跑GLM/w3。

## CP-021 / 2026-12-11 / 目标题源核查与MiniWoB扩展原料

SOURCE_AUDIT.md核对75外部/45内部及来源组成，没有以任意生成题替换。DesignBench固定a1e58d66ecbf1f77848bc5529ee7bbbe33bc25ba完整树无许可文件，关联HF页无数据卡；权利未核实，不计可发布。Design2Code固定7a575e4c33f417c4be5c64072b8f5798de0d0f99分别核对CODE_LICENSE MIT和DATA_LICENSE ODC-by及blob；单项网页/图像权利不能由数据库声明推导，本轮未导入页面或运行官方评价。

已取得MiniWoB四原HTML enter-date/use-autocomplete/book-flight-nodelay/choose-list，原UTF-8/Git blob匹配，SOURCE-EXTENSION-v1.json保存hash/commit及MIT。原SOURCE.json不改。连接器个别传输失败重试成功，没有使用不明来源。只归档源文件，不执行依赖或作为Agent输入，尚未计新审核题。固定源证据CP-021/designbench-tree-audit.json。

## CP-022 / 2026-12-11 / REL-01.9 完成

adapter只从assistant采计Token，有限正值继续流式监测，0需非空finish字段。未完成占位0、非法数值和用户消息不建立模型用量，先复现误计再修复。native assistant明确错误且不busy/retry时立即infra_error收敛，保留abort确认；仅归一化hasError，不保存上游正文。重试期间或后续成功不被旧错误阻断，专项先失败再通过。10项47断言通过。

check-final.log通过，后补重试测试typecheck-final.log通过；新构建全仓111 pass/0 fail/632断言，diff通过。日志CP-022，未新增付费任务；用实际原生消息结构做确定性回归，不声称提供方已恢复。

## CP-023 / 2026-12-11 / BENCH-02.2 完成及获授权发布

- 四题MW-DATE-001/MW-AUTOCOMPLETE-001/MW-SHIPPING-001/MW-FLIGHT-001各v1/dev，日期边界/前缀与键盘选择/配送费用联动/航班最优方案和返回状态；来源固定MiniWoB四原HTML+MIT。任务提示、目标文件、步骤、指标与缺陷清楚，生成器禁止同版本静默修改，不以ID克隆计独立行为。四题共用评价侧frame，保守登记1个family=miniwob-control-workflow-v1；原checkbox family保留，不宣称5题等于5模板家族。
- 路径：四个benchmarks/dev/miniwob-*.yaml、miniwob-expansion-fixtures/generate/smoke、publish-miniwob-candidate、PROVENANCE/来源ADAPTATION。真实Chrome四题四组（正确/行为缺陷/溢出/缺失）共48条评价匹配，uncoveredRules=[]；另声明步骤前缀探针在390/1440保存动作后状态，与完整规则验证分开，不冒充整题评价。只在候选库导入草稿，无Agent/Judge调用。
- 逐张查看16张桌面/移动初始/动作后实图，核对源码、公开要求、正反例、MIT源差异；ai-business-review.json记录真实Codex AI身份/逐题理由/截图hash/局限，不伪写独立人工评审。外部原始Python/Selenium环境及官方成绩未运行。
- 发布前只读核对五题（含CP-015 checkbox）定义、当前不可变验证包、图片、审核hash，publication-readiness.json ready。用户随后明确“允许这五题候选库发布”，经环境审批执行publish-miniwob-candidate --publish成功。publication.json保留转换前状态，新增独立publication-state.json读取真实DB证实转换后13独立ID/13版本、dev13、design9/make3/studio1、登记家族3。既有8题不改，默认库不改，不对外部署。
- 验证：check-expansion.log通过；新构建后bun-test-expansion.log 111 pass/0 fail/636断言，后加发布工具typecheck-final.log通过；25定义校验无错，diff通过。日志部分CP-021，真实浏览器/审核/发布证据CP-023。所有拥有HTTP/Chrome已关闭，仅既有54705依赖服务留用。
- MiniWoB规划5道内部改造已具材料及已授权候选发布；整体仍未达120。来源审查见SOURCE_AUDIT，DesignBench/Design2Code素材权利仍未核实；真实Judge标注/校准、退化闭环、720全量仍未完成。

## CP-024 / 2026-12-11 / EVAL-01.5 材料准备完成

- 固定Interaction2Code 29d8af1572888d33b028ef001dc8452f9e88497b完整树未找到许可文件；HF数据卡有结构说明但未明确数据许可，项目站点声明不自动等于全部数据/图像授权。元数据CP-024/interaction2code-tree-audit.json，SOURCE_AUDIT更新；未下载其样本或冒充官方成绩。
- 路径：calibration-case-bank/prepare-calibration-bank/calibration-review-page/review-ui-smoke/verify-calibration-bank、evaluator/calibration-bank、unit/calibration-bank。已实际Chrome渲染30个受控候选页面（不是Agent输出）：校准10/验证20，30不同图像hash；校准家族1、验证家族2，严格不跨集。四种类别均覆盖验证集。Rubric在渲染前复制冻结；任务/HTML/图片/动作上下文逐文件hash，bank.json SHA256=8cb8cea837bb14ee8bc7474f4794f20b91ed184ceb1fa60fe03a52dbd3157646。
- 目录data/judge-calibration/rendered-bank-v1：review.html离线盲评页不显示类别/划分/作者预期等级，默认身份/类型/独立声明/分数全空，需每例理由才导出；两份空JSON模板，不代填评审。30截图实际生成，非stub；没有真实Judge请求/真实评审分数/批准策略，不能当已校准。
- material-integrity.json issues=[]，源/图像hash与路径范围/跨集家族和图像隔离检查通过；模型正式calibrationSchema明确拒绝此候选材料结构。篡改、越界路径/符号链接、复用和伪造标注被专项拒绝，3项11断言通过。最初准备脚本cases隐式any已修复，未放宽类型检查。
- 实际Chrome review UI passed：真实30例页默认无分数、不完整导出被阻止；隔离TEST ONLY两例页验证源码只作文本、不执行、AI类型导出与回看字段。测试导出不在正式材料目录，无实际标注。已查看实际页面截图，不声称30例获人工标签。
- check.log通过、后补专项/脚本typecheck-final.log通过；新构建全仓114 pass/0 fail/647断言。下一仅对校准集单例做有限真实三重复试点，不碰保留验证集、不生成审批。

## CP-025 / 2026-12-12 / EVAL-01.6 单例真实重复试点完成

judge-repetition-pilot先执行默认计划（run-F1Hanu，0模型请求），typecheck-pilot-final.log通过；后经环境审批显式--run，对已冻结校准集单例执行三次真实doubao-seed-2.1-pro图像请求。run-AZbHAp/summary.json：three-real-responses-recorded-not-calibrated，3计划/3请求/3成功，归一等级[3,3,3]、range=0，提供方响应ID三者不同，实际观测9163 Tokens，金额未知。请求body与成功原响应及hash保存，无鉴权头/凭据/上游错误正文落盘；内存provider引用沿用已授权方式。没有访问20例保留验证集，没有改Rubric，没有代填标签或生成批准策略。

单例一致性不代表整体可靠性或30例已校准。30例材料仍需双人独立标注、其余真实三重复、合议/审计及签审。脚本session48749已退出0，无遗留运行任务。此前check与114测试647断言仍为最新完整检查，后加pilot脚本类型检查通过，diff检查通过。

## CP-026 — 2026-12-12 独立标注导入审计

EVAL-01.7完成。packages/evaluator/src/calibration-annotations.ts、scripts/audit-calibration-annotations.ts、tests/unit/calibration-annotations.test.ts及JUDGE_CALIBRATION.md：审计两份盲评导出，验证冻结文件、bank SHA、完整案例集、重复/未知条目、身份规范化去重、整数等级和非空理由；原字节归档新目录并记录hash，保留分歧原分和理由，不自动合议、不修改bank。AI材料可存但无双人工资格；自述身份不等于认证。无真实标签导入或模型调用。

验证：bun test tests/unit/calibration-annotations.test.ts 4通过16断言；bun run check退出0；新构建后bun test 118通过/0失败/663断言/29文件。日志data/goal-acceptance/CP-026/check.log、bun-test.log。git diff --check通过。CLI未运行真实标注，因当前尚无真实导出；未声称正式校准成立。候选13发布不变，120/退化闭环/720均未完成。

## CP-027 — 2026-12-12 任务覆盖分类版本化

BENCH-01.7完成。packages/protocol/src/types.ts新增可选TaskCoverage；packages/task-schema/src/schema.ts严格YAML coverage五字段与camelCase往返；apps/server/src/db.ts可空coverage_json迁移/版本持久化。旧版本不回填，审核定义hash包含新分类，实验引用原任务版本。API文档和ADR-025同步。当前25定义尚未填写新字段，不为补分类擅自重写已发布13题或撤销审核；外围来源/家族记录保留，后续需逐题分类材料。

验证：tests/unit/task-coverage.test.ts两项14断言，含磁盘老库迁移前后定义hash不变、重新打开、后续版本不漂移实验快照、字段变化使定义hash变化、严格校验；bun run check退出0，新构建bun test 120测试通过/0失败/677断言/30文件。bun run benchmarks:validate退出0/errors=[]；git diff --check通过。日志data/goal-acceptance/CP-027。这里120是测试数量，题库仍13发布/25定义，最终120题验收未完成。未运行新增真实模型或浏览器实验。

## CP-028 — 2026-12-12 发票回款对账场景

BENCH-01.8完成。新增内部合成assets/invoice-reconciliation-v1.json与INSIGHT-RECONCILE-001@1，完整coverage分类。6发票7付款，整数分、部分付款、void、超付、同客户不同发票、零额、截止日边界。invoice-reconciliation-check@1.0.0从冻结SHA输入独立推导，严格核对每行/类型/顺序/汇总；非法参考或溢出skipped，答案不是任务附件。改动包括新evaluator及registry/protocol/export、unit测试、invoice-reconciliation-smoke脚本、PROVENANCE、API、ADR-026。

验证：4专项20断言通过；10受控样例实际评价全部匹配（正确、void误计、日期边界、负欠款、金额字符串、同总额错分摊、错误汇总、漏零额、错序、缺输出）。证据CP-028/objective/run-VEcV0o及修正类型后run-nwkv7W。初次check因样例回调返回类型推断失败，显式类型修复后check-final.log退出0；新构建全仓124测试/0失败/698断言/31文件；26定义校验errors=[]；git diff --check通过。日志data/goal-acceptance/CP-028。

限制：新题草稿，未导入候选库/业务审核/发布，未执行真实Agent或Judge；候选仍13发布。不替代外部75题目标或全部内部覆盖。

## CP-029 — 2026-12-12 对账题真实Agent验收

INT-01.3完成。scripts/real-invoice-smoke.ts从现有business验收流程收敛为一题，隔离数据库与/private/tmp/agent-eval-execution/cp-029/run-*工作区。只读原配置，为本轮单独建Insight配置，无Token上限、600秒任务时限，保留真实重试策略。TESTING补命令。已先确认54705 health200/PID2961。

实际命令bun scripts/real-invoice-smoke.ts --base-url http://127.0.0.1:54705 --unlimited-tokens退出0；证据data/invoice-acceptance/run-xDkWbI/summary.json、CP-029/real.log。一次提交/一次尝试，trial09d84532-4c85-4e1f-ba36-f70ae0adbb6e、evaluation1da3c305-7678-4e04-8ef8-73aeefee2b73，done/configCheck=ok，原生元数据回读huoshan/volcengine/deepseek-v4.1-flash，verdict passed/formal true/100分/coverage1。实际41538 Tokens、37075ms，金额费用未知。冻结TaskVersion.coverage五字段实际回读正确。

已读取回收JSON逐发票核算：A欠12500逾期，B结清，C欠10000截止日当天不逾期，D超付500不抵扣他单，E欠8000未到期，F零额保留；汇总60000/30000/30500/500、逾期1张12500符合公开合同。归档1000字节SHA256=07f7454162286f0046a24346c2ce6cd02271655a750d313ae3c607a185657758，实际归档字节hash核对及realpath工作区在仓库外，见CP-029/proof.log与ai-business-review.json。AI具名复核，不冒充人工或双人标注；无自动候选发布，仍13已发布/26定义。

验证新脚本typecheck退出0、git diff --check通过；业务代码未变未重复全仓测试（最近CP-028的124测试698断言）。一次只读DB检查误用storage_path列失败，按storage.ts实际内容寻址路径核对归档后通过；不影响真实任务结果。未宣称多次可靠性、隐藏沙箱或最终120/校准/退化/720完成。源依赖服务留用，本轮监听已随脚本结束关闭。

## CP-030 — 2026-12-12 对账候选不可变审核包

BENCH-01.9完成。scripts/prepare-invoice-candidate.ts校验CP-029实际输出/AI复核与CP-028反例材料hash，候选API导入内部合成来源、冻结附件、coverage任务版本；实际good为真实Agent回收输出，8个语义坏例及缺失样例，10条评价符合预期。不可变packet绑定样例原字节、定义hash、评价器版本；taskFixtureCurrent核验通过，fixtureRef=7542763aea832a6a59a0714c2ea3c76faa67af74cfd169933b4fec2757bd835e。data/goal-acceptance/CP-030/run-KvUe0d含verification-packet与publication-readiness。导入后新题draft，已发布仍13；默认库未改、无模型调用。

scripts/publish-invoice-candidate.ts默认只读，已实际运行readonly-check通过；显式--publish保留给用户授权，当前未运行。只读重核真实/客观/AI材料hash、定义文件/hash、packet current；类型检查typecheck-final退出0，diff通过。业务代码未变，不重复CP-028全仓测试。发布审批问题已发，依据AGENTS明确不授权发布及之前13题授权范围；等待期间继续其他可执行项，不将候选审核材料当已发布。

## CP-031 — 2026-12-12 失败候选真实Judge复评

EVAL-01.8完成。先确认54705 health200，再用既有judge-repetition-pilot --case df6b3336c9782740 --run，严格单个calibration失败候选、不碰validation。3请求3成功响应，provider:huoshan:doubao-seed-2.1-pro，等级1/1/1、range0、provider响应ID不同，7197 observed Tokens，费用未知。原始成功请求/响应及hash位于data/judge-calibration/repetition-pilots/run-YsHapq，日志CP-031/judge-failure.log。命令session23684退出0。

新增scripts/audit-judge-pilots.ts只读核对bank文件、请求/响应原hash、任务需求/Rubric/截图上下文、截图原字节、评分/量表、usage和provider ID，排除未运行目录；独立案例按ID去重。实际汇总issues=[]：2/10校准案例、6真实请求、0验证案例、16360累计观测Tokens。报告data/judge-calibration/pilot-audits/run-6iseYS/summary.json，日志CP-031/audit.log。未填人工标签、合议、策略或正式校准；不要由这两例推导30例表现。JUDGE_CALIBRATION文档同步。typecheck-final退出0、diff检查通过；未改业务代码，不重复CP-028全仓测试。对账题发布授权仍待答，候选13发布不变。

## CP-032 — 2026-12-12 校准批次部分成功、超时停批

EVAL-01.9计划对剩余8例各3调用，实际依规则首错停止：7提交/6成功/1超时。tabs好例run-kAk3C3三次3分、9897Tokens；tabs占位失败run-60PLDj三次1分、7307Tokens。email好例5a75a2f6ac687b83首请求run-ptkV7e在60000ms TimeoutError、0成功、无receipt，后续5案例未发起。日志CP-032/real.log，session29841退出1。不自动重试该超时或变更固定Rubric，不据超时判页面质量/模型不可用，超时用量未知；EVAL-01.9保留blocked ISSUE-023，可继续其他独立工作。

增强audit-judge-pilots核对run.providerModel与raw.model、跨案例请求模型/实际返回模型漂移；本轮实际服务返回doubao-seed-2-1-pro-260915，全12成功响应一致。汇总data/judge-calibration/pilot-audits/run-n0DGyh issues=[]：4/10校准案例、12成功请求，0验证调用；成功观测33564Tokens，但包括失败请求的overallUsageTokens=null，未知金额不填0。失败/计划目录分别列出，未代填标注/合议/策略。

BENCH-01.10完成：benchmark-audit显示coverage完整声明1/26、缺失25版本，以及能力/框架/语言/家族/来源声明计数，明确非审核/真实配置；重建BENCHMARK_AUDIT.md及CP-032/benchmark-audit.log。未带历史证据参数，因此当前审计未重验旧Chrome或其他客观材料，旧证据仍在原checkpoint。typecheck-final退出0，git diff --check通过；业务代码未变，未重复CP-028全仓测试。对账发布授权仍待答，候选13发布不变，Goal active。

## CP-033 — 2026-12-12 MiniMax新候选有限比较

REL-01.10完成有限试验，REL-01.7真实退化闭环仍blocked。只读服务health200，huoshan目录实际含MiniMax-M4、volcengine/deepseek-v4.1-flash、volcengine/glm-5.4；本次选择未试过的MiniMax，不重跑旧GLM/w3。命令EVAL_WORKSPACE_ROOT=/private/tmp/agent-eval-execution/cp-033 bun scripts/real-regression-smoke.ts --base-url http://127.0.0.1:54705 --candidate-provider huoshan --candidate-model MiniMax-M4。独立run-R5meBe，session71531已退出0，语义状态not-comparable；不把脚本退出0当退化验收通过。

两个实际trial（4e5c0f12-2fd0-4972-be1e-50fd2b6a0076、e4f49345-52f1-4e0f-be75-43839bf23b23）均300秒超时aborted/config-unverified/usage=null。基线index.html7126B，候选14133B；两个页面客观4规则参考100分/coverage1，但formal=false/verdict=unverified。评价5eb27e74-e774-4058-af2b-c51096ffdc95与7836fe91-97af-4f6d-948c-0cc756230e01。计划2/实际提交2/尝试2/评价2/正式0/有效配对0，不确认退化、不生成复验。原基线与评价内容不变，HTML/JSON报告已导出，data/regression-acceptance/run-R5meBe，CP-033/counts.json明确分母和null用量/金额。

两目录远端取消ack=true，实际GET /session/status分别空列表，CP-033/remote-cleanup.json证明本轮远端已收敛；自启监听已关闭，依赖54705留用。没有修改业务代码，未重复测试；git diff --check通过。重要限制：虽然候选产生实际文件，未取得可信完成/模型回读，不能宣称该模型已通过接入，也不能从超时断言整个提供方不可用。后续不原样反复付费重跑同300秒UI任务，先排查原生迟迟不结束的原因或改用独立的新业务试验。120/校准/真实退化/720仍未完成。

## CP-034 — 2026-12-12 原生长尾诊断与部分用量修复

REL-01.11完成。scripts/inspect-regression-native.ts严格目录和实际任务标题匹配CP-033两个已取消会话，只读GET列表/消息，不发模型请求，仅保存role/finish/model/time/Token和tool状态/文字长度，不保存消息正文、推理正文、tool输入输出或错误正文。初次标题误写多了“语义”导致0匹配，改为定义实际标题后诊断退出0，native-metadata.json在CP-034。两组此前持续tool-calls、最后取消后MessageAbortedError，并无stop/end_turn；因此不是已证明适配器漏收完成信号，不能提前按文件存在判成功。MiniMax有长推理部件（仅长度记录），不据此声称特定业务原因或提供方不可用。

REL-01.12完成：发现取消/异常返回丢弃lastTokens。packages/adapters/src/octoagent.ts提升观测变量作用域，取消与异常保留usage.observedTokens和durationMs，不填tokens；adapters/types与protocol/ports同步，API/ADR-027解释部分观测不能替代总量。回归测试初次构造器用法错误已修；有效red证据test-before-final.log显示expected42 receivedundefined；修复后11专项51断言通过。新check退出0，新构建bun test125通过/0失败/702断言/31文件，diff通过；证据CP-034/check.log、bun-test.log。未运行新增付费验收。

事后原生已完成步骤分别报74737与114683Tokens，CP-034/observed-usage-supplement.json仅补充，不改CP-033历史尝试/评价/报告，完整总用量及金额仍null。事后读到的量不等于证明中断前adapter已观测全部，不能回填未知。真实退化/120/校准/720仍未完成，Goal active；候选13发布/26定义，对账发布授权仍待答。

## CP-035 — 2026-12-12 四类校准模型证据覆盖至9例

EVAL-01.10/11完成。未重试旧超时email好例，不碰validation；两批分别2与3个未调用calibration候选，共15次真实请求15成功。run-IPwMt3边界计数器2/2/2、9564Tokens；run-VxhAkK计数交互缺陷2/2/2、8825；run-FIhlZJ邮件失败1/1/1、7135；run-aVq9ri标签边界2/2/2、9098；run-NHa3Es邮件交互缺陷2/2/2、8653。本轮五组用量合计43275（以各原summary为准）。原请求/响应/hash在repetition-pilots，CP-035/real.log和remaining.log，sessions88379/90025均退出0。实际查看边界计数器与count7动作后图，仅材料核对，不填正式标签。

首次audit-final排除run-aVq9ri：一个原响应省略ratingMax，Judge客户端既定schema默认5，而审计未采用同一默认。修正scripts/audit-judge-pilots.ts仅undefined使用协议5（非法null/值仍拒绝），新增ratingMaxSource明确response/protocol-default-5；不改原响应。重审data/judge-calibration/pilot-audits/run-6QYA4m issues=[]，9/10校准案例27成功请求；四类分别好2/失败3/边界2/交互2，实际backend模型一致，范围均0；成功观测76839Tokens，含旧超时的overallUsageTokens=null，金额未知。唯一缺失5a75a2f6ac687b83之前60秒超时，保留旧证据，不自动重试。仍无双人标签/合议/正式批准策略，0验证调用。

typecheck退出0，git diff --check通过。仅脚本审计修正及实际材料，不重复CP-034业务全仓125测试。候选13发布/26定义，对账发布授权仍未答；真实退化/120/完整校准/720未完成，Goal active。

## CP-036 — 2026-12-12 缺例有界恢复及验证前方法冻结

EVAL-01.12完成。9个其他案例已成功后，唯一缺例采用显式改变网络时限的有界恢复，不原样重试60秒：judge-repetition-pilot增加--request-timeout-seconds，整数1..180/default60，summary记录，只有chat请求时限改变，生产客户端未改。先未加--run实际计划run-dPg9rk零请求；再--case 5a75a2f6ac687b83 --request-timeout-seconds 120 --run，run-lHsT95三次成功3/3/3、range0、11640Tokens，session14840退出0。CP-036/request-equality.log证明旧run-ptkV7e失败请求与新请求体SHA完全相同；旧失败及未知用量保留。

最新pilot-audits/run-fkS7ym issues=[]：10/10校准案例、30成功响应、0验证，成功观测88479Tokens，含旧失败的总体用量仍null。EVAL-01.9所需8余例现已全部补齐，但完整校准父项仍缺真实标签和独立验证。ISSUE-023本缺例网络时限阻塞由实际成功解除，不推导服务普遍低延迟或旧账单已知。

EVAL-01.13完成方法材料：scripts/freeze-judge-method.ts实际生成method-freezes/run-DtdgT8/method.json，SHA63716ec6f9b28db85c20121006d6d2bfd7f93cad0ce9cce5406e266dec4090d8。固定模型/backend/Rubric/hash、代码引用、重复3、120秒、temperature0、policy阈值1/1/2/4、验证20ID/计划60请求；状态method-frozen-not-calibrated，不是批准策略。尚未编写/执行独立验证采集器，需核对冻结方法后运行；未调用验证集。typecheck-final/diff通过；仅试点脚本/材料，不重复CP-034125测试702断言。候选13发布/26定义、发布问题仍待答、真实退化/120/正式校准/720均未完成，Goal active。

## CP-037 — 2026-12-12 独立验证20例60真实响应

EVAL-01.14完成。新增judge-bank-request共享构造，pilot复用；verify-judge-request-parity对10历史请求本地SDK回放逐字节相同，CP-037/request-parity.json（零新模型调用，不算真实请求）。新增judge-validation-run严格检查bank/方法签名hash、冻结代码、模型/Rubric/20ID、temperature0/repeats3/timeout120。逐次保存summary、原请求/成功原响应和调用ID/用量；不存header/凭据或任意错误正文，首错停，禁止重复已尝试案例。freeze工具新增验证开始后拒绝再冻结本bank。

执行前冻结最终代码method-freezes/run-wBuorY/method.json，SHA786584c571aceea2be8042cfd7e2ef4c1c9720e6a938290da87e304bb426eea5。policy/Rubric/验证ID与原DtdgT8完全相同，freeze-parity.log证明；早期UQ1ons在成功响应检查完善前生成，无验证调用。计划run-c5jcAU实际零请求。真实--run在run-W42TuO，session92710退出0；started03:52:07.671Z/finished04:12:19.719Z，约20分12秒。计划60/提交60/成功60、20/20案例三次齐，没有失败重试。本批observed totalTokens196633，金额未知。

新增audit-judge-validation只读原字节/hash、冻结方法/代码/输入、模型/实际backend、provider响应ID（不得复用校准ID）、量表/原用量与本地SDK请求回放；回放不计真实调用。中途28响应审计run-vXbF68通过，仅部分证据。最终validation-audits/run-GkbLBh issues=[]，20例60响应齐，20例范围均0且符合冻结容差1；分类各5例，观测分好4/失败1/边界2/交互2。没有人类标签、合议或准入率结论。CP-037/audit-final.log、real.log；最终源文件hash未变化，冻结与重复提交负测均实际拒绝且零新增调用。

合计校准10/30+独立验证20/60=30案例90成功响应，成功已观测Token285112；旧单次60秒超时费用/用量未知，不能称全部请求账单285112。没有正式策略/应用批准，形式校准父项仍blocked。typecheck（含auditor最终版）退出0，git diff --check通过；脚本/材料改动与实际回放/运行验证，不重复业务全仓测试，最新业务完整记录CP-034125测试702断言。当前无本轮活跃请求/自启监听；54705依赖留用。候选13发布/26定义，新增对账发布授权仍待答；120/真实退化/720未完成，Goal active。

## CP-038 — 2026-12-12 来源/分类一致性与全入口家族隔离

BENCH-01.11完成。新task-provenance.ts统一来源导入、通用导入和PUT任务新版本校验：coverage与本次来源登记家族/sourceId须一致，通用入口coverage引用须已登记；同时查询task_metadata与coverage_json的历史跨集合家族，并禁止同任务ID不同版本跨集合。来源ID/family输入trim。显式新版本家族修正同步该版本登记，允许有证据修正分类而不强迫改ID；旧版本不动。通用导入省略coverage仍继承已有来源登记，避免新版本失去家族信息。改动routes-benchmarks.ts/routes.ts、task-provenance.ts、API、ADR-028、tests/unit/task-provenance.test.ts。

先复现来源声明冲突被接受和通用导入跨集被接受（test-before.log）；第三初始测试误用了不存在POST versions入口404，不算该路径有效red。修正为实际PUT并将设计调整为显式分类同步而非禁止历史纠正后，4专项23断言通过：冲突不入库、未知来源拒绝、合法新家族同步且旧coverage保留、通用导入覆盖/省略两种绕过均拒绝、仅coverage无metadata家族也隔离、通用新版本登记保留。check-final退出0。首次全仓测试在Vite重建输出期间启动，128pass1fail（页面根返回API说明），未跳断言；等待构建结束后完整重跑bun-test-final.log，129pass0fail725断言32文件。git diff --check通过。全部证据CP-038。

仅临时测试DB，无候选发布操作或新模型调用；候选13发布/26定义。结构一致性不证明语义家族独立/许可，正式Judge仍缺真实标签合议/签审；120/真实退化/720仍未完成，Goal active。

## CP-039 — 2026-12-12 库存补货业务题与客观验收

BENCH-01.12完成。INSIGHT-STOCK-001@1独立库存业务家族，内部6SKU合成输入inventory-replenishment-v1.json；新增inventory-replenishment-check@1.0.0、protocol注册/export/registry、手算fixtures、unit测试和inventory-replenishment-smoke。公开固定UTC闭区间leadDays到货窗口（不延至safetyDays）、预留扣除、无缺口不触发最低起订、max(缺口,minOrder)整包取整和整数分成本。手算3SKU/28件/3996分。非法源、重复SKU/到货ID、日期、预留/包装和安全整数溢出保持skipped，严格逐SKU/类型/顺序/汇总拒绝错输出。

4专项25断言通过；15受控样例实际评价匹配，包括能自洽的错误窗口/起订算法、同汇总但字段错、漏零需求SKU、错序、字符串金额、非法JSON和缺输出。证据CP-039/objective/run-L3MDY2含输入/样例/定义hash、实际评价器版本、原样例字节。PROVENANCE明确project-authored-synthetic/draft，覆盖字段完整。benchmarks:audit实际关联15评价，并修复其表格未显示已核对客观样例的问题（仅报告展示），BENCHMARK_AUDIT显示完整声明2/27，其他25缺失不推断。

初次check有两处测试/脚本类型推断错误（results空数组与expected宽string），显式类型修复后check-final退出0。新构建完成后bun test133pass0fail751断言33文件，27定义validate errors=[]、audit/typecheck-audit/diff通过。日志CP-039。没有新增真实Agent/Judge调用，业务审核与候选审核包未做；只读候选DB确认13已发布/14任务ID，stock未入库，candidate-readonly.json。本题不计发布数，不代替外部75题或最终120，Goal active。

## CP-040 — 2026-12-12 库存任务真实可信失败

INT-01.4实测完成（结果失败，非业务通过）。real-invoice-smoke增加限定task-id选择两内部数据题，默认发票路径行为保留；库存独立data/stock-acceptance与cp-040/run-*执行根，原配置不改，模块Insight。typecheck通过；服务health200后实际单次库存run-6cMMWO完成，1提交1尝试、done/config ok，huoshan/volcengine/deepseek-v4.1-flash原生回读。trial400bbe12-45f2-4c8a-a26f-661879509166，evald41cfa80-afb2-4aad-be1d-da68c729fb14，formal=true/failed/0分/coverage1，42359实际Tokens/54860ms、金额未知，脚本退出1符合真实失败。

已读取回收JSON：SKU-A漏算2027-03-01到货4，输出incoming0/shortage15/order18/cost3582；固定UTC2027-02-26加3天就是3月1且闭区间包含，应为4/11/12/2388。其他五行匹配手算；实际汇总34件5190分，应28件3996分。原产物hash60c2c9cb14f2bf0386731c57949e7a9c38a0ccd364feeb6025957c6d3259357d不改，CP-040/defect-review.json具名AI核对为真实输出缺陷，非放宽评分；问题STOCK-UTC-WINDOW-001。目前尚无同实验真实通过基线，不把单个失败当已确认退化。继续REL-01.13新任务下有限A/B以验证可重复差异。无候选发布。

## CP-041 — 2026-12-12 首个真实有效数据任务模型配对

REL-01.13有限试点完成，未复现退化。原单次CP-040失败不能跨实验搬到配对；保留同实验/版本/repeat/策略门禁，未放宽。real-regression-smoke扩展限定stock任务/显式baseline-model/provider：MiniMax参考，DeepSeek候选，Insight模块，同冻结STOCK@1、600秒/无Token上限、外置cp-041。启动前实际模型目录再次确认，typecheck通过。默认UI版本3/300秒不变，原用户配置不改。

真实run-v3EG3I/session79864退出0，状态no-regression-observed。trial5d4e0262-51c6-428c-9e87-309a9cfabaee MiniMax done/configok、formal passed100，57369Tokens/51509ms，eval68073495-98dc-4f45-82d8-6b6abc993053；trial2eca1a73-81ef-43dd-b720-3d4a223466b3 DeepSeek同样formal passed100，33213Tokens/29765ms，eval3dff9afd-02a6-441a-ad55-39d71f10b018。原生回读均匹配。计划2/提交2/尝试2/评价2/正式2/有效配对1/delta0，无退化记录或关联复验，不反复运行来寻找失败。旧单次同配置错误保留为未复现缺陷，不推断普遍模型优劣或随机性根因。

两回收JSON逐SKU与独立手算匹配、归档hash核验、realpath确在仓库外；CP-041/ai-business-review.json记录真实AI身份，非人工/发布。汇总28件3996分，SKU-A窗口到货4正确。两个远端目录实际session/status空列表，remote-state.json；脚本自启监听已关闭，54705依赖留用。源数据库新冻结基线/评价内容不变，HTML/JSON报告和comparison可查。CP-041/counts.json：本A/B90582实际Tokens，加CP-040先前可信失败合计132941已观测Tokens，费用未知；原失败产物hash复核未改。

只改验收脚本/文档与隔离实验数据，无业务评分变更，不重复CP-039全仓133测试751断言；typecheck/diff通过。原退化闭环父项仍未完成，PLAN不勾选；候选13发布/27定义，对账发布授权待答，真实Judge还缺标签/合议/签审，120/720未完成，Goal active。

## CP-042 — 2026-12-12 可追溯报告明确计划与实际分母

REL-01.14完成。新增report-summary.ts与insights导出集成：冻结任务×重复×变体的计划、未创建、执行完成/失败/中止/超额/终态、执行尝试/已归档/活跃、评价/待评价、可信判定/正式数值/覆盖分别列出。pairs按计划槽保留缺试次/评价/冻结版本/策略、未核实或策略不同的原因；可信执行失败可作判定配对但不能作数值配对。trial的evaluationRunId/report同一行读取，精简attempts只含状态/usage。已知部分用量与总量区分，旧未完成零占位未知，实际费用null，配置单价仅可生成estimate。HTML非正式分标“参考”，计划/有效配对/无效原因可见。

legacy-gap.json从CP-041原JSON导出证明原无summary，旧文件保留。初始新路由测试未指定ab类型、请求失败，不算有效red；修正测试输入后5专项通过，包含未启动计划槽、可信失败无分数、未核实/策略缺失或不同/缺评价、部分量及活跃尝试。测试Experiment最小对象类型断言初次不成立，补全真实协议字段后check通过，没有忽略类型。最终check-delivery退出0，新构建后bun-test-delivery138pass0fail779断言34文件，diff通过。

实际零模型调用重新导出两已结束隔离库：CP-042/reports/run-gayXno对应库存成功A/B，计划2/完成2/判定2/正式数值2/有效与数值配对各1，Tokens90582、费用未知；run-gJ5bwa对应CP-033超时，计划2/完成0/中止2/判定0/配对0，unverified-verdict原因1，Token/费用null。真实JSON/HTML及verification.json，日志real-export-delivery。重新导出前后evaluation_runs/trial_attempts/baselines指纹相同，没有覆写旧报告。自启监听已关闭，零新Agent/Judge调用。

API/ADR-030/GOAL接续位置同步；PLAN报告分母一项勾选，此项不替代全量实验/真实退化/120/正式Judge准入。候选13发布/27定义，新增任务发布授权未扩展，Goal active。

## CP-043 — 2026-12-12 库存候选不可变审核包

BENCH-01.13完成。prepare-stock-candidate.ts绑定CP-03915受控评价、CP-041两真实通过/AI逐SKU复核、CP-040原真实失败及其hash，独立候选库导入库存草稿与附件。API实际生成16条评价：一个真实成功good、缺失bad、13语义/JSON反例、一个真实原失败bad，全部符合预期；另一个真实成功保留原文件/哈希和复核链接。原始失败未被成功覆盖。packet/current核验通过，data/goal-acceptance/CP-043/run-ETWL95，fixtureRef8c60d41ddf2eab2c5597f64d9c0fd5ab7fdc30d0d8fcb6884cdd36792d0dba54，定义a89a3948...。

publish-stock-candidate.ts默认只读，实际核验全部三个真实文件、客观15样例字节hash、原定义/packet/评价器current，readonly-check通过；--publish未运行，明确需新增该题授权。候选发布前后均13，新题draft，候选任务ID15（13发布+发票/库存两草稿），默认库未改、零模型调用。脚本typecheck-final退出0，PROVENANCE同步AI复核/候选包但publicationStatus=draft，27定义validate errors=[]，diff通过。业务代码未变，不重复CP-042138测试779断言。

AGENTS第10行明确不授权发布，之前用户授权为原13具体题。库存该题发布问题已发，尚未收到答复；不能将时间或Goal自动继续当授权。对账旧问题也仍待答。可继续独立任务，Goal active；真实Judge正式标签/合议/签审、来源权利/120/真实退化/720均未完成。

## CP-044 — 2026-12-12 重叠工时与休息并集任务

BENCH-01.14完成。新增INSIGHT-TIME-UNION-001@1/L3及内部四员工合成输入timesheet-union-v1.json，独立temporal-aggregation业务家族；timesheet-union-check@1.0.0从冻结hash输入推导裁剪后的班次并集、休息并集与工作交集，按个人窗口额度计算加班和公开整数分公式。公开UTC半开窗口、零工时保留/排序/精确结构。未知/重复身份、非法日期或区间、算术溢出为缺证据，不判Agent失败。protocol/registry/export、API、ADR-031同步。

独立手算：A720/150/570/90/1980，B120/30/90/0/360，C全0，D120/15/105/5/220（worked/unpaid/paid/overtime/pay）；汇总960/195/765/95/2560。timesheet-union-fixtures不调用推导器生成期望。5专项28断言通过，含输入乱序不变、半开边界、重复/重叠休息、未知输入和不安全金额。实际16受控评价均匹配，包括自洽错误工时/扣休息/额度/计价、漏零员工/虚构员工、类型/JSON错误和缺输出；证据CP-044/objective/run-4wz5jr含原样例/输入/定义hash与评价版本。

bun run check退出0，新构建后bun test143pass0fail808断言35文件；28定义validate errors=[]、benchmark:audit关联16评价、git diff --check通过。PROVENANCE仍draft，业务审核/真实Agent/候选入库和发布均未运行。本轮零模型调用/监听，候选仍13发布（未修改），新题不计发布。源权利/120/真实退化/正式Judge/720仍未完成，Goal active。

## CP-045 — 2026-12-12 工时题真实单次通过

INT-01.5完成。real-invoice-smoke使用明确场景映射支持第三内部工时题，保留旧发票默认/库存目录，摘要新增实际工作区根与预算。typecheck退出0，health200后执行 --task-id INSIGHT-TIME-UNION-001 --unlimited-tokens。run-kYEzkf一次提交/一次尝试，trial544aeb03-0154-4927-8d05-ed02679d32c5 done/configok，huoshan/volcengine/deepseek-v4.1-flash原生回读；evalee3702d6-3b5e-4daa-af07-d3c09e7d9130，formal passed100/coverage1，45215实际Tokens/40309ms，金额未知。session43419退出0。

已实际读取回收JSON四行，逐项手算匹配：A720/150/570/90/1980、B120/30/90/0/360、C零保留、D120/15/105/5/220，汇总960/195/765/95/2560。归档956B SHAf9570eff0dbdda87fe60ca33390133fec471a7450879c76a2bebba8c439c627f核对，realpath在仓库外cp-045/run-kYEzkf；CP-045/ai-business-review.json具名AI复核，不是人工标签或发布。实际远端status空列表，remote-state.json；本轮监听已关闭，依赖54705留用。没有业务评分改动，未重复CP-044143测试808断言；diff通过。

新题尚未入候选或发布，候选13发布不变，28定义；库存/发票发布问题仍未答，Goal active。下一可整理不发布的不可变候选审核包，或其他独立任务。

## CP-046 — 2026-12-12 工时候选不可变材料与既有流程核验

BENCH-01.15完成。prepare-invoice-candidate改为限定发票/工时映射，保留发票默认旧路径（未重跑旧验证），工时明确参数才导入草稿；所有带hash原客观样例均重新核验，不只反例。实际工时candidate packet16条评价符合预期，good为CP-045原始真实成功，14语义/JSON反例及缺失样例保留；CP-046/run-1KeXaB，fixtureRef714c50e75614b2352b902b5ac6530f309828c0f5bfd65049d2ac19690880e0e0，定义dfbd29d7...。真实原文件/hash、16客观、AI复核、输入及定义/评价器版本绑定，current检查通过。

publish-stock-candidate在显式readiness下支持库存或工时两确定任务，保留库存2正1负要求，工时1正0负，不混淆原始失败材料；默认只读，未运行--publish。实际工时只读就绪、库存旧ready兼容、发票旧publisher只读均通过，日志CP-046/readonly-check.log、stock-compatibility.log、invoice-compatibility.log，三个状态都draft。来源PROVENANCE更新AI复核和候选ref仍draft，28定义validate errors=[]，typecheck退出0、diff通过。未改业务代码，不重复CP-044143测试808断言。

候选16任务ID：13已发布+发票/库存/工时三草稿，发布数量未增，默认库和原13题未改，无新模型调用。工时未获发布授权，尚未另外发送新发布问题；库存/发票之前问题仍待答，不重复询问或推定。Goal active，正式Judge标签/合议/签审、来源权利/120/真实退化/720均未完成。

## CP-047 — 2026-12-12 Judge签审材料汇总包

EVAL-01.15完成材料准备，正式校准仍未完成。package-judge-signoff从既有数据生成signoff-packages/run-D0N5Nl，246个内容寻址去重文件：原bank/图像/HTML/任务/截图上下文、30案例90成功原响应与请求、冻结方法/源码快照、原审计和验证summary、旧超时摘要/请求，以及未改的盲评页和两份空表。不同provider响应ID90个，不用去重文件数代替调用数。成功观测285112Tokens，客户端POST尝试91含旧超时，不表示91次提供方确认/计费，总量和费用null。无新模型调用或实际标注。

新增signoff-inventory.ts校验清单自身SHA、逐文件hash/大小、必要文件、重复、路径/符号链接越界，明确只核验完整性。3专项11断言通过，TESTONLY临时素材不冒充真实调用。verify-judge-signoff实际核验246文件及90响应/原量表/usage、任务/Rubric/图像/上下文、三重复同请求、原bank与方法/审计引用、模型/backend一致、源码快照、冻结先于验证、两空表身份/分数仍null，以及旧超时同bank/同case/同请求体。calibrationSchema仍拒绝此待签审结构，annotations0/approvalCreatedfalse，不生成正式manifest或准入。inventory SHA6ae29cf1448eaeac6a9affd48d098bbd62a54eec497ec36d4a0c8f68f8e85656，CP-047/verification-final.json和verify-final.log。

评审只接收reviewer-materials目录，避免看到含模型评分的evidence.json；身份仍由本人声明，工具不认证人类或账单。源码快照不是完整依赖/远端Harness封装。JUDGE_CALIBRATION.md补命令与限制。bun run check退出0，新构建后bun test146pass0fail819断言36文件，后补完整验证脚本typecheck与实际verify再次通过，diff通过。候选13发布/28定义不变，旧两发布问题未答。Judge真实双人标注/合议/正式签审、来源权利/120/真实退化/720仍未完成，Goal active。

## CP-048 / BENCH-01.16 / 2026-12-12：Make依赖规划客观题

- 改动：benchmarks/dev/make-dependency-schedule.yaml及assets/dependency-schedule-v1.json新增MAKE-DEPENDENCY-001@1内部合成草稿；版本化coverage为dependency-planning/none/json/internal-dependency-schedule-v1/internal-synthetic-dependency-v1。PROVENANCE登记草稿，未导入候选或审核发布。
- packages/evaluator/src/evaluators/dependency-schedule.ts及registry/index、protocol/constants登记dependency-schedule-check1.0.0；hash匹配冻结输入后以拓扑前向/逆向计算无限资源CPM，所有末端统一截止、孤立和零时长保留。循环/未知或重复依赖/重复身份/负数及溢出参考拒绝。缺参考或不可读输出skipped，错误/缺产物failed，严格结构/顺序/类型比较。docs/API及DECISIONS ADR-042同步。
- 独立手算：项目8分钟，关键A/B/C/D/E/F/G；H总松弛4、I松弛8。最初手算误将A松弛写1，核对A-C-F同为8后纠正；另一个独立三节点图手算a松弛3、b/c关键，避免只镜像实现。scripts/dependency-schedule-fixtures.ts保留评价侧手算和12语义/结构缺陷、无效JSON；不附加到Agent输入。
- 命令实际结果：bun test tests/unit/dependency-schedule.test.ts为5pass/30断言；bun scripts/dependency-schedule-smoke.ts最终15评价匹配，CP-048/objective/run-0lp4d6。首次smoke因漏公共协议enum而拒绝加载，补constants后通过，保留objective.log及objective-final.log。bun run check最终exit0；新构建后bun test为151pass/0fail/850断言/37文件。benchmarks:validate为29定义errors[]；benchmarks:audit带本题客观证据通过；git diff --check通过。日志CP-048。
- 限制：仅受控客观验证，没有真实Agent调用、业务AI复核、候选入库或发布。仓库29定义/4完整coverage声明；候选仍16ID/13发布。下一可扩展有限真实验收task-id到本题，再单次真实调用与独立逐行核对；勿把本题当外部题源或长程执行证据。Judge真实标签/合议/批准、外部权利、120发布、真实退化和720仍缺，Goal active。无新增监听、提交、推送、默认库修改。

## CP-049 / INT-01.6 / 2026-12-12：Make依赖规划真实验收

- scripts/real-invoice-smoke.ts有限映射增加MAKE-DEPENDENCY-001，明确Make能力与独立schedule-acceptance/外置cp-049目录；三个Insight映射及默认对账保留。根typecheck通过，未改运行时业务代码；最新全仓仍CP-048151pass/850断言，不重复声称新全测。
- 健康端点实际healthy；执行bun scripts/real-invoice-smoke.ts --task-id MAKE-DEPENDENCY-001 --base-url http://127.0.0.1:54705 --unlimited-tokens，session47490最终exit0。证据data/schedule-acceptance/run-FIUCPD/summary.json，实验74292093-e57f-46e1-a526-d5687b219c8d、试次b4410e22-009a-47a1-b1ab-2449b0cbe3a8、评价94e20065-e6d6-4dcc-8f7d-b06747f01bc8。提交1/尝试1/done，native-assistant-metadata回读huoshan/volcengine/deepseek-v4.1-flash/octo_ai，configok，正式passed100/coverage1。42210Tokens/37874ms，金额未知，单次无Token上限/600秒时限。
- 已实际读取989B归档JSON，SHA9ec8f81e75fcf4012d2747a92b58115b2203580bddd8252f0d1b6fbeacfd92ee，与外置工作区实文件字节相同；realpath在仓库外。Codex AI具名复核九任务全部ES/EF/LS/LF/float及关键集合，项目8，A-C-F与B-D-E-F同为8，G零时长关键，H松弛4/I松弛8。CP-049/ai-business-review.json明确AI身份与限制。结束后/session/status实际{}，无活跃远端状态；自启本地API已关闭。diff检查通过。
- 未将该题入候选或发布，候选仍16ID/13published，仓库29定义。下一可准备15客观+1真实成功+AI复核的不可变候选包并只读核验；发布需具体授权，不套用五MiniWoB旧授权。正式Judge人工标签/合议/批准、来源权利、120、真实退化、720仍未达，Goal active。无提交推送或默认库修改。

## CP-050 / BENCH-01.17 / 2026-12-12：Make候选审核包

scripts/prepare-invoice-candidate.ts增加显式MAKE-DEPENDENCY-001场景，绑定CP-048/objective/run-0lp4d6、CP-049具名AI复核和run-FIUCPD真实产物；除records外核对projectDurationMinutes/criticalTaskIds。旧发票/工时场景保留。publish-stock-candidate.ts仅扩展该具体ID/定义和15条样例计数，库存两正一负/工时一正零负原约束保留。

实际bun scripts/prepare-invoice-candidate.ts --task-id MAKE-DEPENDENCY-001经环境审核允许本地API，exit0；CP-050/run-8yAKCi含verification-packet/publication-readiness。15条评价均符合预期，当前fixture f86081ca958b1982e57c7b3fbe1a59731a674a60e7e8f2e02fbfd82f37cbb90f，任务定义292a895d5ddfee7cf4dd19bea438602c276a7d8e0bd3d5610a75b058eea0537f。真实成功原字节与AI复核hash、客观反例hash均绑定。默认只读publisher通过，candidateStatus draft、publishedBefore/After均13，modelCalls0。候选17ID/13published，仓库29定义。

根typecheck、29定义validate、diff检查通过，脚本映射改动无新的运行时变更，全仓最新仍CP-048151pass/850断言。未重复真实模型请求，未发布或改默认库，自启API已关闭。已把四个就绪草稿（发票/库存/工时/Make）合并成具体发布授权问题；未收到答复前保留草稿，不从Goal继续推定允许。正式Judge/外部来源/120/真实退化/720仍未完，下一继续不依赖发布授权的实质能力建设。

## CP-051 / BENCH-02.3 / 2026-12-12：附件内容跨集合隔离

- 已复现真实逻辑缺口：不同ID/家族/路径但同字节的附件从dev导入hidden返回201（red.log 4pass1fail）。apps/server/src/task-provenance.ts新增task_assets+task_versions全部历史SHA隔离；routes-benchmarks先绑定实际上传附件再检查，防止空解析附件绕过。通用导入和PUT共用门禁。无DB迁移/历史回写；公共相同附件也保守拒绝跨集合。API/ADR-043同步。
- 专项实际5pass35断言，覆盖来源导入/通用导入/PUT拒绝、版本不写入、同集合共享允许、不同字节允许、旧版本输入不因新版更换而消失。check通过，新构建后全仓152pass0fail862断言37文件；后补audit脚本根typecheck通过，diff检查通过。日志CP-051。
- scripts/audit-task-input-splits.ts只读YAML或指定SQLite，报告SHA/路径/ID/集合但不泄漏正文，碰撞exit1。当前仓库10附件引用/8唯一hash，发现REG-DESIGN-001@1与dev DESIGN-L3-001@1、INSIGHT-L3-001@1共用token-data.json（SHA43f4f388...），repository-audit.json保留；该发现不是本次回归或已修复声明。候选库4附件/4hash无碰撞，candidate-audit.json。只能证明字节隔离，不能证明改写/语义/图像近似隔离。
- 后续BENCH-02.4以新版本独立输入修回归题，旧数据库历史不删。候选四题发布授权仍待答，17ID/13发布不变，模型调用0/本轮无监听。Judge标签/外部权利/120/真实退化/720仍未完，Goal active，无提交推送/默认库修改。

## CP-052 / BENCH-02.4 / 2026-12-12：回归看板独立输入v2

- benchmarks/regression/design-REG-DESIGN-001.yaml新版本2使用assets/regression-token-data-v2.json，scripts/generate-regression-data.ts可重现36条独立合成记录，ID R7001..R7036/2027-01；无真实员工材料。公开要求保留全部记录和五字段，不遗漏、重复或补造，顺序不限。新增必需source_records_match1.0.0，旧数量及file/manifest规则保留，duration仍非本次受控验证。PROVENANCE登记新版本/定义和附件hash/草稿/限制；不覆盖数据库v1历史。
- scripts/regression-data-fixture-smoke.ts实际9组36条客观评价全部匹配，uncoveredRules[]，CP-052/objective。错误值同数量、重复、补造、29条、35条仍超30、缺页/缺数据均按规则拒绝，逆序允许；不运行Judge/trace，不声称页面渲染已通过。unit/regression-input-isolation测试独立36IDs/记录与dev、hidden不交叉，附件hash绑定和必需规则。
- 实际bun run check exit0，新构建bun test为153pass0fail870断言38文件；benchmarks:validate29定义errors[]；benchmarks:audit带本题客观证据通过；audit-task-input-splits当前仓库10附件/9hash无跨集合碰撞，repository-audit.json。旧CP-051失败审计保留，不删证据。git diff --check通过。
- 未真实调用Agent/Chrome/模型、未导入候选或审核发布，候选17ID/13发布不变。v1数据库历史仍有输入复用，不能宣称整体历史已隔离；v2仍需真实浏览器/Agent和业务审核。四题发布问题仍待答，Judge标签/外部权利/120/真实退化/720仍未完，Goal active。无新监听/提交/推送/默认库变更。

## CP-053 / RUN-02.4 / 2026-12-12：回归看板v3真实浏览器正反例

- REG-DESIGN-001升级v3：render-check不再只看文件存在，验证可见“合成回归数据”标题；新增visible_source_table，1440/390双视口唯一可见table/36行及每行五个公开原始字段精确文本，顺序不限。保留36条独立附件和JSON逐记录规则。PROVENANCE新版本hash登记，旧v2条目不删；ADR-045同步。没有DB导入/旧版本替换。
- scripts/regression-table-browser-smoke.ts实际Chrome12组60条评价全部匹配，CP-053/browser-final/summary.json、46张截图。覆盖原9客观组和blank-page/wrong-table-value/hidden-table；必需规则均有拒绝样例。首次browser因标题:text-is未加内部字符串引号导致正确页拒绝（不是业务缺陷），保留browser/summary及截图，修语法后重跑原断言，session93359退出0，不跳检查。
- 实际查看1440/390正确样例实图，标题/36行五字段可读；visual-review.json记录AI身份和截图hash，已核对查看的首次截图与最终同名截图字节相同。只是受控样例视觉核对，不是业务审核或真实Agent成功。
- regression-data-fixture-smoke更新当前v3并显式排除两浏览器规则供离线子集，完整Chrome由新脚本承担；regression-input-isolation单测改当前版本3。根typecheck/check通过，新构建全仓153pass0fail870断言38文件；29定义validate/输入跨集合审计无碰撞/diff通过。未调用模型/Judge，不发布候选，候选17ID/13发布不变。
- 下一可扩展有限真实验收到此回归题并做一次Agent交付，保留既有成功题不重跑；四题候选发布授权仍待答。正式Judge标签/合议/批准、外部来源/120/真实退化/720仍未完，Goal active。无活跃脚本/监听、提交推送或默认库变更，54705留用。

## CP-054 / INT-01.7 / 2026-12-13续核：回归看板v3真实交付

- scripts/real-invoice-smoke.ts增加具体REG-DESIGN-001映射（design能力，regression-dashboard-acceptance独立DB及外置cp-054目录），保留四旧映射及发票默认。执行前typecheck通过/健康端点healthy。实际调用开始2026-12-12T06:04:52Z，结束06:05:58Z，原session24716已退出0，日志CP-054/real.log；续核未重新运行。
- 证据data/regression-dashboard-acceptance/run-SMQtvN/summary.json，实验653758f8-bc57-4b91-9a41-267e484f29ef，试次d2a8742d-d5b1-43a7-926e-2b487536397d，评价be5b6c4b-55e6-4d1e-9954-9cf60c1b5e80。提交1/尝试1/done，native回读huoshan/volcengine/deepseek-v4.1-flash/octo_ai，configok，正式passed97.90563333333334，六规则全passed，coverage1，72321Tokens/62842ms，单次无Token上限/900秒，费用未知。
- 已实际查看真实产物1440/390截图（evidence/试次/34cae6d3...及a769f02b...），36行五列完整；390名称和团队频繁换行，记录可读性限制，不填美观/Judge分。归档HTML41a57a93.../7478B，data2479a22f.../5055B与冻结附件字节一致/36记录；三文件归档hash、外置realpath及当前工作区字节均核对。CP-054/ai-business-review.json具名Codex AI，不声称人工独立评审或发布授权。
- 初次续核误以report_json含内联evidence读取失败，无数据改动；改查evidence表取得实际截图引用，未重评或新增调用。2026-12-13只读/session/status现curl7端点不可连，不能声明当前remote{}或服务仍监听；已完成作业不因依赖离线重跑。下次需真实调用再核对/恢复依赖，勿用旧PID。
- diff检查通过。本轮仅脚本映射+证据记录，最新完整check/全测仍CP-053153pass870断言，未另跑全测。候选17ID/13发布不变，v3未入候选，四题发布授权未答。下一可准备回归v3候选不可变包（需支持regression集合及多产物/浏览器材料，不硬套Insight单JSON）或其他能力工作；正式Judge/外部权利/120/真实退化/720仍未完，Goal active，无提交推送/默认库修改。

## CP-055 / BENCH-02.5 / 2026-12-13：回归看板多产物候选包

- 新scripts/prepare-regression-dashboard-candidate.ts明确仅REG-DESIGN-001@3/regression集合，绑定CP-054真实HTML+JSON/AI复核/双视口原截图及CP-053/browser-final缺陷文件manifest和截图；80引用SHA复核。候选新来源internal-synthetic-regression-token-v2，家族internal-regression-token-dashboard-v2，实际附件字节冻结，不依赖coverage缺省推断。保留旧四内部单JSON准备器行为。
- 实际候选本地API+Chrome验证：real positive作为good，空产物及10原始缺陷，12组60条评价逐项对照原预期，不只检查“有一个失败”。packet.current/verified/uncoveredRules[]通过；data/goal-acceptance/CP-055/run-5573XB含verification-packet/readiness/readonly-check，fixture f7c5f4eabc495ea915c51540ce799e3b24d050d9792a38ff1876bff1ab8f3a83。session74518退出0，自启API关闭，modelCalls0。
- 新verify-regression-dashboard-candidate.ts只读入口无publish能力，实际对上述readiness复核80引用/当前定义和regression集合/60评价及全部fixture证据，status evidence-and-current-fixture-verified/candidate draft/published13，readonly.log。候选18ID/13发布，五草稿；未发布本题，不套用旧五MiniWoB或四题待答授权。
- 初次typecheck闭包addr收窄失败及prepare把普通file ref误当截图路径导致ENOENT，在写库前失败；已修base常量及仅PNG截图筛选，原typecheck.log/prepare.log和空run-WL0AAQ保留，不当验收成功。最终typecheck通过；追加verifier后首次typecheck因fixture.results可选性失败，补显式存在断言后重跑通过（typecheck-verify-final.log）；29定义validate、候选附件跨集合审计无碰撞、diff通过。业务运行时无改动，最新全仓仍CP-053153测试870断言，本轮未另跑全测。
- 下一推进其他实质能力覆盖/来源与审核材料；四题发布授权仍待答，新回归题尚未请求具体发布授权。Agent54705离线不妨碍本轮候选准备，无新Agent/Judge调用。正式Judge人类标注/合议/批准、外部权利、120审核发布、真实退化与720仍未达，Goal active，无提交推送/默认库修改。

## CP-056 / EVAL-01.16 / 2026-12-13：Harness运行时生效证据

- 发现HARNESS-L2-001@1必需规则仅检查Agent自述config.applied=true，不能证明配置生效。新版本2公开要求非空Harness/Skill冻结与平台回读；替换为必需runtime_config_verified，旧实验版本不回写。PROVENANCE登记内部协议草稿，无候选导入/发布。
- 新packages/evaluator/src/evaluators/runtime-config.ts、registry/index及protocol/constants登记runtime-config-check1.0.0；字段白名单harness/skill/variables非空不重复，冻结期望/实际回读均须非空对象。实际深比较不一致failed；缺字段或一致但平台未确认skipped；一致且configCheckok才passed。只使用Worker传入trial，不读Agent产物或Trace自述。证据仅字段名/不一致字段/确认状态，不泄露配置值；未把native模型回读当Harness/Skill回读。API/ADR-046同步。
- 实际专项7pass25断言，测试仅TEST配置：深层匹配/未确认、空或无回读/仅产物true、嵌套值与Skill不符、敏感值哨兵不进证据、空/重复/任意字段、任务v2必需规则及真实进程内fixture接口verifiedfalse/runtime skipped。不是OctoAgent真实Harness/Skill调用。
- bun run check退出0，新构建bun test为160pass0fail895断言39文件（86.54秒）；后补typecheck、29定义validate、benchmarks:audit及diff通过，日志CP-056。模型请求0，不依赖离线54705，默认库未改。
- 限制：纯产物fixture接口没有可信trial，故Harnessv2不能在该接口取得完整verified；保留缺证据而不豁免必需规则，后续需真实非空Harness/Skill回读与运行时审核材料协议。候选仍18ID/13发布，五ready草稿，不套用尚未答的四题授权。Studio原题仍有待完善的公开设计契约/浏览器规则。正式Judge/外部权利/120/真实退化/720仍未完，Goal active，无提交推送/新监听或活跃命令。

## CP-057 / RUN-02.5 / 2026-12-13：Studio公开契约及CSS变量实际响应

- STUDIO-L3-001升级v2，附件studio-table-starter-v2.html提供非合规起始样式与3条合成数据。公开颜色--bg/#f1f5f9、--panel/#fff、--accent/#0f766e、全四边间距/上边框/表头与三列原文/双视口无溢出；改single-turn（旧scripted未提供脚本），Judge视觉质量和耗时独立保留，覆盖要求true。PROVENANCE新版本草稿，不改旧DB历史。
- packages/evaluator/src/browser.ts扩展variableProbes，仅新css-variable-check1.0.0使用；每视口临时覆写根变量，以getComputedStyle检查唯一样式对象，finally恢复原值/priority，无原值则移除。基础色/所有单元格四边padding/表头/语义和溢出另规则验证。registry/protocol登记新ID，旧浏览器模式/版本不变；API/ADR-047同步。
- scripts/studio-table-fixtures.ts、studio-table-browser-smoke.ts真实Chrome：首轮7组42评价通过后补强全单元格/表头及last-cell-padding/wrong-header反例；最终9组54评价均匹配、uncoveredRules[]，CP-057/browser-final/summary.json、80截图。拒绝注释含var但实际固定颜色、错主题/间距/数据/单一末单元格/表头、水平溢出、缺产物。旧browser目录42评价证据保留，不当最终版本证据。
- 实际查看390/1440正确截图，3行与配色/边框/间距可读无截断。visual-review.json记录AI身份及hash：已查看首轮正确截图与最终同名图字节一致，且最终变量探针后截图与未覆写responsive截图字节一致，支持恢复。非美观/Judge评级、非真实Agent或业务审核。
- css-variable-probes单测2pass8断言，非法变量名/空探针/空断言拒绝，旧参数默认兼容。bun run check退出0，新构建bun test162pass0fail903断言40文件；后补typecheck、29定义validate、输入跨集合audit无碰撞、benchmarks:audit、diff通过。日志CP-057。
- 无Agent/Judge调用、候选导入或发布，候选18ID/13发布/五ready草稿不变。下一可做真实Studio交付（端点需先恢复；Judge未批准时保留参考/缺证据）或Harness运行时材料协议。ISSUE-025真实非空回读仍缺，Judge人类标签/合议/批准、外部权利/120/真实退化/720仍未完，Goal active；无本轮活跃作业/监听/提交推送或默认库修改。

## CP-058 / INT-01.8 + BENCH-02.6 / 2026-12-13：预检依赖补齐及历史来源纠错

- preflight.ts复用runtimeConfigParamsSchema/missingRuntimeConfigFields及执行同一buildExpectedConfig。冻结Agent快照+同一variant.variables产生期望，参数不符/非空期望缺失为debug warning/formal failed；齐全仅passed本地准备条件，明确仍需实际回读。taskNeedsBrowser将css-variable-check纳入，避免仅该评价器任务跳过Chrome探测。旧debug诊断策略不改变；不读取或记录配置值。API/ADR-048同步。
- runtime-preflight单元4pass17断言：空期望两模式、variables不泄值、快照优先当前Agent、浏览器依赖分类。runtime-config helper复用初次TS收窄报错已加显式expected存在判断；check/typecheck最终通过。先166全仓通过，新增历史校验后最终167pass0fail924断言41文件/8.58秒，bun-test-final.log。
- **更正历史验证声明**：本轮validate.log实际失败，调查CP-053/055/056/057各validate.log均因REG-DESIGN-001@2来源仍指向v3文件而失败；这些checkpoint的“定义validate通过”不成立。原日志保留，其check/test/Chrome独立结果不因此改变。原因是多命令只观察末尾exit0，已在TESTING补逐命令核对要求。本轮不把过去失败改写成通过。
- 原v2定义精确恢复，SHAad159a88b7481e4a2e1b12e2347d3f0c25205a1e5ab182821b15fd6d8b190b71与冻结原记录一致，benchmarks/sources/history/REG-DESIGN-001-v2.yaml.txt及v2.json保留；PROVENANCE移至historicalArchives带hash，当前entries保持v3。不是删除历史或只改hash。validate-benchmarks.ts新增严格历史文件/定义/身份/附件校验及当前重复拒绝，归档不计当前任务量；provenance-cli2pass10断言含历史定义/外层hash/身份篡改拒绝。
- validate-history-final.log实际exit0，29当前定义errors[]且历史归档检查通过；typecheck-history及diff通过。预检/check/最终全测见CP-058。无模型调用/候选修改，仍18ID/13发布/五ready草稿；四题发布授权未答。无新监听/活跃命令/提交推送/默认库修改。
- 总目标仍未达：Judge真实人类标签/合议/批准、Harness真实非空回读、外部素材权利与120发布、真实退化修复复验和720均保留未完成。下一可恢复服务推进Studio真实调用或继续运行时审核材料协议，不能伪造缺失的外部材料。Goal active。

## CP-059 / INT-01.9 / 2026-12-13：Studio真实交付，正式门禁保留

- 先实际curl7/lsof无监听，再恢复原UXAI/packages/opencode本机源服务（无源码/配置编辑、无数据重置），command session54034，本轮实际lsof PID59776，health healthy。该程序自身启动行为不等于本项目修改；后续须重新核对进程，不能沿用PID。服务留供接续真实验证。
- real-invoice-smoke有限映射新增STUDIO-L3-001/studio能力/独立studio-acceptance和外置cp-059；旧五映射及默认对账保留。根typecheck实际exit0，无运行时业务变更，不另跑全测（最新CP-058167测试924断言）。
- 实际bun scripts/real-invoice-smoke.ts --task-id STUDIO-L3-001 --base-url http://127.0.0.1:54705 --unlimited-tokens，一提交/一尝试，session37719最终exit1，按正式passed条件判脚本failed；不是执行故障，不为通过重跑或改判。run-p5DzNO/summary.json：实验db887d58-5098-457e-83f1-56514a39bda0、试次7e604bc9-d777-485e-a44c-3c4a25e1b208、评价9256e735-43c2-43ab-826c-a8913ec849e2，done/configok，native huoshan/volcengine/deepseek-v4.1-flash/octo_ai，Agent38919Tokens/36337ms，900秒/Token无上限。
- 八规则本次都给passed，渲染/全间距/根变量响应/语义/无溢出/清单均有真实Chrome证据；Judge doubao参考5/5但calibrationunverified，正式false/verdictunverified、参考98.92020833333333、可信coverage0.7777777777777778。未把referencepassed升级正式。Judge用量/合计Tokens/费用未知，不能把Agent38919当整次全部费用或填0。
- 实际读取HTML1304B/SHA d8b631cc32b5fe6e34830106cf67c296b1a41afad9f89a16d3abdeccb7437d27、核对归档/外置realpath/执行文件字节，查看1440/390真实截图（6d267dd9.../9ff945d2...）：三行三列表头原文完整，绿色标题/边框和面板可读，无横向截断。CP-059/ai-business-review明确AI及formalfalse，无人工/发布声明。dependency-status记录本轮实际会话status{}及服务归属。
- diff通过，本轮自启验收API关闭；源服务54034仍运行且交接，不误报“无活跃命令”。候选18ID/13发布不变，五ready草稿授权未答。Judge正式校准/人类标签、Harness真实非空回读、外部权利/120、真实退化/720仍未完，Goal active。下一优先运行时材料协议或客观任务建设；Studio未批准Judge导致的正式阻塞不能靠重复调用解决。无提交推送或默认库修改。

## CP-060 / EVAL-01.17 / 2026-12-13：Judge HTTP证据及实际用量

- 发现既有judge-client丢弃响应usage，不能从CP-059Agent38919推断全部Token。新增packages/evaluator/src/judge-audit.ts外层包装，runtime按调用注入fetch观察器，不改冻结judge-client；原请求字节/评分输出保持一致。只抓POST chat/completions，提供方配置GET/URL/headers不归档，2xx原字节+request/responseSHA/ID/实际模型/total_tokens，未知null；HTTP错误正文不存，网络及解析失败保留已有记录，不推断费用或账单。调用符号元数据不来自模型JSON，并发隔离。
- vlm-judge/screenshot-judge证据协议1.3.0，成功和失败均持久化judge-call:N及原响应引用，原校准门禁保留。API/ADR-050同步。冻结方法五文件当前hash均未变，source-hashes.log；原待签审包run-D0N5Nl重新verify仍30案例/90成功/246文件/标签0，frozen-evidence-verification.json，无旧校准调用重跑。
- 专项5pass41断言，实际比较未包裹请求/评分、原字节/headers不泄漏、未知/非法/0Token、HTTP/网络/评分解析失败、配置GET不归档、并发隔离、评价器成功/失败存证及校准unverified。初次TS因Bun fetch.preconnect缺省和测试参数隐式any失败，已转发preconnect并显式类型修正；保留初次失败日志，check-complete.log最终exit0，追加真实脚本后的typecheck-complete通过。
- 实际scripts/audit-existing-studio-judge.ts仅评价旧Studio原产物一次，不调用Agent，session72830退出0。CP-060/real-audit/run-6ULQBg/summary.json：新增评价29df2db3-b121-4995-ad4e-453f80a6da9e，客户端POST观测1次/HTTP200/11.753秒，backend doubao-seed-2-1-pro-260915，提供方total_tokens1830，原响应SHA f0be352d341ace4748ad52952e2ca7be627327a1df3e6053b438f1fb6f263e38已核对。旧评价9256e735...report SHA3a7d633c...及所有执行尝试字节不变；formalfalse/verdictunverified保留。旧CP-059JudgeToken未知，不用新1830回填，整段合计/费用仍null。
- 新构建后bun test172pass0fail965断言42文件，29定义/历史validate实际exit0、diff通过。无候选审核发布/默认库修改/提交推送，候选18ID/13发布；本轮新增1次Judge评价，0Agent执行。源服务session54034继续留用，真实审计脚本已结束，不能误报无全部活跃命令。
- 下一可把独立Judge用量带入报告计数（旧缺失必须保持未知），或继续运行时审核材料/内部任务。正式Judge人类标签/合议/批准、Harness非空真实回读、外部权利/120、真实退化/720仍缺，Goal active。

## CP-061 / REL-01.15 / 2026-12-13：Agent/Judge历史用量分离报告

- 新server/judge-usage.ts扫描全部已保存评价的Judge规则和judge-call日志，输出评价ID/规则/客户端尝试/响应引用。旧未归档规则不推断0，最新已知用量不覆盖旧未知；非法/溢出Token、缺冻结任务上下文或活动评价保持总量未知。无Judge规则且有完整上下文才能给Judge0。
- report-summary.ts增加Agent/Judge已观测/总量、归档合计与完整性/缺归档规则数，insights.ts读取所有历史而非仅最新，检查evaluate pending/running。评分/配对仍用最新评价，不被成本历史计数改变。JSON/HTML明确统计范围为已归档执行尝试及历史评价；不含预检/校准/不可见提供方内部重试，实际费用null。旧knownObservedTokens/totalTokens/estimatedCost仍Agent范围兼容。API/ADR-051同步。
- 专项9pass43断言首轮，补缺任务上下文断言后全仓176pass0fail981断言43文件/8.03秒。check通过，后补服务端空上下文处理和实导出脚本typecheck-final通过；29定义/历史validate实际exit0、diff通过。日志CP-061。
- 实际零模型scripts/export-judge-usage-reports.ts经本地API读两个真实库，session已exit0：reports/run-ZbFAAW Studio，Agent38919/Judge已观测1830/历史缺归档规则1、两历史评价、合计已观测40749但完整合计null，正式仍false；reports/run-cBAV2j库存Agent90582/Judge0/归档合计90582，两个正式判定及有效配对1仍保持。JSON/HTML均核对显式标签/排除范围，两库evaluation_runs/trial_attempts/baselines指纹与读取前一致，旧导出文件不覆盖。不是账单全覆盖证明。
- 本轮模型调用0，无候选或默认库修改/发布/提交推送。候选18ID/13发布/五ready草稿，四题发布授权未答。源服务54034留用（下轮重新核对）；无本轮API监听或执行作业。Judge真实标签/合议/批准、Harness实际非空回读、外部权利/120、真实退化/720仍未完成，Goal active。

## CP-062 / BENCH-01.18 / 2026-12-13：持久化运行时审核材料入口

- protocol/eval TaskFixtureBundle新增可选runtimeSource，server/runtime-fixtures.ts从本库相同任务版本done/configok的试次、冻结octoagent/http-bridge适配器、非空期望/回读取最终归档，核对SHA/UTF-8/无不同字节重名路径。API goodTrialId不能配非空good替换真实文件，不接受caller配置；Demo/未知/缺字段/跨版本拒绝。无真实调用或凭据读取。
- routes-benchmarks在原fixtures入口引入可信trial上下文和服务端克隆配置变异负例，保留名bad:runtime-config-mismatch-controlled，明确controlled-config-mutation-not-real-agent-failure，不回写原trial。纯产物旧入口保持，Harness必需回读仍不能由文件自述满足。
- taskFixtureCurrent对新包需EvalDB重新读取源、比对配置/产物指纹及描述符原字节、实际good/受控负例文件SHA；checked/published新转换传DB，源配置或归档变化后409，不删除历史包/自动回写旧审核。仅存指纹和字段描述，不将配置值复制进描述符。API/ADR-052同步，旧包无此字段兼容。
- 专项3项最终24断言（初次成功22后加档案篡改2），加原runtime-config7项均由全仓覆盖：本库TEST记录协议正例、受控负例不修改原trial/配置值不出响应、无DB时拒绝当前性、Demo/缺回读/跨版本/未知ID/请求替换拒绝、配置与归档变化后禁止新审核，旧包仍可读。所有构造在隔离测试库，**不是OctoAgent真实Harness回读**，TEST checked也不影响候选库。
- 首次unit.log因测试Agent缺本地端点占位及configSnapshot仍沿旧Demo而setup400，非真实缺陷复现；补正确TEST冻结快照及永不访问的127.0.0.1:1后runtime-unit-final通过，旧失败日志保留。check/typecheck-final通过，新构建全仓179pass0fail1005断言44文件/8.33秒，29定义/历史validate实际exit0，diff通过，CP-062。
- 候选18ID/13发布/五ready草稿不变，模型调用0，无默认库/发布/提交推送。源服务54034留用，本轮无API监听或执行作业。ISSUE-025的审核协议缺口已补，但真实非空Harness/Skill回读仍未取得，不能宣称该题ready或最终通过。Judge人类标签/合议/批准、外部权利/120、真实退化/720仍缺，Goal active。

## CP-063 / INT-01.10 / 2026-12-13：原生Harness.system真实注入及独立回读

- 只读核对UXAI原生PromptInput/User/LLM路径及skill工具，native-protocol-audit.json记录当前worktree三源hash/HEAD，不宣称源码与HEAD完全一致。原适配器只转prompt/model；原生system被存于user消息并用于LLM系统上下文。extra.skills仅声明可生成user来源激活ToolPart，单独不足以证明Skill内容实际加载，未据此伪造回读，无UXAI源码编辑。
- adapters/native-config.ts定义明确harness.system非空<=12000无额外键子集；native请求初始/脚本后续prompt都发送system。ports新实验期望规范为systemSha256；adapter仅从原生user消息独立计算一致hash，缺失/冲突不补值，并注明harnessReadbackSource。未知Harness键、非空Skill/variables在创建会话前unsupported_config/零HTTP，不冒充infra重试；预检debugwarning/formalfailed。旧实验期望不回写。API/ADR-053同步。
- native-harness4项20断言，结合旧adapter共15项71断言通过：实际请求含system、独立消息hash/缺失冲突/用户文本自述不能代替、unsupported零HTTP、规范化。最初把同一sentinel放进user文本又要求所有Trace不含它，测试构造矛盾；分离普通user文本与自述反例，保留原强断言（真正system正文不进config回读），旧unit失败日志保留，不跳断言。
- 实际real-native-system-smoke一次调用，session32381exit0，data/native-system-acceptance/run-hs0Omy：实验f1cc1fe4-450e-4760-b612-0b5d83588de7，试次36233c27-1714-4a92-b88a-ab0d56508f20，done/configok/acceptedtrue。systemSHA8bfecf54...原生user消息回读与期望一致；独立随机systemProof在实际eval-probe.json中匹配，且不在task prompt或任何input asset中，real-proof-verification.json复核归档SHA882b4466...。1提交/1尝试，Agent21183Tokens/20950ms，费用未知，未调用Judge。**只证明Harness.system，不证明完整Harness/Skill联合题通过**。
- check通过、追加真实脚本及错误捕捉后的typecheck-probe通过；新构建全仓183pass0fail1025断言45文件/8.21秒，29当前定义/历史validate实际exit0，diff通过。实际服务54034留用，本次probe runtime关闭，无执行作业；无候选/默认库/发布/提交推送。候选18ID/13发布/五ready草稿不变。
- ISSUE-025非空system回读分项已取得真实证据，真实Skill仍需原生加载与独立回读协议；不得把extra.skills的声明当已加载。Judge人类标签/合议/批准、外部权利/120、真实退化/720仍未完，Goal active。

## CP-064 / INT-01.11 / 2026-12-13：冻结本地Skill协议与一次真实失败

- native-skills.ts严格配置entries/name/path/contentSha256、唯一最多5项、本地.agents/skills路径、LF两行frontmatter/修剪正文hash、原始文件inputManifest hash、realpath无越界。ports规范期望排序，adapter创建会话前校验原文件及GET /skill的实际注册路径/正文，不碰全局Skill配置。提示模型实际调用Skill；回读只接受assistant completed skill ToolPart、input/metadata名称及原生输出正文hash/试次内目录，排除user声明、文本、错误状态和目录外加载。仍不支持任意全局Skill/variables。API/ADR-054同步。
- 专项native-skills4项24断言（与native-harness合8项44）通过：格式/hash/重复/越界符号链接、真实工具结构/用户来源排除、注册篡改不提交会话、端到端受控HTTP回读；这些是mock协议验证，不当真实加载证明。check及后补typecheck-complete通过，新构建全仓187pass0fail1049断言46文件，29定义/历史validate实际exit0，diff通过。
- 真实零模型注册探测probe-native-skill-registration：registration-probe.json记录本任务/tmp合成无动作Skill被服务发现，路径/正文hash匹配；0session/0model，不等于加载，未改home/global配置。
- **实际联合探针未通过，保留失败**：real-native-skill-smoke session86397exit1，data/native-skill-acceptance/run-XavmkX；实验0cc48404-4f60-402d-bb72-a0cfa896ec83、试次b06d04dd-e140-44cd-b331-058796c1ad1e、评价fac75404-cafd-4f7b-92cc-f0544e9054d5。1提交1尝试/done，Agent58754Tokens/50784ms，Judge0/费用未知；两随机proof及config.applied自述JSON规则passed，但实际仅bash/read/write，无skill工具完成结果，所以actualConfig只有Harness system，config-mismatch/正式false/unverified/score null、runtime skipped。未生成完整runtime fixture/候选就绪，未重新执行直到成功。
- 只读/agent和源代码确认默认octo_ai权限[* allow,skill deny]，permission-audit.json保存权限名/模式及本次工具名，不保存原生Agent提示词。即使注册和读取文件成功，也不证明工具可用；本次归因配置/权限限制，不冒充真实退化或工具加载。下一INT-01.12显式选择原生Agent并预检Skill许可，配置发生实质改变后再试，不改全局权限。
- 候选18ID/13发布/五ready草稿不变，无默认库/审核发布/提交推送。源服务54034留用，本次注册/真实联合脚本均已结束，验收API已关闭。Judge人类标注/合议/批准、真实Skill联合回读、外部权利/120、真实退化/720仍未完成，Goal active。

## CP-065：原生Agent选择、权限预检与真实联合回读

INT-01.12 done。修改packages/adapters/src/{native-config,octoagent}.ts、apps/server/src/preflight.ts、原生权限/Harness/Skill/预检测试及docs/API.md。显式agent逐轮发送，GET /agent保守权限门禁，实际Agent仅独立元数据回读。无UXAI源文件或全局权限修改。

实际check-final.log退出0；bun-test-final.log退出0，192 pass/0 fail/1074断言/47文件；validate-final.log退出0，29当前定义及历史errors[]；git diff --check退出0。专项preflight-unit.log为5测试21断言，typecheck-final退出0。均位于data/goal-acceptance/CP-065。

真实命令bun scripts/real-native-skill-smoke.ts --native-agent octo_insight退出1，run-rspH4c；试次a328df7a-4742-41df-b1fc-546a36e134ee，评价156593ef-d544-42f8-a3d6-66a0a67655e9。1提交/1尝试done，81794Tokens/42764ms，Judge0/费用未知。actual Harness agent/systemSha及真正Skill工具内容hash均匹配，configCheck ok、runtime passed。整体formal=true但failed/50：result.json的两份proof被写在config内，断言要求顶层。旧公开提示有层级歧义；保留失败与断言，不视为能力退化，不回写旧CP-064失败。summary与原产物SHA51af0980...归档。

INT-01.13进行新探针v2明确公开根字段契约；不是增加题量，不改候选状态。候选18ID/13发布/五ready草稿；Judge真人标签/合议/批准、外部权利/120/有效退化闭环/720仍未完成，Goal active。

## CP-066：明确JSON层级后的联合真实验收

INT-01.13 done。scripts/real-native-skill-smoke.ts新建任务版本2，公开config/skills/systemProof/skillProof准确根字段结构，旧v1/CP064/CP065库及评价不变。typecheck退出0，真实命令同原生octo_insight一次执行退出0（CP-066/real-joint.log）。run-H0SSnd，试次fb88b745-278d-4991-a3bb-17f0521f92a4、评价077974f7-8185-487e-802b-81d4fb20fea4，1提交1尝试done，68092Tokens/34704ms，Judge0，费用未知。formal=true/passed/100/configok，proofs/runtime均passed。原产物SHA6a529df4...，真实工具Skill回读hash与冻结匹配，Agent实际octo_insight。

POST fixtures goodTrialId生成真实来源包，runtimeFixtureVerified=true，引用b1ba2f9c891a9c784490eea8bc089f8d99348bd981f59de6437918480302b8d7；受控配置不匹配负例不是实际Agent失败。没有候选导入/发布、无Judge或全量调用。生产代码未变，本轮仅脚本typecheck/diff，完整192测试基线CP065。下一BENCH-01.19将路径接入固定正式Harness定义及审核草稿。

## CP-067：固定Harness v3真实运行与候选审核

BENCH-01.19 done。benchmarks/dev/harness-HARNESS-L2-001.yaml升级v3，固定.agents/skills/agent-eval-config-proof/SKILL.md附件、版本化coverage、完整公开根字段、两条必需规则。旧v2原字节9229b81d...及来源已归档sources/history/HARNESS-L2-001-v2.*，PROVENANCE严格历史引用；当前题数仍29，完整coverage声明5/29。

scripts/real-harness-candidate.ts只允许尚无本任务v3试次且无待运行作业时执行，在data/delivery-candidate真实导入草稿/调用一次，不发布。实际命令退出0（real-harness.log），run-ildSfE：实验1dcfc2cd-6cbd-49f9-b7ac-d2ac86193f7a，试次7200f564-c9fa-41d4-b77d-2c3b15b30e6d，评价5a3864ea-f54f-4238-bae5-382c1c15842f。1提交1尝试done、67775Tokens/34737ms，Judge0/费用未知，formal=true/passed/100/configok。实际octo_insight/system哈希/原生Skill内容回读匹配；结果SHA bef626ee...，四根字段准确，实际Skill工具存在，无task工具。

goodTrialId真实来源fixture 78dfe63d841c9e398b2866ef77443e5bdafd5168548a0af94a451495e7381340，18条评价符合逐规则预期：原产物通过，缺根字段/嵌套/错Skill/缺产物使产物规则失败，受控配置变异只使运行时规则失败；每条必需规则有负例。受控负例不是实际Agent退化。scripts/review-harness-candidate.ts只读验证DB实际配置、原产物hash、工具、归档包及状态，read-only-review.log退出0，具名AI审核及publication-readiness已落盘，不能替代双人真人标签。

验证：relevant-tests.log最初3 fail因测试硬编码当前v2，改为显式归档v2+冻结实验版本后relevant-tests-final退出0；全量bun-test-final另发现2项仍用当前v2，升级当前v3正例并新增“产物passed但回读skipped”断言，旧失败日志保留。最终bun-test-complete.log退出0，192 pass/0 fail/1075断言/47文件；typecheck-complete.log退出0；validate-complete.log退出0、29当前定义及两份历史errors[]；git diff --check退出0。生产代码未变，完整构建沿用同源CP065/check-final退出0，不冒称本轮重建。

候选19独立ID/13发布/六ready草稿（invoice、stock、timesheet、Make DAG、回归看板、Harness）。本轮未改变checked/published，无默认库重置、无外部部署、无提交推送。原生Goal读取状态为usageLimited，工具明确不能自行恢复；不是complete/paused/blocked。源服务54034仍在运行，临时验收API已关闭。下一可扩充有权利依据的来源/内部业务任务或完善现有覆盖；真人Judge签审、75外部权利与120发布、有效真实配对退化闭环、720仍未完成。

CP-071检查补充：CP070/typecheck-final.log实际退出2（新增批量脚本索引可能undefined）；补显式非空索引后typecheck-complete.log实际退出0，未去除状态相等断言。旧失败日志保留。上文及HANDOFF已指向最终通过证据，不能把先前日志当通过。

CP078材料同步补充：实际运行benchmarks:audit携带团队汇总及本四题五份objective summary，definition-audit.log退出0，重建当前33定义/11完整coverage声明并关联这五题客观证据；该命令不核定数据库发布数量，也没有把候选25或发布13从定义数推导出来。

## CP-079：原生双轮归档基础（非真实双轮验收）

BENCH-03.3 in_progress。新增protocol/checkpoints与schema可选checkpoint_paths、adapter awaited captureScriptedTurn、worker/checkpoints首轮字节归档及租约保护，保留前缀禁止Agent伪造、普通最终扫描拒绝工作区外链接、最终读取不被中间快照遮蔽。原生after等待新助手终止，agent_asks尚无真实等待提问实现，执行前unsupported_config并由preflight提示，不再冒充after。API/ADR061已同步。无checkpoint字段的旧定义不增字段或改指纹。

专项tests/unit/{scripted-checkpoints,checkpoint-worker}.test.ts为明确fake native：最终unit-archive.log 8通过/73断言，证明归档先于下轮发送、不可变字节、伪造事件/路径隔离、过期租约不能保存与推进、取消阻止下条、延迟旧消息不结束新轮。首轮unit.log的三失败源测试配置缺URL，保留原日志，补测试专用未联接URL后通过。全部证据data/goal-acceptance/CP-079：check-final.log构建通过、bun-test-final.log 224通过/0失败/1368断言/52文件、validate-final.log 33当前定义errors[]、diff检查通过。没有真实模型/Chrome调用，没有候选库状态变化。

内部45题还要求15长任务/恢复/Skill，当前28内部定义不能仅按数量视为构成通过。下一制作真正首轮产物+后续发布变更任务和过程评价器；真实双轮、checkpoint来源fixture审核及agent_asks协议仍未完成。候选25ID/13发布/12ready不变；Goal未完成，缺真人Judge、外部权利、120发布、实际退化闭环、720。

## CP-080：真实双轮发布变更及受保护来源审核

BENCH-03.3、INT-01.17 done；BENCH-03.4 in_progress（仅来源审核完成，候选迁移未完成）。新增MAKE-RELEASE-CHANGE-001、初始合成输入、generate-release-change（拒绝覆盖）、release-change-check1.0.0三required规则：final/history/preserved。变更来自真实冻结after中唯一change_request；首轮metadata/原字节、实际回复hash与双轮顺序、最终未指定字段、notes字节逐项核对。独立手算单测4通过36断言。首次validate-release因来源recordCount仅支持records数组报错，改为准确serviceCount元数据；旧失败保留，最终34当前定义/五历史errors[]。

真实命令bun scripts/real-invoice-smoke.ts --task-id MAKE-RELEASE-CHANGE-001 --base-url http://127.0.0.1:54705 --unlimited-tokens，退出0，data/release-change-acceptance/run-MAMSXD/summary.json。实验449ab59e-4400-4789-ad63-40512992dafa，试次86eed2ba-2f81-4e74-8189-26b98e50c2ae，评价d131b586-fd64-4df6-8de0-5cb7de6922e3；1提交1尝试done，formal/passed100/configok，66519观测Tokens/56524ms，Judge0/费用未知。首轮manifest26f4e538...、最终d35f6676...，notes首末同8d5a7e9c...，实际双轮均有过程证据。不是稳定性、恢复或有效配对退化。

runtime-fixtures/routes/task-fixtures/protocol扩展持久化首轮来源：最小可信Trace与原产物身份绑定stateSha；bad继承原历史，checkpoint-content-controlled只改内存副本notes及相应受控SHA，不写回源。调用者不能替换保护路径。新checkpoint-fixtures与原runtime-fixtures五测试46断言通过，手造无Trace包无法verified；旧配置包描述兼容。API/ADR062/063同步。

verify-release-source使用实际DB原报告/完整定义、附件、1尝试及独立手算，再通过fixtures API得到9条评价矩阵：good三passed，空最终bad为failed/passed/failed，受控首轮变异为passed/failed/failed；review-15aEtI/review.json具名Codex AI审核，不是独立真人。首次source-review因加载定义漏taskSetId=dev指纹断言失败；补参数保留完整hash断言后source-review-final退出0，源试次/Trace/产物/报告状态指纹未变，没有重跑模型。

验证证据均data/goal-acceptance/CP-080：check-final退出0，bun-test-final230通过/0失败/1427断言/54文件，typecheck-review-final与validate-final退出0（只后补脚本加载参数/元数据）；diff通过。源服务54034留用，临时API全部关闭；候选仍25ID/13发布/12ready，新增双轮来源审核不算候选导入。当前34定义（内部29/外部5）不等于120或完整45题构成，coverage未重建仍11。原七题发布问题未答，未发布/部署/提交推送。最终Judge真人签审/外部75权利/120/有效实际退化闭环/720仍缺。
