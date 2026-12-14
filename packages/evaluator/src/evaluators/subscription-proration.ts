import {z} from 'zod'
import {frozenJsonEvaluator,natural,identifier,dateOnly,safeInteger,halfUp,orderedId,uniqueIds,sumIntegers} from './frozen-json'
const schema=z.object({records:z.array(z.object({id:identifier,cycleStart:dateOnly,cycleEnd:dateOnly,effectiveDate:dateOnly,oldUnitPriceCents:natural,newUnitPriceCents:natural,quantity:natural.refine(v=>v>0)})).min(1).max(100)})
export function deriveSubscriptionProration(value:unknown){
 const source=schema.parse(value);uniqueIds(source.records)
 const records=source.records.map(r=>{const start=Date.parse(r.cycleStart+'T00:00:00Z'),end=Date.parse(r.cycleEnd+'T00:00:00Z'),effective=Date.parse(r.effectiveDate+'T00:00:00Z'),cycleDays=(end-start)/86400000,remainingDays=(end-effective)/86400000;if(!Number.isInteger(cycleDays)||cycleDays<=0||cycleDays>3660||effective<start||effective>end)throw Error('Invalid subscription dates')
 const unusedCreditCents=safeInteger(halfUp(BigInt(r.oldUnitPriceCents)*BigInt(r.quantity)*BigInt(remainingDays),BigInt(cycleDays))),newChargeCents=safeInteger(halfUp(BigInt(r.newUnitPriceCents)*BigInt(r.quantity)*BigInt(remainingDays),BigInt(cycleDays))),netCents=safeInteger(BigInt(newChargeCents)-BigInt(unusedCreditCents));return {id:r.id,cycleDays,remainingDays,unusedCreditCents,newChargeCents,netCents}}).sort(orderedId)
 return {records,summary:{recordCount:records.length,totalUnusedCreditCents:sumIntegers(records.map(r=>r.unusedCreditCents)),totalNewChargeCents:sumIntegers(records.map(r=>r.newChargeCents)),totalNetCents:sumIntegers(records.map(r=>r.netCents)),collectNowCents:sumIntegers(records.map(r=>Math.max(0,r.netCents))),refundNowCents:sumIntegers(records.map(r=>Math.max(0,-r.netCents)))}}
}
export const subscriptionProrationEvaluator=frozenJsonEvaluator('subscription-proration-check','independent-calendar-day-proration-v1',deriveSubscriptionProration)
