import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveDependencySchedule,dependencyScheduleEvaluator} from '@octoagent-eval/evaluator'
import {scheduleExpected,scheduleSamples} from '../../scripts/dependency-schedule-fixtures'
const source=JSON.parse(readFileSync(join(import.meta.dir,'../../benchmarks/assets/dependency-schedule-v1.json'),'utf8')),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
function input(text=JSON.stringify(scheduleExpected)):EvaluatorInput{const ref=Buffer.from(JSON.stringify(source)),out=Buffer.from(text);return {task:{attachments:[{path:'source.json',sha256:hash(ref),size:ref.length}]} as EvaluatorInput['task'],trial:{id:'TEST'} as EvaluatorInput['trial'],trace:[],criterion:{key:'schedule',name:'schedule',evaluatorId:'dependency-schedule-check',weight:1,isRequired:true,params:{path:'out.json',reference:'source.json'}},artifacts:[{id:'out',trialId:'TEST',path:'out.json',kind:'generated',phase:'final',isFinal:true,sha256:hash(out),size:out.length} as Artifact],readArtifact:async p=>p==='source.json'?ref:p==='out.json'?out:null}}
test('手算多关键路径/多终点/零时长，打乱输入不影响结果',()=>{
 expect(deriveDependencySchedule(source)).toEqual(scheduleExpected)
 const reversed=structuredClone(source);reversed.tasks.reverse();for(const t of reversed.tasks)t.dependsOn.reverse();expect(deriveDependencySchedule(reversed)).toEqual(scheduleExpected)
})
test('非关键前置任务松弛取所有后继最小值，依赖完成取最大值',()=>{
 const result=deriveDependencySchedule({tasks:[{id:'a',durationMinutes:1,dependsOn:[]},{id:'b',durationMinutes:4,dependsOn:[]},{id:'c',durationMinutes:2,dependsOn:['a','b']}]})
 expect(result.projectDurationMinutes).toBe(6);expect(result.records[0]).toEqual({taskId:'a',earliestStart:0,earliestFinish:1,latestStart:3,latestFinish:4,totalFloat:3});expect(result.criticalTaskIds).toEqual(['b','c'])
})
test('语义缺陷、排序、额外字段与类型错误拒绝',async()=>{for(const sample of scheduleSamples())expect((await dependencyScheduleEvaluator.evaluate(input(sample.text))).status).toBe(sample.expected)})
test('损坏参考缺证据，缺产物失败，不可读缺证据',async()=>{
 const bad=input();bad.task.attachments[0]!.sha256='0'.repeat(64);expect((await dependencyScheduleEvaluator.evaluate(bad)).status).toBe('skipped')
 const missing=input();missing.artifacts=[];expect((await dependencyScheduleEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='out.json'?null:read(p);expect((await dependencyScheduleEvaluator.evaluate(unreadable)).status).toBe('skipped')
})
test('循环/未知/重复依赖/重复身份/负数/溢出拒绝为参考问题',()=>{
 const changes:Array<(x:any)=>void>=[x=>x.tasks.push(x.tasks[0]),x=>x.tasks[0].dependsOn.push('unknown'),x=>x.tasks[0].dependsOn.push('C'),x=>x.tasks[0].dependsOn.push('F'),x=>x.tasks[4].dependsOn=['C'],x=>x.tasks[0].durationMinutes=-1,x=>x.tasks[4].durationMinutes=Number.MAX_SAFE_INTEGER]
 for(const change of changes){const value=structuredClone(source);change(value);expect(()=>deriveDependencySchedule(value)).toThrow()}
 expect(deriveDependencySchedule({tasks:[{id:'zero',durationMinutes:0,dependsOn:[]}]})).toEqual({projectDurationMinutes:0,records:[{taskId:'zero',earliestStart:0,earliestFinish:0,latestStart:0,latestFinish:0,totalFloat:0}],criticalTaskIds:['zero']})
})
