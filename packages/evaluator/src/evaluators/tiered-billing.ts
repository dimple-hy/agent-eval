import {z} from 'zod'
import {frozenJsonEvaluator,natural,identifier,safeInteger,halfUp,orderedId,uniqueIds,sumIntegers} from './frozen-json'
const basisPoints=natural.max(10000)
const schema=z.object({baseFeeCents:natural,taxBasisPoints:basisPoints,tiers:z.array(z.object({upToUnits:natural.nullable(),unitPriceCents:natural})).min(1).max(20),records:z.array(z.object({id:identifier,units:natural,discountBasisPoints:basisPoints})).min(1).max(100)})
export function deriveTieredBilling(value:unknown){
 const source=schema.parse(value);uniqueIds(source.records);let last=0;for(let i=0;i<source.tiers.length;i++){const tier=source.tiers[i]!;if(tier.upToUnits===null){if(i!==source.tiers.length-1)throw Error('Unbounded tier must be last')}else{if(tier.upToUnits<=last||i===source.tiers.length-1)throw Error('Tier bounds must increase and end unbounded');last=tier.upToUnits}}
 const records=source.records.map(r=>{let lower=0,cost=0n;for(const tier of source.tiers){const units=Math.max(0,Math.min(r.units,tier.upToUnits??r.units)-lower);cost+=BigInt(units)*BigInt(tier.unitPriceCents);if(tier.upToUnits!==null)lower=tier.upToUnits}
 const usageCostCents=safeInteger(cost),discountCents=safeInteger(halfUp(cost*BigInt(r.discountBasisPoints),10000n)),subtotalCents=safeInteger(BigInt(source.baseFeeCents)+cost-BigInt(discountCents)),taxCents=safeInteger(halfUp(BigInt(subtotalCents)*BigInt(source.taxBasisPoints),10000n)),totalCents=safeInteger(BigInt(subtotalCents)+BigInt(taxCents));return {id:r.id,units:r.units,usageCostCents,discountCents,subtotalCents,taxCents,totalCents}}).sort(orderedId)
 return {records,summary:{accountCount:records.length,totalUnits:sumIntegers(records.map(r=>r.units)),totalUsageCostCents:sumIntegers(records.map(r=>r.usageCostCents)),totalDiscountCents:sumIntegers(records.map(r=>r.discountCents)),totalSubtotalCents:sumIntegers(records.map(r=>r.subtotalCents)),totalTaxCents:sumIntegers(records.map(r=>r.taxCents)),totalCents:sumIntegers(records.map(r=>r.totalCents))}}
}
export const tieredBillingEvaluator=frozenJsonEvaluator('tiered-billing-check','marginal-tiers-discount-before-tax-v1',deriveTieredBilling)
