import {browserFixtures} from './browser-fixtures'
import {miniwobExpansion} from './miniwob-expansion-fixtures'
import {externalPilotFixtures} from './external-pilot-fixtures'
export interface CasePlan {
 taskId:string;file:string;split:'calibration'|'validation';category:'obvious-good'|'obvious-failure'|'boundary-quality'|'interaction-defect';family:string;hardFailure:boolean
 html:string;context:string;steps:Array<Record<string,unknown>>
}
const click=(name:string)=>({action:'click',role:'button',name})
const fill=(selector:string,value:string)=>({action:'fill',selector,value})
const select=(name:string,value:string)=>({action:'select',role:'combobox',name,value})
const failure=(title:string)=>'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>'+title+'</title></head><body><h1>'+title+'未能加载</h1><p>暂无可用界面。</p></body></html>'
const boundary=(html:string)=>html.replace('</head>','<style>body,body *{color:#cbd5e1!important;font-size:9px!important;line-height:1.1!important}button,input,select{background:#f8fafc!important;border-color:#e2e8f0!important;padding:2px!important}main{max-width:260px!important;padding:6px!important;box-shadow:none!important}</style></head>')
const calibrationIds:Record<string,string>={'ui-counter':'UI-COUNTER-001','ui-tabs':'UI-TABS-001','ui-form-email':'UI-FORM-EMAIL-001'}
const calibration:CasePlan[]=[]
for(const file of ['ui-counter','ui-tabs','ui-form-email']){
 const f=browserFixtures.find(f=>f.file===file)!
 const base={taskId:calibrationIds[file]!,file:'dev/'+file+'.yaml',split:'calibration' as const,family:'project-ui-component-template-v3'}
 calibration.push({...base,category:'obvious-good',hardFailure:false,html:f.good,context:'首次加载，尚未操作。',steps:[]})
 calibration.push({...base,category:'obvious-failure',hardFailure:true,html:failure(calibrationIds[file]!),context:'首次加载，尚未操作。',steps:[]})
}
for(const file of ['ui-counter','ui-tabs']){
 const f=browserFixtures.find(f=>f.file===file)!
 calibration.push({taskId:calibrationIds[file]!,file:'dev/'+file+'.yaml',split:'calibration',family:'project-ui-component-template-v3',category:'boundary-quality',hardFailure:false,html:boundary(f.good),context:'首次加载，尚未操作。',steps:[]})
}
calibration.push({taskId:'UI-COUNTER-001',file:'dev/ui-counter.yaml',split:'calibration',family:'project-ui-component-template-v3',category:'interaction-defect',hardFailure:false,html:browserFixtures.find(f=>f.file==='ui-counter')!.bad,context:'从初始状态连续点击增加六次。截图为这六次操作后的页面。',steps:Array.from({length:6},()=>click('增加'))})
calibration.push({taskId:'UI-FORM-EMAIL-001',file:'dev/ui-form-email.yaml',split:'calibration',family:'project-ui-component-template-v3',category:'interaction-defect',hardFailure:false,html:browserFixtures.find(f=>f.file==='ui-form-email')!.bad,context:'在邮箱输入user@example.com后点击订阅，截图为提交后的页面。',steps:[{action:'fill',role:'textbox',name:'邮箱',value:'user@example.com'},click('订阅')]})
const workflows=[
 {taskId:'MW-CHECKBOXES-001',file:'dev/miniwob-checkboxes.yaml',family:'miniwob-checkboxes',good:externalPilotFixtures.good['index.html'],bad:externalPilotFixtures.badCases['ignores-extra-selection']['index.html'],context:'依次选中邮件通知、站内通知、营销消息，然后点击保存偏好。',steps:[{action:'check',role:'checkbox',name:'邮件通知'},{action:'check',role:'checkbox',name:'站内通知'},{action:'check',role:'checkbox',name:'营销消息'},click('保存偏好')]},
 ...miniwobExpansion.map(f=>({taskId:f.id,file:'dev/'+f.file+'.yaml',family:'miniwob-control-workflow-v1',good:f.good,bad:f.bad,context:{
 'MW-DATE-001':'将预约日期设为2027-02-28，然后点击确认预约。',
 'MW-AUTOCOMPLETE-001':'在目的地输入京，截图为候选列表出现后的页面。',
 'MW-SHIPPING-001':'从标准配送切换为加急配送，截图为切换后的金额。',
 'MW-FLIGHT-001':'以SH至BJ、2027-03-02查询，随后把排序方式切换为最短时长。'
 }[f.id]!,steps:({
 'MW-DATE-001':[fill('input[type=date]','2027-02-28'),click('确认预约')],
 'MW-AUTOCOMPLETE-001':[fill('input[role=combobox]','京')],
 'MW-SHIPPING-001':[select('配送方式','express')],
 'MW-FLIGHT-001':[fill('input[type=date]','2027-03-02'),click('查询航班'),select('排序方式','duration')]
 } as Record<string,Array<Record<string,unknown>>>)[f.id]!}))
]
const validation:CasePlan[]=workflows.flatMap(f=>{
 const base={taskId:f.taskId,file:f.file,split:'validation' as const,family:f.family}
 return [
 {...base,category:'obvious-good' as const,hardFailure:false,html:f.good,context:'首次加载，尚未操作。',steps:[]},
 {...base,category:'obvious-failure' as const,hardFailure:true,html:failure(f.taskId),context:'首次加载，尚未操作。',steps:[]},
 {...base,category:'boundary-quality' as const,hardFailure:false,html:boundary(f.good),context:'首次加载，尚未操作。',steps:[]},
 {...base,category:'interaction-defect' as const,hardFailure:false,html:f.bad,context:f.context,steps:f.steps}
 ]
})
export const calibrationCasePlans=[...calibration,...validation]
