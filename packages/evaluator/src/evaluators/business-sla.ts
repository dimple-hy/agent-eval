import {z} from 'zod'
import {frozenJsonEvaluator,natural,identifier,dateOnly,orderedId,uniqueIds,sumIntegers} from './frozen-json'
const timestamp=z.string().regex(/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().replace('.000Z','Z')===s)
const schema=z.object({workingWeekdays:z.array(natural.max(6)).min(1).max(7),workStartMinute:natural.max(1439),workEndMinute:natural.max(1440),holidays:z.array(dateOnly).max(1000),records:z.array(z.object({id:identifier,start:timestamp,slaMinutes:natural.max(100000)})).min(1).max(100)})
export function deriveBusinessSla(value:unknown){
 const source=schema.parse(value);uniqueIds(source.records);if(source.workEndMinute-source.workStartMinute<60||new Set(source.workingWeekdays).size!==source.workingWeekdays.length||new Set(source.holidays).size!==source.holidays.length)throw Error('Invalid finite business calendar');const weekdays=new Set(source.workingWeekdays),holidays=new Set(source.holidays)
 const records=source.records.map(r=>{let time=Date.parse(r.start),remaining=r.slaMinutes,iterations=0;while(remaining>0){if(++iterations>20000)throw Error('Calendar search exhausted');const day=Math.floor(time/86400000)*86400000,dayDate=new Date(day),date=dayDate.toISOString().slice(0,10),open=day+source.workStartMinute*60000,close=day+source.workEndMinute*60000;if(!weekdays.has(dayDate.getUTCDay())||holidays.has(date)||time>=close){time=day+86400000;continue}if(time<open)time=open;const capacity=(close-time)/60000;if(remaining<=capacity){time+=remaining*60000;remaining=0}else{remaining-=capacity;time=day+86400000}}
 const deadline=new Date(time).toISOString().replace('.000Z','Z');return {id:r.id,deadline}}).sort(orderedId)
 return {records,summary:{caseCount:records.length,totalSlaMinutes:sumIntegers(source.records.map(r=>r.slaMinutes)),latestDeadline:records.map(r=>r.deadline).sort().at(-1)!}}
}
export const businessSlaEvaluator=frozenJsonEvaluator('business-sla-check','utc-business-calendar-consumption-v1',deriveBusinessSla)
