import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveInventoryReplenishment,inventoryReplenishmentEvaluator} from '@octoagent-eval/evaluator'
import {inventoryExpected,inventorySamples} from '../../scripts/inventory-replenishment-fixtures'
const source=JSON.parse(readFileSync(join(import.meta.dir,'../../benchmarks/assets/inventory-replenishment-v1.json'),'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function input(text=JSON.stringify(inventoryExpected)):EvaluatorInput{const ref=Buffer.from(JSON.stringify(source)),out=Buffer.from(text);return {task:{attachments:[{path:'source.json',sha256:hash(ref),size:ref.length}]} as EvaluatorInput['task'],trial:{id:'TEST'} as EvaluatorInput['trial'],criterion:{key:'stock',name:'stock',evaluatorId:'inventory-replenishment-check',weight:1,isRequired:true,params:{path:'out.json',reference:'source.json'}},trace:[],artifacts:[{id:'out',trialId:'TEST',path:'out.json',kind:'generated',phase:'final',isFinal:true,sha256:hash(out),size:out.length} as Artifact],readArtifact:async p=>p==='source.json'?ref:p==='out.json'?out:null}}
test('手算六SKU包括跨月截止日、lead0、预留、零需求、整包和最低起订',()=>expect(deriveInventoryReplenishment(source)).toEqual(inventoryExpected))
test('自洽但口径错误的补货结果也必须失败',async()=>{for(const sample of inventorySamples())expect((await inventoryReplenishmentEvaluator.evaluate(input(sample.text))).status).toBe(sample.expected)})
test('输入缺损保持缺证据，缺输出失败，不可读输出待核实',async()=>{
 const bad=input();bad.task.attachments[0]!.sha256='0'.repeat(64);expect((await inventoryReplenishmentEvaluator.evaluate(bad)).status).toBe('skipped')
 const missing=input();missing.artifacts=[];expect((await inventoryReplenishmentEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='out.json'?null:read(p);expect((await inventoryReplenishmentEvaluator.evaluate(unreadable)).status).toBe('skipped')
})
test('重复SKU/到货ID、非法日期/预留/整包和不安全算术不推导答案',()=>{
 const changes:Array<(x:any)=>void>=[x=>x.items.push(x.items[0]),x=>x.items[1].incoming.push(x.items[1].incoming[0]),x=>x.asOf='2027-02-29',x=>x.items[0].reserved=1,x=>x.items[0].packSize=0,x=>x.items[0].dailyDemand=Number.MAX_SAFE_INTEGER,x=>{x.items[0].minOrder=Number.MAX_SAFE_INTEGER;x.items[0].unitCostCents=2}]
 for(const change of changes){const copy=structuredClone(source);change(copy);expect(()=>deriveInventoryReplenishment(copy)).toThrow()}
})
