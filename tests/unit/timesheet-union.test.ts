import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveTimesheetUnion,timesheetUnionEvaluator} from '@octoagent-eval/evaluator'
import {timesheetExpected,timesheetSamples} from '../../scripts/timesheet-union-fixtures'
const source=JSON.parse(readFileSync(join(import.meta.dir,'../../benchmarks/assets/timesheet-union-v1.json'),'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function input(text=JSON.stringify(timesheetExpected)):EvaluatorInput{const ref=Buffer.from(JSON.stringify(source)),out=Buffer.from(text);return {task:{attachments:[{path:'source.json',sha256:hash(ref),size:ref.length}]} as EvaluatorInput['task'],trial:{id:'TEST'} as EvaluatorInput['trial'],trace:[],criterion:{key:'time',name:'time',evaluatorId:'timesheet-union-check',weight:1,isRequired:true,params:{path:'out.json',reference:'source.json'}},artifacts:[{id:'out',trialId:'TEST',path:'out.json',kind:'generated',phase:'final',isFinal:true,sha256:hash(out),size:out.length} as Artifact],readArtifact:async p=>p==='source.json'?ref:p==='out.json'?out:null}}
test('独立手算四员工并集/裁剪/交集及个人加班限额，输入顺序不影响结果',()=>{
 expect(deriveTimesheetUnion(source)).toEqual(timesheetExpected)
 const reversed=structuredClone(source);reversed.employees.reverse();reversed.shifts.reverse();reversed.breaks.reverse();expect(deriveTimesheetUnion(reversed)).toEqual(timesheetExpected)
})
test('半开窗口边界外班次不贡献工时，休息无工作交集不扣除',()=>{
 const clipped={...source,employees:[{id:'E',regularLimitMinutes:0,rateCentsPerMinute:1}],shifts:[{id:'s1',employeeId:'E',start:'2027-02-28T23:00:00Z',end:source.windowStart},{id:'s2',employeeId:'E',start:source.windowEnd,end:'2027-03-08T01:00:00Z'}],breaks:[{id:'b',employeeId:'E',start:'2027-03-01T01:00:00Z',end:'2027-03-01T02:00:00Z'}]}
 expect(deriveTimesheetUnion(clipped).records[0]).toEqual({employeeId:'E',workedMinutes:0,unpaidMinutes:0,paidMinutes:0,overtimeMinutes:0,payCents:0})
})
test('自洽但语义错误的工时/休息/加班与缺失类型错误均拒绝',async()=>{for(const sample of timesheetSamples())expect((await timesheetUnionEvaluator.evaluate(input(sample.text))).status).toBe(sample.expected)})
test('损坏参考不归咎Agent，缺输出失败，不可读输出缺证据',async()=>{
 const bad=input();bad.task.attachments[0]!.sha256='0'.repeat(64);expect((await timesheetUnionEvaluator.evaluate(bad)).status).toBe('skipped')
 const missing=input();missing.artifacts=[];expect((await timesheetUnionEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='out.json'?null:read(p);expect((await timesheetUnionEvaluator.evaluate(unreadable)).status).toBe('skipped')
})
test('未知/重复身份、非法窗口/时间区间和不安全金额作为参考问题',()=>{
 const changes:Array<(x:any)=>void>=[x=>x.employees.push(x.employees[0]),x=>x.shifts.push(x.shifts[0]),x=>x.breaks[0].employeeId='unknown',x=>x.windowEnd=x.windowStart,x=>x.shifts[0].end=x.shifts[0].start,x=>x.shifts[0].start='2027-02-29T01:00:00Z',x=>x.employees[2].rateCentsPerMinute=Number.MAX_SAFE_INTEGER]
 for(const change of changes){const value=structuredClone(source);change(value);expect(()=>deriveTimesheetUnion(value)).toThrow()}
})
