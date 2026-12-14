// Independent hand calculation; never supplied as an Agent attachment.
export const inventoryExpected={asOf:'2027-02-26',records:[
 {sku:'SKU-A',availableUnits:10,incomingUnits:4,targetUnits:25,shortageUnits:11,orderUnits:12,costCents:2388},
 {sku:'SKU-B',availableUnits:6,incomingUnits:0,targetUnits:6,shortageUnits:0,orderUnits:0,costCents:0},
 {sku:'SKU-C',availableUnits:0,incomingUnits:0,targetUnits:0,shortageUnits:0,orderUnits:0,costCents:0},
 {sku:'SKU-D',availableUnits:0,incomingUnits:0,targetUnits:1,shortageUnits:1,orderUnits:12,costCents:1212},
 {sku:'SKU-E',availableUnits:0,incomingUnits:2,targetUnits:6,shortageUnits:4,orderUnits:4,costCents:396},
 {sku:'SKU-F',availableUnits:3,incomingUnits:5,targetUnits:8,shortageUnits:0,orderUnits:0,costCents:0},
],summary:{skuCount:6,orderSkuCount:3,totalOrderUnits:28,totalCostCents:3996}}
export function inventorySamples(){
 const samples:Array<{name:string;text:string;expected:'passed'|'failed'}>=[{name:'objective-good',text:JSON.stringify(inventoryExpected),expected:'passed'}]
 const mutations:Record<string,(x:any)=>void>={
  ignores_reserved:x=>{x.records[0].availableUnits=12;x.records[0].shortageUnits=9},
  excludes_deadline_receipt:x=>{Object.assign(x.records[0],{incomingUnits:0,shortageUnits:15,orderUnits:18,costCents:3582});Object.assign(x.summary,{totalOrderUnits:34,totalCostCents:5190})},
  includes_late_receipt:x=>{Object.assign(x.records[0],{incomingUnits:104,shortageUnits:0,orderUnits:0,costCents:0});Object.assign(x.summary,{orderSkuCount:2,totalOrderUnits:16,totalCostCents:1608})},
  includes_expired_receipt:x=>{Object.assign(x.records[0],{incomingUnits:24,shortageUnits:0,orderUnits:0,costCents:0});Object.assign(x.summary,{orderSkuCount:2,totalOrderUnits:16,totalCostCents:1608})},
  minimum_not_rounded:x=>{Object.assign(x.records[3],{orderUnits:10,costCents:1010});Object.assign(x.summary,{totalOrderUnits:26,totalCostCents:3794})},
  minimum_ignored:x=>{Object.assign(x.records[3],{orderUnits:4,costCents:404});Object.assign(x.summary,{totalOrderUnits:20,totalCostCents:3188})},
  minimum_without_shortage:x=>{Object.assign(x.records[1],{orderUnits:12,costCents:3000});Object.assign(x.summary,{orderSkuCount:4,totalOrderUnits:40,totalCostCents:6996})},
  lead_zero_tomorrow:x=>{Object.assign(x.records[4],{incomingUnits:102,shortageUnits:0,orderUnits:0,costCents:0});Object.assign(x.summary,{orderSkuCount:2,totalOrderUnits:24,totalCostCents:3600})},
  numeric_string:x=>x.records[0].orderUnits='12',
  missing_zero_demand:x=>{x.records.splice(2,1);x.summary.skuCount=5},
  reverse_order:x=>x.records.reverse(),
  wrong_summary:x=>x.summary.totalCostCents=3997,
 }
 for(const [name,change] of Object.entries(mutations)){const data=structuredClone(inventoryExpected);change(data);samples.push({name,text:JSON.stringify(data),expected:'failed'})}
 samples.push({name:'invalid_json',text:'{not JSON',expected:'failed'})
 return samples
}
