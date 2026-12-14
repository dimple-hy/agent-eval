import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const sourceSchema=z.object({tasks:z.array(z.object({id:z.string().min(1),durationMinutes:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),dependsOn:z.array(z.string().min(1))})).min(1)})
const paramsSchema=z.object({path:z.string().min(1),reference:z.string().min(1)})
const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Unsafe schedule arithmetic');return n}
export function deriveDependencySchedule(value:unknown){
 const {tasks}=sourceSchema.parse(value),byId=new Map(tasks.map(t=>[t.id,t])),successors=new Map(tasks.map(t=>[t.id,[] as string[]])),remaining=new Map<string,number>()
 if(byId.size!==tasks.length)throw Error('Duplicate task')
 for(const t of tasks){if(new Set(t.dependsOn).size!==t.dependsOn.length)throw Error('Duplicate dependency');remaining.set(t.id,t.dependsOn.length);for(const id of t.dependsOn){if(!byId.has(id))throw Error('Unknown dependency');successors.get(id)!.push(t.id)}}
 const ready=tasks.filter(t=>!t.dependsOn.length).map(t=>t.id),order:string[]=[],early=new Map<string,{start:number;finish:number}>()
 for(let cursor=0;cursor<ready.length;cursor++){const id=ready[cursor]!,t=byId.get(id)!,start=t.dependsOn.reduce((n,d)=>Math.max(n,early.get(d)!.finish),0);early.set(id,{start,finish:safe(start+t.durationMinutes)});order.push(id);for(const s of successors.get(id)!){const n=remaining.get(s)!-1;remaining.set(s,n);if(n===0)ready.push(s)}}
 if(order.length!==tasks.length)throw Error('Cyclic dependency')
 const projectDurationMinutes=[...early.values()].reduce((n,t)=>Math.max(n,t.finish),0),late=new Map<string,{start:number;finish:number}>()
 for(const id of [...order].reverse()){const next=successors.get(id)!,finish=next.reduce((n,s)=>Math.min(n,late.get(s)!.start),projectDurationMinutes);late.set(id,{start:safe(finish-byId.get(id)!.durationMinutes),finish})}
 const records=tasks.map(t=>({taskId:t.id,earliestStart:early.get(t.id)!.start,earliestFinish:early.get(t.id)!.finish,latestStart:late.get(t.id)!.start,latestFinish:late.get(t.id)!.finish,totalFloat:safe(late.get(t.id)!.start-early.get(t.id)!.start)})).sort((a,b)=>a.taskId<b.taskId?-1:a.taskId>b.taskId?1:0)
 return {projectDurationMinutes,records,criticalTaskIds:records.filter(t=>t.totalFloat===0).map(t=>t.taskId)}
}
export const dependencyScheduleEvaluator:Evaluator={id:'dependency-schedule-check',version:'1.0.0',async evaluate(input){
 const parsed=paramsSchema.safeParse(input.criterion?.params);if(!parsed.success)return skipped('依赖规划参数无效')
 const {path,reference}=parsed.data,asset=input.task.attachments.find(a=>a.path===reference);if(!asset||!input.readArtifact)return skipped('缺少冻结依赖参考或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('依赖参考不可读');const hash=createHash('sha256').update(bytes).digest('hex');if(hash!==asset.sha256)return skipped('依赖输入hash不符')
 let expected:ReturnType<typeof deriveDependencySchedule>;try{expected=deriveDependencySchedule(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结依赖输入无效')}
 const result=(ok:boolean,details:unknown)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:hash,contract:'unlimited-resource-cpm-v1',details}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,{error:'规划结果缺失'});if(output.text===undefined)return skipped('规划结果不可读');let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,{error:'结果不是有效JSON'})}
 const exactMatch=isDeepStrictEqual(actual,expected);return result(exactMatch,{exactMatch,expectedTaskCount:expected.records.length})
}}
