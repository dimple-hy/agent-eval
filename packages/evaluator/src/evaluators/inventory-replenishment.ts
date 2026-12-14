import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const integer=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s)
const sourceSchema=z.object({asOf:date,items:z.array(z.object({sku:z.string().min(1),dailyDemand:integer,leadDays:integer.max(3650),safetyDays:integer.max(3650),onHand:integer,reserved:integer,packSize:integer.refine(n=>n>0),minOrder:integer,unitCostCents:integer,incoming:z.array(z.object({id:z.string().min(1),eta:date,units:integer}))})).min(1)})
const paramsSchema=z.object({path:z.string().min(1),reference:z.string().min(1)})
const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Unsafe inventory arithmetic');return n}
export function deriveInventoryReplenishment(value:unknown){
 const data=sourceSchema.parse(value),skus=new Set<string>(),shipments=new Set<string>(),asOf=Date.parse(data.asOf)
 const records=data.items.map(item=>{
  if(skus.has(item.sku)||item.reserved>item.onHand)throw Error('Invalid stock identity or reservation');skus.add(item.sku)
  const deadline=asOf+item.leadDays*86400000,availableUnits=item.onHand-item.reserved,targetUnits=safe(item.dailyDemand*(item.leadDays+item.safetyDays))
  const incomingUnits=item.incoming.reduce((n,shipment)=>{if(shipments.has(shipment.id))throw Error('Duplicate shipment');shipments.add(shipment.id);const eta=Date.parse(shipment.eta);return eta>=asOf&&eta<=deadline?safe(n+shipment.units):n},0)
  const shortageUnits=Math.max(0,safe(targetUnits-safe(availableUnits+incomingUnits))),orderUnits=shortageUnits===0?0:safe(Math.ceil(Math.max(shortageUnits,item.minOrder)/item.packSize)*item.packSize),costCents=safe(orderUnits*item.unitCostCents)
  return {sku:item.sku,availableUnits,incomingUnits,targetUnits,shortageUnits,orderUnits,costCents}
 }).sort((a,b)=>a.sku<b.sku?-1:a.sku>b.sku?1:0)
 return {asOf:data.asOf,records,summary:{skuCount:records.length,orderSkuCount:records.filter(r=>r.orderUnits>0).length,totalOrderUnits:records.reduce((n,r)=>safe(n+r.orderUnits),0),totalCostCents:records.reduce((n,r)=>safe(n+r.costCents),0)}}
}
export const inventoryReplenishmentEvaluator:Evaluator={id:'inventory-replenishment-check',version:'1.0.0',async evaluate(input){
 const parsed=paramsSchema.safeParse(input.criterion?.params);if(!parsed.success)return skipped('库存补货参数无效')
 const {path,reference}=parsed.data,asset=input.task.attachments.find(a=>a.path===reference);if(!asset||!input.readArtifact)return skipped('缺少冻结库存输入或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('库存输入不可读')
 const hash=createHash('sha256').update(bytes).digest('hex');if(hash!==asset.sha256)return skipped('库存输入hash不符')
 let expected:ReturnType<typeof deriveInventoryReplenishment>;try{expected=deriveInventoryReplenishment(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结库存输入无效')}
 const result=(ok:boolean,details:unknown)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:hash,contract:'inventory-window-pack-minimum-v1',details}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,{error:'补货结果缺失'});if(output.text===undefined)return skipped('补货结果不可读')
 let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,{error:'结果不是有效JSON'})}
 return result(isDeepStrictEqual(actual,expected),{exactMatch:isDeepStrictEqual(actual,expected),expectedSkuCount:expected.records.length})
}}
