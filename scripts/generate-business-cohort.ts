// Creates four distinct synthetic business tasks once; never edits existing task versions or publishes.
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=resolve(import.meta.dir,'../benchmarks'),manifestFile=join(root,'PROVENANCE.json'),manifest=JSON.parse(readFileSync(manifestFile,'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
const prorate={records:[
 {id:'P-D',cycleStart:'2026-06-01',cycleEnd:'2026-06-03',effectiveDate:'2026-06-02',oldUnitPriceCents:1,newUnitPriceCents:2,quantity:1},
 {id:'P-A',cycleStart:'2026-11-01',cycleEnd:'2026-12-01',effectiveDate:'2026-11-16',oldUnitPriceCents:3000,newUnitPriceCents:4500,quantity:1},
 {id:'P-F',cycleStart:'2026-11-30',cycleEnd:'2026-12-01',effectiveDate:'2026-11-30',oldUnitPriceCents:500,newUnitPriceCents:0,quantity:1},
 {id:'P-B',cycleStart:'2024-02-01',cycleEnd:'2024-03-01',effectiveDate:'2024-02-15',oldUnitPriceCents:2900,newUnitPriceCents:1450,quantity:2},
 {id:'P-E',cycleStart:'2026-05-01',cycleEnd:'2026-06-01',effectiveDate:'2026-05-01',oldUnitPriceCents:1000,newUnitPriceCents:2000,quantity:3},
 {id:'P-C',cycleStart:'2026-12-01',cycleEnd:'2027-01-01',effectiveDate:'2027-01-01',oldUnitPriceCents:3100,newUnitPriceCents:6200,quantity:1},
]}
const tiered={baseFeeCents:50,taxBasisPoints:750,tiers:[{upToUnits:100,unitPriceCents:10},{upToUnits:200,unitPriceCents:8},{upToUnits:null,unitPriceCents:5}],records:[{id:'T-201',units:201,discountBasisPoints:5000},{id:'T-0',units:0,discountBasisPoints:0},{id:'T-350',units:350,discountBasisPoints:10000},{id:'T-101',units:101,discountBasisPoints:1000},{id:'T-100',units:100,discountBasisPoints:0},{id:'T-200',units:200,discountBasisPoints:0}]}
const quota={records:[
 {id:'Q-D',totalSlots:5,teams:[{id:'B',weight:1},{id:'A',weight:1}]},
 {id:'Q-F',totalSlots:100,teams:[{id:'Small',weight:1},{id:'Large',weight:9007199254740000}]},
 {id:'Q-A',totalSlots:17,teams:[{id:'Gamma',weight:2},{id:'Alpha',weight:5},{id:'Delta',weight:0},{id:'Epsilon',weight:2},{id:'Beta',weight:3}]},
 {id:'Q-C',totalSlots:1,teams:[{id:'B',weight:1},{id:'C',weight:1},{id:'A',weight:1}]},
 {id:'Q-B',totalSlots:0,teams:[{id:'A',weight:1},{id:'B',weight:2}]},
 {id:'Q-E',totalSlots:10,teams:[{id:'C',weight:2},{id:'B',weight:3},{id:'A',weight:0}]},
]}
const sla={workingWeekdays:[1,2,3,4,5],workStartMinute:540,workEndMinute:1020,holidays:['2026-12-25','2027-01-01'],records:[
 {id:'SLA-E',start:'2026-12-31T16:00:00Z',slaMinutes:120},
 {id:'SLA-C',start:'2026-12-28T08:00:00Z',slaMinutes:480},
 {id:'SLA-G',start:'2026-12-28T12:15:00Z',slaMinutes:45},
 {id:'SLA-F',start:'2026-12-25T10:00:00Z',slaMinutes:0},
 {id:'SLA-B',start:'2026-12-26T10:00:00Z',slaMinutes:30},
 {id:'SLA-A',start:'2026-12-24T16:30:00Z',slaMinutes:60},
 {id:'SLA-D',start:'2026-12-28T17:00:00Z',slaMinutes:1},
]}
const specs=[
 {id:'INSIGHT-PRORATE-001',name:'订阅周期按天补差与退费',module:'insight',key:'proration',filename:'insight-subscription-proration',asset:'subscription-proration-v1',capability:'calendar-day-proration',evaluator:'subscription-proration-check',input:prorate,prompt:`本题使用合成订阅政策，不代表任何真实服务收费规则。每条记录是独立变更，不能将不同记录串成连续变更。
cycleStart包含、cycleEnd不包含，按UTC日历天计算cycleDays；remainingDays=cycleEnd-effectiveDate，effectiveDate可等于周期末日，此时剩余0天。闰年按实际日历，不一律按30天或365天。
unusedCreditCents=oldUnitPriceCents*quantity*remainingDays/cycleDays，newChargeCents用newUnitPriceCents同式计算；两个分量分别四舍五入到整数分，恰好半分向上，再用newChargeCents-unusedCreditCents得到可负的netCents。不得先将净额四舍五入。无额外税费。
按id升序输出每条记录，字段恰好为id,cycleDays,remainingDays,unusedCreditCents,newChargeCents,netCents。summary包含recordCount,totalUnusedCreditCents,totalNewChargeCents,totalNetCents（分别求和），collectNowCents为正net之和、refundNowCents为负net绝对值之和。
输出对象格式为{"records":[{"id":"原ID","cycleDays":0,"remainingDays":0,"unusedCreditCents":0,"newChargeCents":0,"netCents":0}],"summary":{"recordCount":0,"totalUnusedCreditCents":0,"totalNewChargeCents":0,"totalNetCents":0,"collectNowCents":0,"refundNowCents":0}}。`},
 {id:'INSIGHT-TIERED-BILLING-001',name:'累进阶梯用量计费与折扣税序',module:'insight',key:'tiered',filename:'insight-tiered-billing',asset:'tiered-billing-v1',capability:'marginal-tier-billing',evaluator:'tiered-billing-check',input:tiered,prompt:`本题使用合成计费政策，不代表真实服务价格或税务规则。tiers是累进边际区间：第一档从第1单位至upToUnits（包含）；后档仅对超过前界至本档上界的单位计价，最后null表示无上界。不能把全部用量套最后一档单价。
usageCostCents为各档数量乘单价之和。discountCents=usageCostCents*discountBasisPoints/10000，四舍五入到整数分，恰好半分向上。基础费baseFeeCents不享折扣，0用量也收基础费。
subtotalCents=baseFeeCents+usageCostCents-discountCents；taxCents=subtotalCents*taxBasisPoints/10000，独立四舍五入半分向上；totalCents=subtotalCents+taxCents。先折扣再税，不能对汇总值一次舍入替代逐账户处理。
records按id升序，恰好含id,units,usageCostCents,discountCents,subtotalCents,taxCents,totalCents。summary的accountCount为账户数，其余字段totalUnits,totalUsageCostCents,totalDiscountCents,totalSubtotalCents,totalTaxCents,totalCents均为对应逐账户字段之和。
输出恰好为{"records":[{"id":"原ID","units":0,"usageCostCents":0,"discountCents":0,"subtotalCents":0,"taxCents":0,"totalCents":0}],"summary":{"accountCount":0,"totalUnits":0,"totalUsageCostCents":0,"totalDiscountCents":0,"totalSubtotalCents":0,"totalTaxCents":0,"totalCents":0}}。`},
 {id:'MAKE-QUOTA-001',name:'按权重最大余数分配整数配额',module:'make',key:'quota',filename:'make-quota-allocation',asset:'quota-allocation-v1',capability:'largest-remainder-allocation',evaluator:'quota-allocation-check',input:quota,prompt:`每个案例独立分配totalSlots个不可拆分配额。totalWeight为所有teams权重之和（保证大于0），零权重团队也必须输出。
对每团队，用整数精确计算numerator=totalSlots*weight，baseSlots为numerator/totalWeight向下取整，remainderNumerator为该除法余数。中间乘法可能超过JavaScript安全整数，不能用浮点近似余数。
先分配baseSlots；剩余totalSlots-sum(baseSlots)个配额按remainderNumerator降序每团队最多再分1个，余数相同按团队id Unicode升序打破平局，与输入顺序无关。不得分别四舍五入，也不得向零权重团队额外分配。
每案例输出id,totalWeight,teams；teams按id升序，字段恰好id,baseSlots,remainderNumerator,allocatedSlots（最终分配）。records按案例id升序。summary的caseCount为案例数、totalRequestedSlots为所有totalSlots之和、totalAllocatedSlots为所有团队最终配额之和，二者必须相等。
格式为{"records":[{"id":"案例ID","totalWeight":0,"teams":[{"id":"团队ID","baseSlots":0,"remainderNumerator":0,"allocatedSlots":0}]}],"summary":{"caseCount":0,"totalRequestedSlots":0,"totalAllocatedSlots":0}}。`},
 {id:'MAKE-SLA-001',name:'UTC工作日历下的SLA截止时间',module:'make',key:'sla',filename:'make-business-sla',asset:'business-sla-v1',capability:'business-calendar-deadline',evaluator:'business-sla-check',input:sla,prompt:`仅使用附件给出的合成UTC工作日历，不推断任何地区的节假日或时区规则。workingWeekdays采用UTC星期编号0=周日、1=周一至6=周六；holidays列出的日期整天停工。每天工作区间从workStartMinute到workEndMinute，单位为UTC零点起分钟，左闭右开。
从每条start开始累计slaMinutes个工作分钟，非工作日、假期及工作时段外不消耗额度。开工前移至当天开工；闭工时刻或之后移到下一个可工作日开工。若恰好在闭工时完成，deadline保留该闭工时刻，不再推到下一天。slaMinutes=0时立即到期，deadline原样等于start，即使其落在非工作时段。
输出records按id升序，每条恰好id,deadline。deadline使用精确UTC格式YYYY-MM-DDTHH:mm:00Z，不加毫秒或本地偏移。summary含caseCount、totalSlaMinutes（输入时长和）、latestDeadline（所有deadline中最晚者）。
格式为{"records":[{"id":"原ID","deadline":"YYYY-MM-DDTHH:mm:00Z"}],"summary":{"caseCount":0,"totalSlaMinutes":0,"latestDeadline":"YYYY-MM-DDTHH:mm:00Z"}}。`},
]
for(const s of specs){assert(!manifest.entries.some((e:any)=>e.taskId===s.id));assert(!existsSync(join(root,'dev',s.filename+'.yaml')));assert(!existsSync(join(root,'assets',s.asset+'.json')))}
for(const s of specs){const asset='assets/'+s.asset+'.json',definition='dev/'+s.filename+'.yaml';writeFileSync(join(root,asset),JSON.stringify(s.input,null,2)+'\n');const task={id:s.id,name:s.name,version:1,module:s.module,difficulty:'L3',critical:true,coverage:{primary_capability:s.capability,framework:'none',language:'json',family:'internal-'+s.asset,source_id:'internal-'+s.asset},input:{prompt:'根据'+asset+'交付analysis/result.json。\n'+s.prompt+'\n所有最终数值用JSON整数，不用字符串；全部字段与顺序须遵循上述契约，不增加其他字段。',attachments:[asset]},execution:{mode:'api',repeat:1,timeout_seconds:180,max_infra_retries:0,interaction:'single-turn'},budget:{tokens:100000,target_duration_seconds:180},expected:{artifact_type:'json',entry_file:'analysis/result.json',required_outputs:['analysis/result.json']},evaluators:[{key:s.key,evaluator_id:s.evaluator,params:{path:'analysis/result.json',reference:asset},weight:1,is_required:true,metric_id:'Q02'}],scoring:{profile:'default-v1',pass_score:70,evidence_coverage_required:true}};writeFileSync(join(root,definition),JSON.stringify(task,null,2)+'\n');manifest.entries.push({taskId:s.id,version:1,definition,definitionSha256:hash(readFileSync(join(root,definition))),asset,sha256:hash(readFileSync(join(root,asset))),recordCount:s.input.records.length,classification:'project-authored-synthetic',author:'Codex AI, user-delegated',upstream:null,generator:'scripts/generate-business-cohort.ts',family:task.coverage.family,publicationStatus:'draft',businessReviewer:null,containsRealEmployeeData:false,licenseReview:'Internal synthetic inputs and explicit fictional policies; no external copied content or distribution license asserted',limitations:['One independent business family, not a new external benchmark source','Hand-calculated fixtures and actual Agent results are recorded separately','No publication or real experiment claimed by definition generation']})}
writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n');console.log('Created four distinct internal task IDs; no publication')
