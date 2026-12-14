# Judge校准材料与复核

审计工具只核验已有材料，不代写评审身份、不发起模型调用；采集脚本只有显式 --run 才发起真实调用。`judge-vision-probe.ts`的一次颜色识别通过只证明该端点能读取该图像，不能替代质量评分校准。

## 当前可用接入

2026-12-11用户委托选择Judge。已通过现有huoshan提供方模型目录找到doubao-seed-2.1-pro，并完成一次随机三色图盲测，证据为data/goal-acceptance/CP-007/vision-probe/summary.json。平台仅保存本机配置引用和模型名；每次调用在内存读取已有凭据，不复制API Key。原服务必须保持可用。

配置名：`AI_JUDGE_PROVIDER_CONFIG_URL`（本机HTTP /config）、`AI_JUDGE_PROVIDER_ID`、`AI_JUDGE_MODEL`。也保留既有显式BASE_URL/API_KEY接入。不要把凭据写入校准manifest、请求证据或文档。

## 材料要求

依据建设方案，首轮至少30个已标注案例，并保留至少20个未用于调整Rubric的验证案例。案例覆盖明显正确、明显失败、边界质量、交互缺陷，验证集中也分别覆盖。校准集与验证集不得复用页面家族或同一图像哈希。

两份标注必须由不同评审人独立给出，争议记录合议结论、审核人和原因。`reviewerType`明确human或ai；AI参考标注不得记为人工标注。用户已委托Codex承担任务审核，记录真实AI身份；这不等于已经存在两名人工独立评审，也不等于完成Judge校准。

同案例三次真实Judge调用须使用相同模型、Rubric和图像。保留原始响应文件、调用ID、原始量表与评分。工具核对文件SHA-256和响应内容，但不能单独认证调用来源、标注独立性或策略发布；仍须业务复核。

## Manifest结构

根字段：schemaVersion=1；source=real-judge（测试材料必须为synthetic-test）；model；policy；cases。完整类型见packages/evaluator/src/calibration.ts的calibrationSchema。

| 位置 | 字段与含义 |
| --- | --- |
| policy | version、repeatTolerance（0~5统一量表的最大三次范围）、hardFailureMaxGrade、lowQualityMaxGrade、highQualityMinGrade。阈值须明确发布，工具不填默认阈值 |
| 每个case | id、family、split(calibration/validation)、category、hardFailure、taskId、taskVersion |
| category | obvious-good、obvious-failure、boundary-quality、interaction-defect |
| images | 至少一项{path,sha256}；路径相对manifest目录 |
| rubric | {path,sha256}，保留实际评分规则字节 |
| annotations | 恰好两项{reviewer,reviewerType,grade:0~5整数,independent:true} |
| consensus | 有争议时必填{reviewer,grade,reason} |
| runs | 恰好三项{id,model,rubricSha256,imageHashes,response:{path,sha256},rating,ratingMax} |

response文件可以是原始OpenAI-compatible JSON（choices[0].message.content为评分JSON），或保存的评分JSON对象。原始响应内rating/ratingMax须与manifest一致。存储请求时只保存消息体，不包含鉴权头。空例、占位哈希、缺调用、模型漂移、合成材料均不能通过证据就绪检查。

## 执行与解释

```bash
bun run judge:calibration-audit --input data/calibration/manifest.json --output data/calibration/audit.json
```

工具按案例三次评分的中位数对比合议等级，报告相差不超过1档比例；硬性失败则要求三次均落入失败边界。同时报告三次范围、容差内比例、逐类高低质量混淆、双评审一致率、有效案例数与计划数。Wilson 95%区间按案例计数，20个案例的三次调用不会写成60个独立样本。无样本显示null，不填0。

试点目标沿用建设方案：独立验证案例等级相差不超过1档至少90%，硬性失败识别率100%，重复范围符合已声明容差。达到统计目标时状态仅为ready-for-business-review，尚需审核与策略发布；其他情况not-ready且非零退出。不能把工具测试通过写成真实校准完成。

## 正式准入策略

未配置或未通过批准策略时，真实Judge观测仍保留，但不计正式覆盖，不据此判通过或失败。正式实验预检会失败，并避免发起该Judge请求。客观规则不受此门禁影响。

