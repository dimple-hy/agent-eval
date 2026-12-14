# MiniWoB++ 复选框改造试点

上游：[Farama MiniWoB++](https://github.com/Farama-Foundation/MiniWoB-plusplus)，固定版本 `63ef788082fc5f51bd8f134ff8135831f6621457`，原题 `click-checkboxes`。来源通过 GitHub connector 按精确提交读取；LICENSE 和原 HTML 文本原样保留，Git blob SHA-1 与 SHA-256 均记录并核对在 SOURCE.json。源文件只用于溯源，不执行上游依赖，也不进入 Agent 输入。

2026-12-11 Codex AI（用户委托）实际核对 MIT 许可及其版权声明，声明涉及 OpenAI、Stanford 和 Farama。许可要求保留版权与许可文本；此目录保留完整 LICENSE。该核对仅适用这两个取得的文件，不推断其他外部数据或图片的权利。没有取得或复用第三方图片、商标或员工数据。

本地 `MW-CHECKBOXES-001@1` 为改造题，不是原题：原任务让自动化 Agent 操作现有随机复选框网页，并按各项正确率给部分奖励。本题改为让 Make Agent 构建离线中文通知偏好表单，采用固定三项业务集合、严格成功/错误反馈、纠正后重新提交及移动端约束。表单样例与评价脚本由 Codex AI 重写，不依赖原题的 D3、jQuery 或奖励接口。此题得分不能与 MiniWoB 官方成绩比较。

题族统一为 `miniwob-checkboxes`，仅置于 dev；后续同题族其他变体也不能进入 regression/hidden。上游随机变体不按不同页面家族计数。评价侧样例在 scripts/external-pilot-fixtures.ts，不能作为附件泄漏给 Agent。公开任务只提供业务需求及可访问控件名。

当前为草稿试点。必须完成真实正反例、截图及具名 AI 业务复核后才能申请候选库审核发布；不沿用此前八题的发布授权。没有运行上游 Python/Selenium/Gym 环境，不宣称通过其原始 benchmark。

## CP-023 当前状态

五个不同业务改造均已完成实际Chrome正反例、具名AI复核，用户明确授权后发布于独立data/delivery-candidate。新增四题为MW-DATE-001、MW-AUTOCOMPLETE-001、MW-SHIPPING-001、MW-FLIGHT-001，均v1/dev。原HTML与MIT在SOURCE-EXTENSION-v1.json固定hash，四题共用评价侧视觉框架，保守登记为一个family=miniwob-control-workflow-v1，不能用四ID冒充四个独立视觉模板家族。checkboxes保留原family。没有运行官方Python/Selenium环境，内部结果不冒充MiniWoB分数。
