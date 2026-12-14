import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'
const integer=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const timestamp=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace('Z','.000Z'))
const interval=z.object({id:z.string().min(1),employeeId:z.string().min(1),start:timestamp,end:timestamp})
const sourceSchema=z.object({windowStart:timestamp,windowEnd:timestamp,employees:z.array(z.object({id:z.string().min(1),regularLimitMinutes:integer,rateCentsPerMinute:integer})).min(1),shifts:z.array(interval),breaks:z.array(interval)})
const paramsSchema=z.object({path:z.string().min(1),reference:z.string().min(1)})
const safe=(n:number)=>{if(!Number.isSafeInteger(n))throw Error('Unsafe timesheet arithmetic');return n}
type Range=[number,number]
function union(ranges:Range[]):Range[]{const result:Range[]=[];for(const range of ranges.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){const last=result.at(-1);if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else result.push([...range])}return result}
export function deriveTimesheetUnion(value:unknown){
 const source=sourceSchema.parse(value),left=Date.parse(source.windowStart),right=Date.parse(source.windowEnd),employees=new Set<string>(),eventIds=new Set<string>()
 if(right<=left)throw Error('Invalid reporting window')
 for(const employee of source.employees){if(employees.has(employee.id))throw Error('Duplicate employee');employees.add(employee.id)}
 const collect=(events:z.infer<typeof interval>[])=>{const map=new Map<string,Range[]>();for(const event of events){if(eventIds.has(event.id)||!employees.has(event.employeeId))throw Error('Invalid event identity');eventIds.add(event.id);const start=Date.parse(event.start),end=Date.parse(event.end);if(end<=start)throw Error('Invalid interval');const clipped:[number,number]=[Math.max(left,start),Math.min(right,end)];if(clipped[1]>clipped[0])map.set(event.employeeId,[...(map.get(event.employeeId)??[]),clipped])}return map}
 const shifts=collect(source.shifts),breaks=collect(source.breaks)
 const records=source.employees.map(employee=>{const work=union(shifts.get(employee.id)??[]),rest=union(breaks.get(employee.id)??[]),workedMinutes=safe(work.reduce((n,[a,b])=>n+(b-a)/60000,0)),unpaidMinutes=safe(work.reduce((n,[a,b])=>n+rest.reduce((m,[c,d])=>m+Math.max(0,Math.min(b,d)-Math.max(a,c))/60000,0),0)),paidMinutes=workedMinutes-unpaidMinutes,overtimeMinutes=Math.max(0,paidMinutes-employee.regularLimitMinutes),payCents=safe(safe(paidMinutes+overtimeMinutes)*employee.rateCentsPerMinute)
  return {employeeId:employee.id,workedMinutes,unpaidMinutes,paidMinutes,overtimeMinutes,payCents}
 }).sort((a,b)=>a.employeeId<b.employeeId?-1:a.employeeId>b.employeeId?1:0)
 const sum=(key:'workedMinutes'|'unpaidMinutes'|'paidMinutes'|'overtimeMinutes'|'payCents')=>records.reduce((n,r)=>safe(n+r[key]),0)
 return {windowStart:source.windowStart,windowEnd:source.windowEnd,records,summary:{employeeCount:records.length,workedMinutes:sum('workedMinutes'),unpaidMinutes:sum('unpaidMinutes'),paidMinutes:sum('paidMinutes'),overtimeMinutes:sum('overtimeMinutes'),payCents:sum('payCents')}}
}
export const timesheetUnionEvaluator:Evaluator={id:'timesheet-union-check',version:'1.0.0',async evaluate(input){
 const parsed=paramsSchema.safeParse(input.criterion?.params);if(!parsed.success)return skipped('工时参数无效')
 const {path,reference}=parsed.data,asset=input.task.attachments.find(a=>a.path===reference);if(!asset||!input.readArtifact)return skipped('缺少冻结工时参考或读取能力')
 const bytes=await input.readArtifact(reference);if(!bytes)return skipped('工时参考不可读');const hash=createHash('sha256').update(bytes).digest('hex');if(hash!==asset.sha256)return skipped('工时输入hash不符')
 let expected:ReturnType<typeof deriveTimesheetUnion>;try{expected=deriveTimesheetUnion(JSON.parse(new TextDecoder().decode(bytes)))}catch{return skipped('冻结工时输入无效')}
 const result=(ok:boolean,details:unknown)=>boolResult(input.criterion?.metricId??'Q02',ok,[{type:'assert',ref:path,content:{reference,referenceSha256:hash,contract:'clipped-union-intersection-pay-v1',details}}])
 const output=await readArtifactText(input,path);if(!output.artifact)return result(false,{error:'工时结果缺失'});if(output.text===undefined)return skipped('工时结果不可读');let actual:unknown;try{actual=JSON.parse(output.text)}catch{return result(false,{error:'结果不是有效JSON'})}
 return result(isDeepStrictEqual(actual,expected),{exactMatch:isDeepStrictEqual(actual,expected),expectedEmployeeCount:expected.records.length})
}}
