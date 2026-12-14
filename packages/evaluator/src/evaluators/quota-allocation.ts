import {z} from 'zod'
import {frozenJsonEvaluator,natural,identifier,safeInteger,orderedId,uniqueIds,sumIntegers} from './frozen-json'
const schema=z.object({records:z.array(z.object({id:identifier,totalSlots:natural,teams:z.array(z.object({id:identifier,weight:natural})).min(1).max(1000)})).min(1).max(100)})
export function deriveQuotaAllocation(value:unknown){
 const source=schema.parse(value);uniqueIds(source.records)
 const records=source.records.map(r=>{uniqueIds(r.teams);const totalWeight=sumIntegers(r.teams.map(t=>t.weight));if(totalWeight===0)throw Error('No positive allocation weight');const denominator=BigInt(totalWeight),teams=r.teams.map(t=>{const numerator=BigInt(r.totalSlots)*BigInt(t.weight),baseSlots=safeInteger(numerator/denominator);return {id:t.id,baseSlots,remainderNumerator:safeInteger(numerator%denominator),allocatedSlots:baseSlots}}),remaining=r.totalSlots-sumIntegers(teams.map(t=>t.baseSlots)),rank=[...teams].sort((a,b)=>a.remainderNumerator===b.remainderNumerator?orderedId(a,b):a.remainderNumerator>b.remainderNumerator?-1:1);if(remaining<0||remaining>=teams.length)throw Error('Invalid largest remainder residual');for(let i=0;i<remaining;i++)rank[i]!.allocatedSlots++;return {id:r.id,totalWeight,teams:teams.sort(orderedId)}}).sort(orderedId)
 return {records,summary:{caseCount:records.length,totalRequestedSlots:sumIntegers(source.records.map(r=>r.totalSlots)),totalAllocatedSlots:sumIntegers(records.flatMap(r=>r.teams.map(t=>t.allocatedSlots)))}}
}
export const quotaAllocationEvaluator=frozenJsonEvaluator('quota-allocation-check','largest-remainder-integer-slots-v1',deriveQuotaAllocation)
