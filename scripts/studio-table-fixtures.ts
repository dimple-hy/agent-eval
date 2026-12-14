// Evaluation side only. The attached starter is intentionally nonconforming.
export const studioMarkup='<main><h1>项目交付清单</h1><table><thead><tr><th>项目</th><th>负责人</th><th>状态</th></tr></thead><tbody><tr><td>组件</td><td>林</td><td>完成</td></tr><tr><td>文档</td><td>周</td><td>进行中</td></tr><tr><td>测试</td><td>陈</td><td>待开始</td></tr></tbody></table></main>'
export const studioCSS=':root{--bg:#f1f5f9;--panel:#fff;--accent:#0f766e}*{box-sizing:border-box}body{margin:0;padding:24px;background:var(--bg);font:16px/1.5 sans-serif;color:#0f172a}main{max-width:960px;margin:auto;padding:24px;background:var(--panel);border-top:4px solid var(--accent)}h1{color:var(--accent);font-size:24px;margin:0 0 16px}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #cbd5e1}'
export const studioGood='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>项目交付清单</title><style>'+studioCSS+'</style>'+studioMarkup+'</html>'
export const studioCases=[
 {name:'good',html:studioGood,failed:[] as string[]},
 {name:'comment-only-variables',html:studioGood.replace('background:var(--bg)','background:#f1f5f9').replace('background:var(--panel)','background:#fff').replaceAll('var(--accent)','#0f766e')+'<!-- var(--bg) var(--panel) var(--accent) -->',failed:['variable_response']},
 {name:'wrong-theme',html:studioGood.replace('--accent:#0f766e','--accent:#be123c'),failed:['design_contract']},
 {name:'wrong-spacing',html:studioGood.replaceAll('padding:24px','padding:8px'),failed:['design_contract']},
 {name:'wrong-record',html:studioGood.replace('<td>进行中</td>','<td>完成</td>'),failed:['table_semantics']},
 {name:'horizontal-overflow',html:studioGood.replace('max-width:960px','width:1100px;max-width:none'),failed:['responsive']},
 {name:'last-cell-padding',html:studioGood.replace('<td>待开始</td>','<td style="padding:4px">待开始</td>'),failed:['design_contract']},
 {name:'wrong-header',html:studioGood.replace('<th>负责人</th>','<th>人员</th>'),failed:['table_semantics']},
 {name:'missing',html:'',failed:['artifact_runnable','design_contract','variable_response','table_semantics','responsive']},
]
