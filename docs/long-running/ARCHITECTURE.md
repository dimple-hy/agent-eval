# 当前架构与代码导航

核对日期：2026-12-10。以下描述当前工作区；更完整的目标设计见 [详细设计](../OctoAgent-Eval-详细设计.md)。

## 模块边界

| 位置 | 职责 | 修改时关注 |
| --- | --- | --- |
| `apps/web/src` | Vue 页面、路由、API 客户端、图表和证据展示 | 类型、空值、正式/参考结论一致性 |
| `apps/server/src/app.ts`、`routes*.ts` | Express 应用、业务与管理接口、前端资源 | API 契约、错误码、深链资源 |
| `runtime.ts`、`index.ts` | 装配数据库、队列、适配器与两个 Worker；监听和调度 | 关闭、错误收敛、已有服务占用 |
| `db.ts`、`queue.ts`、`storage.ts` | SQLite、持久化作业、内容哈希存储 | 事务、幂等、租约及历史兼容 |
| `preflight.ts`、`diagnostics.ts` | 依赖检查、真实接入诊断与随机文件回读验收 | 连接成功与任务成功分开 |
| `experiment-policy.ts`、`judgment.ts`、`reports.ts`、`paired.ts` | 发布约束、判定、汇总和配对统计 | 同一评价版本与口径、分子分母 |
| `packages/protocol` | 领域模型、Trace、评分、队列及端口契约 | 多包共享兼容性 |
| `packages/task-schema` | YAML 校验、字段转换、附件解析 | 版本、路径与哈希 |
| `packages/adapters` | Demo、OctoAgent、HTTP Bridge | 完成信号、取消、配置回读与用量 |
| `packages/evaluator` | 客观断言、浏览器、视觉、Judge | 可定位证据、异常与缺证据 |
| `packages/scoring` | 指标归一化和加权评分 | 确定性、适用指标与覆盖率 |
| `workers/execution-worker` | 工作区、执行尝试、超时、采集、Trace 脱敏 | 失败保留产物、重试隔离 |
| `workers/evaluation-worker` | 调评价器、保存观测和评价版本 | 原子发布、保留历史 |
| `benchmarks`、`rubrics` | 任务定义、附件、模型评分规范 | 来源、审核与隐藏信息隔离 |

表中未带完整目录的 server 文件均位于 `apps/server/src/`。

## 运行与数据流

`createRuntime` 创建 SQLite 与文件存储，初始化数据并装配 Worker 和应用。`index.ts` 定时认领 execute/evaluate 作业。当前每种作业一个调度槽；租约 60 秒、心跳约 20 秒、过期回收扫描约 10 秒，核验位置为 `queue.ts`、`index.ts`。

任务导入形成任务版本；创建实验固定任务、Agent 和策略相关快照；启动生成试次与执行作业。执行端调用适配器，归档尝试、产物和 Trace，再进入评价。评价保存观测、证据和结果，报告层据评价版本形成正式判定与配对结果。基线和回归引用具体证据与复验实验。

默认数据根目录为仓库 `data/`，可由 `EVAL_DATA_DIR` 指定；数据库为其下 `eval.db`。文件的实际目录布局以 `storage.ts` 为准，禁止凭印象移动已有归档。开发前端默认 5173，API 默认 4310；生产入口先构建前端，再同端口提供页面及 API。

## 修改不可破坏的约束

1. 任务按 ID + version 追溯，输入资产按哈希定位；已发布历史不能被静默替换。
2. 试次、基础设施重试尝试、评价版本、重复运行分别计数；不能混为额外任务。
3. 过期认领者不能提交有效结果。数据库结果与作业状态的更新应保持事务边界。
4. 缺失观测不填 0；零覆盖不产生可信总分；硬性失败不能被视觉高分抵消。
5. 重算引用原观测和规则；重新 Judge 生成新评价。历史基线不能跟随最新评价悄悄改变。
6. 隐藏验收材料仅评价侧读取。配置回读缺失不能当成配置匹配，stub 不能当成真实模型证据。

设计变化先更新 [DECISIONS](DECISIONS.md)，实现状态以测试和真实验收为准。
