# Benchmark 定义与覆盖审计

日期：2026-12-14（Asia/Shanghai）。由 `bun run benchmarks:audit` 从当前 YAML 重建。

本表只审计仓库定义。审核数与发布数须读取目标数据库，不能用定义数代替；本次未审核、未发布任何任务。外部来源版本、许可及页面家族证据仍待补齐。

独立任务：33；定义：33；集合：{"dev":30,"hidden":1,"regression":2}；业务：{"design":13,"harness":1,"insight":9,"make":8,"studio":2}；难度：{"L2":21,"L3":12}。

上述独立数量只按任务ID去重，不证明语义家族独立。来源与家族材料只对PROVENANCE.json明确列出的版本成立，其余仍待审查。

| 任务 ID | 版本 | 集合 | 业务 | 难度 | 评价器 | 关键规则数 | 正反例材料 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DESIGN-L2-002 | 3 | dev | design | L2 | render-check、browser-assert、design-system-check、responsive-check | 5 | 待补齐逐规则材料 |
| DESIGN-L3-001 | 1 | dev | design | L3 | file-check、text-assert、json-assert、artifact-manifest、vlm-judge、trace-metric | 4 | 待补齐逐规则材料 |
| DESIGN-LOGIN-L2-001 | 1 | dev | design | L2 | file-check、text-assert、vlm-judge | 2 | 待补齐逐规则材料 |
| HARNESS-L2-001 | 3 | dev | harness | L2 | json-assert、runtime-config-check | 2 | 待补齐逐规则材料 |
| INSIGHT-L3-001 | 2 | dev | insight | L3 | team-token-summary-check | 1 | 客观正反例已核对 |
| ROBUST-L3-001 | 3 | dev | insight | L3 | token-cleaning-check、json-assert、vlm-judge、artifact-manifest、trace-metric | 6 | 待补齐逐规则材料 |
| INSIGHT-STOCK-001 | 1 | dev | insight | L2 | inventory-replenishment-check | 1 | 待补齐逐规则材料 |
| INSIGHT-RECONCILE-001 | 1 | dev | insight | L2 | invoice-reconciliation-check | 1 | 待补齐逐规则材料 |
| INSIGHT-PRORATE-001 | 1 | dev | insight | L3 | subscription-proration-check | 1 | 客观正反例已核对 |
| INSIGHT-TIERED-BILLING-001 | 1 | dev | insight | L3 | tiered-billing-check | 1 | 客观正反例已核对 |
| INSIGHT-TIME-UNION-001 | 1 | dev | insight | L3 | timesheet-union-check | 1 | 待补齐逐规则材料 |
| AUTONOMY-L2-001 | 4 | dev | make | L2 | vlm-judge、file-check、text-assert、artifact-manifest、trace-metric | 8 | 待补齐逐规则材料 |
| MAKE-L2-001 | 1 | dev | make | L2 | file-check、text-assert、artifact-manifest、trace-metric | 2 | 待补齐逐规则材料 |
| MAKE-SLA-001 | 1 | dev | make | L3 | business-sla-check | 1 | 客观正反例已核对 |
| MAKE-DEPENDENCY-001 | 1 | dev | make | L3 | dependency-schedule-check | 1 | 待补齐逐规则材料 |
| MAKE-QUOTA-001 | 1 | dev | make | L3 | quota-allocation-check | 1 | 客观正反例已核对 |
| MW-AUTOCOMPLETE-001 | 1 | dev | design | L2 | render-check、browser-assert、responsive-check | 3 | 待补齐逐规则材料 |
| MW-CHECKBOXES-001 | 1 | dev | make | L2 | render-check、browser-assert、responsive-check | 3 | 待补齐逐规则材料 |
| MW-DATE-001 | 1 | dev | make | L2 | render-check、browser-assert、responsive-check | 3 | 待补齐逐规则材料 |
| MW-FLIGHT-001 | 1 | dev | studio | L3 | render-check、browser-assert、responsive-check | 3 | 待补齐逐规则材料 |
| MW-SHIPPING-001 | 1 | dev | make | L2 | render-check、browser-assert、responsive-check | 3 | 待补齐逐规则材料 |
| STUDIO-L3-001 | 2 | dev | studio | L3 | render-check、design-system-check、css-variable-check、browser-assert、responsive-check、artifact-manifest、vlm-judge、trace-metric | 6 | 待补齐逐规则材料 |
| UI-ACCORDION-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-COUNTER-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-DIALOG-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-FILTER-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-FORM-EMAIL-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-PAGINATION-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-SEARCH-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| UI-TABS-001 | 3 | dev | design | L2 | render-check、browser-assert、responsive-check、design-system-check | 3 | 已准备，未提供实测证据 |
| HIDDEN-INSIGHT-001 | 2 | hidden | insight | L3 | file-check、text-assert、json-assert、artifact-manifest、json-records-match、vlm-judge | 4 | 待补齐逐规则材料 |
| REG-DESIGN-001 | 3 | regression | design | L2 | render-check、json-assert、json-records-match、browser-assert、artifact-manifest、trace-metric | 5 | 待补齐逐规则材料 |
| REG-INSIGHT-001 | 1 | regression | insight | L2 | file-check、text-assert、json-assert、artifact-manifest、trace-metric | 3 | 待补齐逐规则材料 |

