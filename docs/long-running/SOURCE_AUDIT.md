# 规划外部题源审核

审核日期：2026-12-11；主体：Codex AI（用户委托），不是法律意见或人工权利签审。源的数据库许可、代码许可与逐页素材权利分别记录；此审核不发布任务，不替代逐题业务/工程验证。

| 来源 | 固定版本及证据 | 已核对内容 | 当前结论 |
| --- | --- | --- | --- |
| MiniWoB++ | `63ef788082fc5f51bd8f134ff8135831f6621457`；benchmarks/sources/miniwob-plusplus/SOURCE.json及SOURCE-EXTENSION-v1.json | 取得完整MIT文本和五个任务原HTML，Git blob与SHA256逐文件匹配；不执行或复制其D3/jQuery等依赖 | 这五个原文件可保留署名后作为内部改造来源。五道改造现均完成真实客观样例/AI复核，用户明确授权后在内部候选库发布；不等于官方操作基准已运行 |
| DesignBench | `a1e58d66ecbf1f77848bc5529ee7bbbe33bc25ba`；CP-021/designbench-tree-audit.json | 递归仓库树无LICENSE/LICENCE/COPYING/NOTICE文件（未截断）；固定README指向HF数据页；HF显示未提供数据卡，不能据此确认许可 | 代码/数据/逐页素材权利尚未确认，不导入为可发布样本。继续准备接入材料，不把“公开下载”当许可证明 |
| Design2Code | `7a575e4c33f417c4be5c64072b8f5798de0d0f99` | 根目录分别提供CODE_LICENSE（MIT）与DATA_LICENSE（ODC Attribution）。数据许可2.4明确区分单项内容的独立权利 | 代码和数据库声明可追溯，但不能自动推导每个网页/图像素材的独立权利。原始页面及占位图片仍需逐样本审核；本轮未导入或运行官方评价 |
| Interaction2Code | 29d8af1572888d33b028ef001dc8452f9e88497b完整树 | 无LICENSE/LICENCE/COPYING/NOTICE文件；HF数据卡描述结构但未见明确数据许可；项目站点CC-BY-SA声明不能自动视为所有数据/网页/图像许可 | 数据/素材权利仍待核实，不导入为可发布样本或宣称官方评价完成 |

来源链接：[MiniWoB++ LICENSE](https://github.com/Farama-Foundation/MiniWoB-plusplus/blob/63ef788082fc5f51bd8f134ff8135831f6621457/LICENSE)、[DesignBench README](https://github.com/WebPAI/DesignBench/blob/a1e58d66ecbf1f77848bc5529ee7bbbe33bc25ba/README.md)、[DesignBench 数据页](https://huggingface.co/datasets/whale99/DesignBench)、[Design2Code 代码许可](https://github.com/NoviScl/Design2Code/blob/7a575e4c33f417c4be5c64072b8f5798de0d0f99/CODE_LICENSE)、[Design2Code 数据许可](https://github.com/NoviScl/Design2Code/blob/7a575e4c33f417c4be5c64072b8f5798de0d0f99/DATA_LICENSE)。

建设方案的75外部/45内部与各来源目标未因审核阻塞而删除或改写。公开集原样运行的官方结果与内部改造结果分开；尚无官方统计。后续下载应固定版本、逐样本核对资产与来源家族，至少记录上游ID、原始输入hash、改动内容、许可与署名、集合、官方评价是否运行及真实结果。