`AI_JUDGE_CALIBRATION_POLICY`指向JSON策略文件，修改后重启服务。字段为：schemaVersion=1、id、judgeId（须等于实际client ID，例如provider:huoshan:模型名）、rubricHashes、auditReport:{path,sha256}、review:{reviewer,reviewerType:human,decision:approved,reason,at:毫秒时间戳}。路径相对策略文件；审计文件内inputManifestPath指向原manifest。

加载时核对审计SHA-256、manifest SHA-256、所有原始Rubric/图像/响应哈希与评分，并重新计算统计；每个批准Rubric独立满足30例/20例验证与试点目标。只把ready-for-business-review报告连同实际人工签审作为批准来源，系统不生成签审。AI参考标注、缺文件、cached就绪标记、模型/Rubric变化均不能使门禁通过。

运行状态页显示Judge配置与校准状态；批准策略不代表任意Rubric都可用，具体任务仍需预检匹配。评价证据记录策略ID及审计哈希，策略变化进入新的评价策略哈希，历史评价保留。测试中的合成文件及TEST ONLY签审声明只验证程序边界，临时目录清理，不能作为真实校准证据。

## CP-024 候选材料与独立标注入口

现有30例材料在 data/judge-calibration/rendered-bank-v1，review.html可离线打开。校准10例、验证20例，Rubric在渲染前冻结；案例来自受控作者页面，不冒充真实Agent输出。两份reviewer-*-blank.json和页面均不预填身份或等级。两名评审须分别独立完成并导出，AI类型必须如实选择，不能冒充人工。文件不会自动提交给任何人。

verify-calibration-bank.ts --input <bank.json> --output <report.json>检查材料文件hash、目录边界及跨集家族/图像隔离；通过状态明确为materials-integrity-verified-not-calibrated，不是正式校准批准。review.html只显示任务、候选源码、截图状态和Rubric，不显示作者类别/集合/预期等级。CP-024/ui-test中的TEST ONLY导出仅作UI测试，不得导入为实际标签。

judge-repetition-pilot.ts默认只写计划；--run最多对一个calibration案例发起三次真实请求，首错即停，拒绝选择validation案例。请求不保存鉴权头，成功原响应与hash单独归档；本地run ID与提供方响应ID分别记录，未知用量保留null。单例重复不能代替30例校准、双人标注或独立验证，工具不生成批准策略。

### 独立标注导入审计（CP-026）

两位评审分别在冻结的 `review.html` 独立完成并导出后，运行：

```sh
bun scripts/audit-calibration-annotations.ts --bank data/judge-calibration/rendered-bank-v1/bank.json --review /path/first.json --review /path/second.json
```

工具先验证所有冻结文件，再检查两份导出的bank哈希、身份、完整案例覆盖、重复/未知案例、0至5整数等级、非空理由和独立声明。原始导出逐字节复制到新的 `data/judge-calibration/annotation-audits/run-*`，摘要记录哈希与争议原分/理由；不改bank，不覆盖旧审计，不自动合议。无效材料仍保存审计并退出1；结构不合法或材料完整性失败直接拒绝。AI导出可审计，但 `eligibleForHumanConsensus=false`，不能冒充双人工。身份与独立性只是自述，工具没有认证；即使完整双人工标注通过，也只是后续合议的输入，未生成模型结果或批准策略。

### 真实复评试点证据汇总

`bun scripts/audit-judge-pilots.ts`只读核对rendered-bank-v1与repetition-pilots各目录。仅接纳三次成功记录，验证bank/原请求/原响应hash、请求中的任务需求/Rubric/截图状态、图像原字节、评分/量表、provider响应ID唯一性与原始usage；未完成/计划目录另列，损坏证据非零退出。输出新建pilot-audits/run-*，列独立案例覆盖和缺失案例；未知金额不填0，不产生标注、合议或正式批准策略。相同案例的重复试点不会增加独立案例数。此工具不认证provider账单或凭据，也不把局部成功当完整校准。

单例试点可显式指定 `--request-timeout-seconds 120`（整数1至180，默认60）。只改变该脚本真实chat请求的网络时限，记录在summary；不更改评分消息体或生产Judge客户端默认时限。`--run`缺省仍只创建计划、零模型调用。失败恢复必须保留旧原请求与失败摘要，并核对新旧请求体hash，不能删除失败或把重试算新的独立案例。CP-036在9个其他案例成功后，对旧60秒超时缺例使用此有界方案，至多三次且首错停。

