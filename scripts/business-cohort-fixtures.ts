// Independent hand-calculated outputs, evaluator-side only. Never attachments or Agent input.
export const prorationExpected={records:[
 {id:'P-A',cycleDays:30,remainingDays:15,unusedCreditCents:1500,newChargeCents:2250,netCents:750},
 {id:'P-B',cycleDays:29,remainingDays:15,unusedCreditCents:3000,newChargeCents:1500,netCents:-1500},
 {id:'P-C',cycleDays:31,remainingDays:0,unusedCreditCents:0,newChargeCents:0,netCents:0},
 {id:'P-D',cycleDays:2,remainingDays:1,unusedCreditCents:1,newChargeCents:1,netCents:0},
 {id:'P-E',cycleDays:31,remainingDays:31,unusedCreditCents:3000,newChargeCents:6000,netCents:3000},
 {id:'P-F',cycleDays:1,remainingDays:1,unusedCreditCents:500,newChargeCents:0,netCents:-500},
],summary:{recordCount:6,totalUnusedCreditCents:8001,totalNewChargeCents:9751,totalNetCents:1750,collectNowCents:3750,refundNowCents:2000}}
export const tieredExpected={records:[
 {id:'T-0',units:0,usageCostCents:0,discountCents:0,subtotalCents:50,taxCents:4,totalCents:54},
 {id:'T-100',units:100,usageCostCents:1000,discountCents:0,subtotalCents:1050,taxCents:79,totalCents:1129},
 {id:'T-101',units:101,usageCostCents:1008,discountCents:101,subtotalCents:957,taxCents:72,totalCents:1029},
 {id:'T-200',units:200,usageCostCents:1800,discountCents:0,subtotalCents:1850,taxCents:139,totalCents:1989},
 {id:'T-201',units:201,usageCostCents:1805,discountCents:903,subtotalCents:952,taxCents:71,totalCents:1023},
 {id:'T-350',units:350,usageCostCents:2550,discountCents:2550,subtotalCents:50,taxCents:4,totalCents:54},
],summary:{accountCount:6,totalUnits:952,totalUsageCostCents:8163,totalDiscountCents:3554,totalSubtotalCents:4909,totalTaxCents:369,totalCents:5278}}
export const quotaExpected={records:[
 {id:'Q-A',totalWeight:12,teams:[{id:'Alpha',baseSlots:7,remainderNumerator:1,allocatedSlots:7},{id:'Beta',baseSlots:4,remainderNumerator:3,allocatedSlots:4},{id:'Delta',baseSlots:0,remainderNumerator:0,allocatedSlots:0},{id:'Epsilon',baseSlots:2,remainderNumerator:10,allocatedSlots:3},{id:'Gamma',baseSlots:2,remainderNumerator:10,allocatedSlots:3}]},
 {id:'Q-B',totalWeight:3,teams:[{id:'A',baseSlots:0,remainderNumerator:0,allocatedSlots:0},{id:'B',baseSlots:0,remainderNumerator:0,allocatedSlots:0}]},
 {id:'Q-C',totalWeight:3,teams:[{id:'A',baseSlots:0,remainderNumerator:1,allocatedSlots:1},{id:'B',baseSlots:0,remainderNumerator:1,allocatedSlots:0},{id:'C',baseSlots:0,remainderNumerator:1,allocatedSlots:0}]},
 {id:'Q-D',totalWeight:2,teams:[{id:'A',baseSlots:2,remainderNumerator:1,allocatedSlots:3},{id:'B',baseSlots:2,remainderNumerator:1,allocatedSlots:2}]},
 {id:'Q-E',totalWeight:5,teams:[{id:'A',baseSlots:0,remainderNumerator:0,allocatedSlots:0},{id:'B',baseSlots:6,remainderNumerator:0,allocatedSlots:6},{id:'C',baseSlots:4,remainderNumerator:0,allocatedSlots:4}]},
 {id:'Q-F',totalWeight:9007199254740001,teams:[{id:'Large',baseSlots:99,remainderNumerator:9007199254739901,allocatedSlots:100},{id:'Small',baseSlots:0,remainderNumerator:100,allocatedSlots:0}]},
],summary:{caseCount:6,totalRequestedSlots:133,totalAllocatedSlots:133}}
export const slaExpected={records:[
 {id:'SLA-A',deadline:'2026-12-28T09:30:00Z'},
 {id:'SLA-B',deadline:'2026-12-28T09:30:00Z'},
 {id:'SLA-C',deadline:'2026-12-28T17:00:00Z'},
 {id:'SLA-D',deadline:'2026-12-29T09:01:00Z'},
 {id:'SLA-E',deadline:'2027-01-04T10:00:00Z'},
 {id:'SLA-F',deadline:'2026-12-25T10:00:00Z'},
 {id:'SLA-G',deadline:'2026-12-28T13:00:00Z'},
],summary:{caseCount:7,totalSlaMinutes:736,latestDeadline:'2027-01-04T10:00:00Z'}}
export const cohortExpected={proration:prorationExpected,tiered:tieredExpected,quota:quotaExpected,sla:slaExpected}
export type CohortKind=keyof typeof cohortExpected
export function cohortSamples(kind:CohortKind){
 const expected=cohortExpected[kind],cases:Array<{name:string;text:string;expected:'passed'|'failed'}>=[{name:'objective-good',text:JSON.stringify(expected),expected:'passed'}]
 const bad=(name:string,edit:(v:any)=>void)=>{const value=structuredClone(expected);edit(value);cases.push({name,text:JSON.stringify(value),expected:'failed'})}
 bad('wrong-later-record',v=>{if(kind==='proration')v.records[5].netCents=500;else if(kind==='tiered')v.records[5].totalCents=0;else if(kind==='quota')v.records[5].teams[1].allocatedSlots=1;else v.records[6].deadline='2026-12-28T13:01:00Z'})
 bad('wrong-field-type',v=>{if(kind==='proration')v.records[0].netCents='750';else if(kind==='tiered')v.records[0].totalCents='54';else if(kind==='quota')v.records[0].teams[0].baseSlots='7';else v.records[0].deadline=Date.parse(v.records[0].deadline)})
 bad('duplicate-same-count',v=>v.records[1]=v.records[0]);bad('missing-record',v=>v.records.pop());bad('wrong-summary',v=>{const key=Object.keys(v.summary)[0]!;v.summary[key]++});bad('extra-field',v=>v.unrequested='extra');bad('wrong-order',v=>v.records.reverse())
 if(kind==='proration'){bad('round-net-instead-of-components',v=>{v.records[3].netCents=1});bad('non-leap-february',v=>v.records[1].cycleDays=28);bad('end-date-charged',v=>v.records[2].remainingDays=1);bad('refund-as-zero',v=>v.records[1].netCents=0)}
 if(kind==='tiered'){bad('all-units-final-rate',v=>v.records[4].usageCostCents=1005);bad('floor-half-discount',v=>v.records[4].discountCents=902);bad('base-fee-discounted',v=>v.records[5].subtotalCents=0);bad('tax-before-discount',v=>v.records[2].taxCents=79)}
 if(kind==='quota'){bad('tie-goes-to-input-first',v=>{v.records[2].teams[0].allocatedSlots=0;v.records[2].teams[1].allocatedSlots=1});bad('rounded-not-largest-remainder',v=>v.records[0].teams[1].allocatedSlots=5);bad('zero-weight-given-slot',v=>v.records[4].teams[0].allocatedSlots=1);bad('unsafe-number-remainder',v=>v.records[5].teams[0].remainderNumerator--)}
 if(kind==='sla'){bad('holiday-counted',v=>v.records[0].deadline='2026-12-25T09:30:00Z');bad('closing-time-moved',v=>v.records[2].deadline='2026-12-29T09:00:00Z');bad('zero-duration-snapped',v=>v.records[5].deadline='2026-12-28T09:00:00Z');bad('cross-year-holiday-missed',v=>v.records[4].deadline='2027-01-01T10:00:00Z')}
 cases.push({name:'invalid-json',text:'{',expected:'failed'});return cases
}