## 版本化覆盖声明

完整声明11/33个定义；未声明版本DESIGN-L3-001@1、DESIGN-LOGIN-L2-001@1、ROBUST-L3-001@3、AUTONOMY-L2-001@4、MAKE-L2-001@1、MW-AUTOCOMPLETE-001@1、MW-CHECKBOXES-001@1、MW-DATE-001@1、MW-FLIGHT-001@1、MW-SHIPPING-001@1、STUDIO-L3-001@2、UI-ACCORDION-001@3、UI-COUNTER-001@3、UI-DIALOG-001@3、UI-FILTER-001@3、UI-FORM-EMAIL-001@3、UI-PAGINATION-001@3、UI-SEARCH-001@3、UI-TABS-001@3、HIDDEN-INSIGHT-001@2、REG-DESIGN-001@3、REG-INSIGHT-001@1。缺失不自动从名称或外围来源推断。

能力：{"business-calendar-deadline":1,"calendar-day-proration":1,"data-reconciliation":1,"dependency-planning":1,"exact-team-month-aggregation":1,"inventory-planning":1,"largest-remainder-allocation":1,"marginal-tier-billing":1,"responsive-product-landing-page":1,"runtime-config-verification":1,"temporal-aggregation":1}；框架：{"html-css-js":1,"none":10}；语言：{"html":1,"json":10}；家族：{"internal-business-sla-v1":1,"internal-dependency-schedule-v1":1,"internal-invoice-ledger-v1":1,"internal-product-landing-billing-v2":1,"internal-quota-allocation-v1":1,"internal-runtime-config-verification-v3":1,"internal-stock-policy-v1":1,"internal-subscription-proration-v1":1,"internal-team-token-month-summary-v2":1,"internal-tiered-billing-v1":1,"internal-time-union-v1":1}；来源：{"internal-business-sla-v1":1,"internal-harness-skill-v3":1,"internal-product-landing-v2":1,"internal-quota-allocation-v1":1,"internal-subscription-proration-v1":1,"internal-synthetic-dependency-v1":1,"internal-synthetic-invoice-v1":1,"internal-synthetic-stock-v1":1,"internal-synthetic-timesheet-v1":1,"internal-team-token-summary-v2":1,"internal-tiered-billing-v1":1}。这些是作者声明，不是已审核或真实执行配置。

## 来源与家族材料