### 独立验证方法冻结

`bun scripts/freeze-judge-method.ts --audit <已完成10例30调用的审计summary>`验证bank/hash、模型一致性及验证调用为0后，新建method-freezes/run-*。CP-036固定repeatTolerance=1、hardFailureMaxGrade=1、lowQualityMaxGrade=2、highQualityMinGrade=4，并列20个验证ID、请求重复3/temperature0/timeout120、代码/Rubric及实际backend模型hash引用。记录明确是method-frozen-not-calibrated，不是正式批准策略；阈值是声明方法，不从验证结果反调。验证调用前还需执行器严格核对冻结输入与方法，当前未发60次验证请求。人工标签/合议缺失时不能计算通过准入的准确性结论。

### 冻结方法独立验证采集（CP-037）

共享judge-bank-request构造已在10份历史请求本地回放中逐字节核对，证据CP-037/request-parity.json，回放不是新增真实请求。首个验证调用前，最终执行代码已加入method-freezes/run-wBuorY，阈值/Rubric/20ID与最初冻结相同；较早UQ1ons尚无验证请求，其后完善成功响应检查后再冻结。最终方法SHA786584c571aceea2be8042cfd7e2ef4c1c9720e6a938290da87e304bb426eea5。

```sh
bun scripts/judge-validation-run.ts --method data/judge-calibration/method-freezes/run-wBuorY/method.json
bun scripts/judge-validation-run.ts --method data/judge-calibration/method-freezes/run-wBuorY/method.json --run
bun scripts/audit-judge-validation.ts --method data/judge-calibration/method-freezes/run-wBuorY/method.json --summary data/judge-calibration/validation-runs/run-W42TuO/summary.json
```

第一条仅计划，第二条本轮已实际启动（至多60请求、顺序执行、首错停），不能再次整批运行。脚本逐次持久化summary，归档成功原响应与请求体，不存headers/凭据或任意错误正文；模型漂移、重复响应ID、源代码或材料hash不符会拒绝。每个已尝试案例禁止重复提交；部分失败后的未尝试案例可显式--case分段，但不得自动重跑失败以隐藏结果。冻结工具在本bank验证开始后拒绝重新冻结方法；freeze-lock/duplicate-case已实际负测。

审计器只读原文件、代码与bank hash、模型/ID/原量表及用量，通过本地SDK回放重建请求体，核对每个真实请求协议与材料。响应ID亦不得复用校准调用；按案例给三重复范围和固定容差，缺标签不算准确率或硬失败识别准入。全部调用成功也只是model evidence collected，不是正式校准/批准策略。以PROGRESS最新记录确认本轮终态与实际计数。

### 待人工签审的汇总材料包（CP-047）

`bun scripts/package-judge-signoff.ts`从现有原始材料组装新建signoff-packages/run-*，不发模型请求。当前run-D0N5Nl包含246个按hash归档文件：原bank/材料、30案例90原响应/请求、冻结方法和源码快照、原审计、一次超时的原请求/摘要，以及原样空白标注表。相同内容去重，90次调用以不同provider响应ID核对，不以文件数冒充请求数。

```sh
bun scripts/verify-judge-signoff.ts --package data/judge-calibration/signoff-packages/run-D0N5Nl --output data/goal-acceptance/CP-047/verification.json
```

校验清单hash、路径/符号链接边界、原字节/大小、90响应ID唯一性、原量表/用量、任务/Rubric/图像、三重复同请求、冻结方法先于验证、原bank与两审计引用、源码快照及空表未填。通过状态是integrity-verified-awaiting-human-labels，不是正式校准；calibrationSchema仍拒绝此待签审结构。原成功观测285112Tokens，但旧超时未知，因此总量/账单保留null。

独立评审只接收reviewer-materials目录；review.html为原盲评页，嵌入图片/任务，不含模型评分。不要把含Judge结果的evidence.json发给独立评审。身份、类型、独立声明与分数均由真实评审本人填写；工具不能认证身份或替代双人/分歧合议/批准策略。源码快照不构成完整运行时依赖或远端Harness环境封装。包内原件不覆写；真实标注与最终正式manifest应另存并引用本包hash。

包中submittedRequests=91指客户端发起POST的尝试（90响应+一次超时），不表示91次提供方确认或计费；成功provider响应ID为90个。材料完整性不等于身份/调用来源认证，实际费用仍未知。
