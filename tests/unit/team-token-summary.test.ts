import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveTeamTokenSummary,tokenGrowthBasisPoints,teamTokenSummaryEvaluator} from '@octoagent-eval/evaluator'
import {teamTokenExpected,teamTokenSamples} from '../../scripts/team-token-summary-fixtures'
const source=JSON.parse(readFileSync(resolve(import.meta.dir,'../../benchmarks/assets/team-token-summary-v2.json'),'utf8')),sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function input(text=JSON.stringify(teamTokenExpected)):EvaluatorInput{const ref=Buffer.from(JSON.stringify(source)),bytes=Buffer.from(text);return {task:{attachments:[{path:'input.json',sha256:sha(ref),size:ref.length}]} as any,trial:{id:'TEST'} as any,criterion:{params:{reference:'input.json',path:'output.json'},metricId:'Q02'} as any,trace:[],artifacts:[{path:'output.json',isFinal:true,kind:'generated',sha256:sha(bytes),size:bytes.length} as any],readArtifact:async p=>p==='input.json'?ref:p==='output.json'?bytes:null}}
test('手算七团队：乱序跨月、零基数、消失团队、零用量人数、并列排名与公司汇总',()=>expect(deriveTeamTokenSummary(source)).toEqual(teamTokenExpected))
test('精确半数正负远离0、零基数null且超安全整数拒绝',()=>{expect(tokenGrowthBasisPoints(20001,20000)).toBe(1);expect(tokenGrowthBasisPoints(19999,20000)).toBe(-1);expect(tokenGrowthBasisPoints(1,3)).toBe(-6667);expect(tokenGrowthBasisPoints(0,0)).toBe(null);expect(()=>tokenGrowthBasisPoints(Number.MAX_SAFE_INTEGER,1)).toThrow()})
test('全部记录、身份、类型、排名、零基数和额外字段严格核对',async()=>{for(const s of teamTokenSamples())expect((await teamTokenSummaryEvaluator.evaluate(input(s.text))).status).toBe(s.expected)})
test('人员跨月换组按当月归属，人数不因总量0遗漏',()=>{const r=deriveTeamTokenSummary({previousMonth:'2026-10',currentMonth:'2026-11',records:[{id:'A',team:'OLD',month:'2026-10',tokens:0},{id:'A',team:'NEW',month:'2026-11',tokens:0}]});expect(r.summary.previousEmployees).toBe(1);expect(r.summary.currentEmployees).toBe(1);expect(r.records.map(r=>[r.team,r.previousEmployees,r.currentEmployees])).toEqual([['NEW',0,1],['OLD',1,0]])})
test('缺参考/错误hash/重复员工月份/范围外月份/溢出为缺证据，缺产物为失败',async()=>{
 const wrong=input();wrong.task.attachments[0]!.sha256='0'.repeat(64);expect((await teamTokenSummaryEvaluator.evaluate(wrong)).status).toBe('skipped')
 const missing=input();missing.artifacts=[];expect((await teamTokenSummaryEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='output.json'?null:read(p);expect((await teamTokenSummaryEvaluator.evaluate(unreadable)).status).toBe('skipped')
 for(const mutate of [(v:any)=>v.records.push(v.records[0]),(v:any)=>v.records[0].month='2025-01',(v:any)=>v.currentMonth=v.previousMonth,(v:any)=>v.records[0].tokens=-1,(v:any)=>{v.records[0].tokens=Number.MAX_SAFE_INTEGER;v.records[0].team='ALPHA'}]){const copy=structuredClone(source);mutate(copy);expect(()=>deriveTeamTokenSummary(copy)).toThrow()}
})