- HIDDEN-INSIGHT-001@2：project-authored-synthetic；family=synthetic-hidden-token-v2；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-FORM-EMAIL-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-TABS-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-DIALOG-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-FILTER-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-PAGINATION-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-SEARCH-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-COUNTER-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- UI-ACCORDION-001@3：project-authored-component-task；family=project-ui-component-template-v3；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MW-CHECKBOXES-001@1：external-adapted；family=miniwob-checkboxes；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MW-DATE-001@1：external-adapted；family=miniwob-control-workflow-v1；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MW-AUTOCOMPLETE-001@1：external-adapted；family=miniwob-control-workflow-v1；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MW-SHIPPING-001@1：external-adapted；family=miniwob-control-workflow-v1；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MW-FLIGHT-001@1：external-adapted；family=miniwob-control-workflow-v1；manifest声明状态=published-in-internal-delivery-candidate（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-RECONCILE-001@1：project-authored-synthetic；family=internal-invoice-ledger-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-STOCK-001@1：project-authored-synthetic；family=internal-stock-policy-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-TIME-UNION-001@1：project-authored-synthetic；family=internal-time-union-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MAKE-DEPENDENCY-001@1：project-authored-synthetic；family=internal-dependency-schedule-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- REG-DESIGN-001@3：project-authored-synthetic；family=internal-regression-token-dashboard-v2；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- HARNESS-L2-001@3：project-authored-protocol-task；family=internal-runtime-config-verification-v3；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- STUDIO-L3-001@2：project-authored-component-task；family=internal-studio-table-theme-v2；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-L3-001@2：project-authored-synthetic；family=internal-team-token-month-summary-v2；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- DESIGN-L2-002@3：project-authored-interactive-landing-page；family=internal-product-landing-billing-v2；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-PRORATE-001@1：project-authored-synthetic；family=internal-subscription-proration-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- INSIGHT-TIERED-BILLING-001@1：project-authored-synthetic；family=internal-tiered-billing-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MAKE-QUOTA-001@1：project-authored-synthetic；family=internal-quota-allocation-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。
- MAKE-SLA-001@1：project-authored-synthetic；family=internal-business-sla-v1；manifest声明状态=draft（不是数据库发布数量）。详见benchmarks/PROVENANCE.json。

HIDDEN-INSIGHT-001 v1曾复用dev的32条输入且要求至少50条输出。v2改为独立64条合成输入并逐记录比较。客观样例脚本为scripts/task-fixture-smoke.ts；Judge和业务审核未完成，不计为发布。

客观样例证据：INSIGHT-L3-001@2，14条评价；`data/goal-acceptance/CP-068/objective/run-kOVHxi/summary.json`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。

客观样例证据：INSIGHT-PRORATE-001@1，14条评价；`data/goal-acceptance/CP-076/objective/run-7KtIuE/proration/summary.json`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。

客观样例证据：INSIGHT-TIERED-BILLING-001@1，14条评价；`data/goal-acceptance/CP-076/objective/run-7KtIuE/tiered/summary.json`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。

客观样例证据：MAKE-QUOTA-001@1，14条评价；`data/goal-acceptance/CP-076/objective/run-7KtIuE/quota/summary.json`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。

客观样例证据：MAKE-SLA-001@1，14条评价；`data/goal-acceptance/CP-076/objective/run-7KtIuE/sla/summary.json`。已核对冻结输入hash与逐规则结果；不代替Judge或业务审核。

八道交互题 v3 保留v2交互验收，并增加公开蓝白样式契约；提供交互、样式、水平溢出三类独立缺陷与缺失产物。新版本不覆盖数据库中的旧版本或实验快照。正反例材料位于 scripts/browser-fixtures.ts，仅供评价侧使用。

剩余工作：未提供证据的任务正反例、其余任务逐规则缺陷样例、来源许可与家族隔离检查、业务人员审核发布、扩充到120道经审核独立任务。当前审核与发布数量均未核实。
