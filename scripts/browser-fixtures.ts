// Evaluation-side fixtures; never attach these answers to Agent input.
const page = (body: string, script: string) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>验收样例</title><style>*{box-sizing:border-box}body{margin:0;padding:24px 16px;font:16px/1.6 sans-serif;color:#172554;background:#eff6ff}main{max-width:800px;margin:0 auto;padding:24px;background:#fff;border-top:3px solid #2563eb;border-radius:12px;box-shadow:0 8px 32px #1e40af12}button,input,select{font:inherit;margin:4px;max-width:100%;border:1px solid #93c5fd;border-radius:6px;padding:8px 12px}button{background:#2563eb;color:#fff;cursor:pointer}input,select{background:#fff;color:#172554}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #dbeafe}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #60a5fa;outline-offset:2px}[hidden]{display:none!important}</style></head><body><main>${body}</main><script>${script}</script></body></html>`

export const browserFixtures = [
  {file: "ui-form-email", defect: "合法邮箱没有成功反馈",
    good: page('<form novalidate><label>邮箱<input type="email"></label><button>订阅</button><p role="alert"></p></form>', `document.querySelector('form').onsubmit=e=>{e.preventDefault();document.querySelector('[role=alert]').textContent=/^[^@]+@[^@]+\\.[^@]+$/.test(document.querySelector('input').value)?'订阅成功':'邮箱格式错误'}`),
    from: "'订阅成功'", to: "'错误状态'"},
  {file: "ui-tabs", defect: "切换时旧面板未隐藏",
    good: page('<button role="tab">概览</button><button role="tab">设置</button><section role="tabpanel">项目概览</section><section role="tabpanel" hidden>通知偏好</section>', `document.querySelectorAll('[role=tab]').forEach((tab,i)=>tab.onclick=()=>document.querySelectorAll('[role=tabpanel]').forEach((panel,j)=>panel.hidden=i!==j))`),
    from: "panel.hidden=i!==j", to: "panel.hidden=false"},
  {file: "ui-dialog", defect: "取消操作误删项目",
    good: page('<button id="open">删除项目</button><section role="dialog" aria-label="确认删除" hidden><button id="cancel">取消</button><button id="confirm">确认删除</button></section><p data-testid="result">项目保留</p>', `const dialog=document.querySelector('[role=dialog]'),result=document.querySelector('[data-testid=result]');document.querySelector('#open').onclick=()=>dialog.hidden=false;document.querySelector('#cancel').onclick=()=>{dialog.hidden=true};document.querySelector('#confirm').onclick=()=>{dialog.hidden=true;result.textContent='已删除'}`),
    from: "{dialog.hidden=true};", to: "{dialog.hidden=true;result.textContent='已删除'};"},
  {file: "ui-filter", defect: "筛选行数正确但包含研发人员",
    good: page('<label>部门<select><option value="all">全部</option><option value="design">设计</option></select></label><table><thead><tr><th>姓名</th><th>部门</th></tr></thead><tbody></tbody></table>', `const all=[['张敏','设计'],['李明','研发'],['王芳','设计']];const select=document.querySelector('select');function render(){document.querySelector('tbody').innerHTML=all.filter(row=>select.value==='all'||row[1]==='设计').map(row=>'<tr><td>'+row[0]+'</td><td>'+row[1]+'</td></tr>').join('')}select.onchange=render;render()`),
    from: "row[1]==='设计'", to: "row[0]!=='王芳'"},
  {file: "ui-pagination", defect: "页码更新但内容不切换",
    good: page('<div id="items"></div><p data-testid="page"></p><button id="previous">上一页</button><button id="next">下一页</button>', `let current=1;function render(){document.querySelector('[data-testid=page]').textContent=current;document.querySelector('#items').innerHTML=Array.from({length:Math.min(2,5-(current-1)*2)},(_,i)=>'<p data-testid="item">项目'+((current-1)*2+i+1)+'</p>').join('')}document.querySelector('#previous').onclick=()=>{current=Math.max(1,current-1);render()};document.querySelector('#next').onclick=()=>{current=Math.min(3,current+1);render()};render()`),
    from: "((current-1)*2+i+1)", to: "(i+1)"},
  {file: "ui-search", defect: "清空后列表未恢复",
    good: page('<label>搜索<input></label><div id="items"></div><p data-testid="empty" hidden>暂无结果</p>', `const all=['设计规范','交互原型','用户研究'],input=document.querySelector('input');function render(){const items=all.filter(text=>text.includes(input.value));document.querySelector('#items').innerHTML=items.map(text=>'<p data-testid="item">'+text+'</p>').join('');document.querySelector('[data-testid=empty]').hidden=items.length>0}input.oninput=render;render()`),
    from: "input.oninput=render", to: "input.oninput=()=>{if(input.value)render()}"},
  {file: "ui-counter", defect: "数量超过最大值5",
    good: page('<button id="less">减少</button><span data-testid="count">1</span><button id="more">增加</button>', `let count=1;const output=document.querySelector('[data-testid=count]');document.querySelector('#more').onclick=()=>output.textContent=count=Math.min(5,count+1);document.querySelector('#less').onclick=()=>output.textContent=count=Math.max(1,count-1)`),
    from: "Math.min(5,count+1)", to: "count+1"},
  {file: "ui-accordion", defect: "答案存在于DOM但仍隐藏",
    good: page('<button>如何导出</button><p data-testid="answer" hidden>点击导出按钮保存文件</p>', `document.querySelector('button').onclick=()=>{const answer=document.querySelector('[data-testid=answer]');answer.hidden=!answer.hidden}`),
    from: "answer.hidden=!answer.hidden", to: "answer.hidden=true"},
].map(item => {
  if (!item.good.includes(item.from)) throw new Error("缺陷注入目标不存在 " + item.file)
  return {file: item.file, defect: item.defect, good: item.good, bad: item.good.replace(item.from, item.to), badTheme: item.good.replace("border-top:3px solid #2563eb", "border-top:3px solid #dc2626"), badResponsive: item.good.replace("max-width:800px", "width:1200px;max-width:none")}
})
