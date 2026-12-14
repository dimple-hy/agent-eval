import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import {checkpointExecutionIssue,scriptedCheckpointPath,type Evaluator,type EvaluatorInput} from '@octoagent-eval/protocol'
import {boolResult,readArtifactText,skipped} from '../helpers'

const service=z.object({id:z.string().regex(/^[a-z]+$/),image:z.string().min(1),replicas:z.number().int().min(1).max(100)}).strict()
const manifest=z.object({project:z.string().min(1),revision:z.number().int().positive(),services:z.array(service).min(1)}).strict()
const source=z.object({manifest,notes:z.object({owner:z.string(),region:z.string(),retentionDays:z.number().int().positive()}).strict()}).strict()
const change=z.object({revision:z.number().int().positive(),patches:z.array(z.object({id:z.string(),image:z.string().min(1).optional(),replicas:z.number().int().min(1).max(100).optional()}).strict()).min(1)}).strict()
const params=z.object({reference:z.string().min(1),check:z.enum(['final','history','preserved'])})
const paths=['release/manifest.json','release/notes.json']
const digest=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex')
const sorted=(rows:z.infer<typeof service>[])=>[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)

/** Changes derive from the actual frozen follow-up, never a second private expected delta. */
export function deriveReleaseChange(value:unknown,reply:string){
 const initial=source.parse(value),sections=[...reply.matchAll(/<change_request>([\s\S]*?)<\/change_request>/g)]
 if(sections.length!==1)throw Error('Expected exactly one public change request')
 const delta=change.parse(JSON.parse(sections[0]![1]!)),ids=new Set(initial.manifest.services.map(s=>s.id))
 if(ids.size!==initial.manifest.services.length||new Set(delta.patches.map(p=>p.id)).size!==delta.patches.length||delta.patches.some(p=>!ids.has(p.id)||(p.image===undefined&&p.replicas===undefined))||delta.revision!==initial.manifest.revision+1)throw Error('Invalid release transition')
 const first={...initial.manifest,services:sorted(initial.manifest.services)}
 const final={...first,revision:delta.revision,services:first.services.map(s=>({...s,...delta.patches.find(p=>p.id===s.id)}))}
 return {first,final,notes:initial.notes}
}

async function history(input:EvaluatorInput){
 const checkpoints=input.trace.filter(e=>e.type==='artifact.checkpoint'&&e.data?.origin==='execution-worker')
 if(checkpoints.length!==1||checkpoints[0]?.data?.turn!==1)return {issue:'缺少唯一可信首轮归档'}
 const event=checkpoints[0]!,data=event.data!
 const schema=z.object({files:z.array(z.object({path:z.string(),archivedPath:z.string(),artifactId:z.string(),sha256:z.string(),size:z.number().int().nonnegative()})),missing:z.array(z.string()),errors:z.array(z.object({path:z.string(),kind:z.string()}))})
 const parsed=schema.safeParse(data);if(!parsed.success)return {issue:'首轮归档描述不可核验'}
 const {files,missing,errors}=parsed.data
 const declared=[...files.map(f=>f.path),...missing,...errors.map(e=>e.path)]
 if(declared.length!==paths.length||new Set(declared).size!==paths.length||paths.some(p=>!declared.includes(p)))return {issue:'首轮归档声明不完整或重复'}
 // Only an observed missing/unsafe output is a negative result; unreadable storage is absent evidence.
 if(missing.length||errors.some(e=>['symlink','not-file','too-large'].includes(e.kind)))return {failed:'首轮交付缺失或违反公开归档边界'}
 if(errors.length)return {issue:'首轮字节未可靠归档'}
 const bytes:Record<string,Uint8Array>={}
 for(const file of files){
  const artifact=input.artifacts.find(a=>a.id===file.artifactId&&a.trialId===input.trial.id)
  if(!artifact||artifact.path!==scriptedCheckpointPath(1,file.path)||file.archivedPath!==artifact.path||artifact.phase!=='scripted-turn-1'||artifact.isFinal||artifact.kind!=='intermediate'||artifact.source!=='generated'||artifact.sha256!==file.sha256||artifact.size!==file.size)return {issue:'首轮产物元数据不符'}
  const body=await input.readArtifact?.(artifact.path)
  if(!body||body.length!==file.size||digest(body)!==file.sha256)return {issue:'首轮归档字节不可读或hash不符'}
  bytes[file.path]=body
 }
 const users=input.trace.filter(e=>e.type==='user.message'&&e.data?.scripted===true)
 const ends=input.trace.filter(e=>e.type==='session.end')
 const user=users[0],end=ends[0],reply=input.task.execution.script?.[0]?.reply
 if(users.length!==1||ends.length!==1||!user||!end||!reply||user.data?.turn!==2||user.data.replySha256!==digest(reply)||end.data?.status!=='completed'||end.data.scriptedRounds!==2||!(event.seq<user.seq&&user.seq<end.seq))return {issue:'双轮顺序或实际下发内容缺少证据'}
 if(input.trial.configCheck!=='ok')return {issue:'原生实际配置未确认'}
 return {bytes}
}

export const releaseChangeEvaluator:Evaluator={id:'release-change-check',version:'1.0.0',async evaluate(input){
 const p=params.safeParse(input.criterion?.params)
 if(!p.success)return skipped('发布变更评价参数无效')
 const execution=input.task.execution
 if(checkpointExecutionIssue(execution,input.task.expected)||!isDeepStrictEqual(execution.checkpointPaths,paths)||execution.script?.length!==1)return skipped('发布变更冻结执行契约无效')
 const asset=input.task.attachments.find(a=>a.path===p.data.reference),body=await input.readArtifact?.(p.data.reference)
 if(!asset||!body||digest(body)!==asset.sha256)return skipped('发布变更冻结输入缺失或hash不符')
 let expected:ReturnType<typeof deriveReleaseChange>
 try{expected=deriveReleaseChange(JSON.parse(new TextDecoder().decode(body)),execution.script[0]!.reply)}catch{return skipped('发布变更输入或实际脚本无效')}
 const result=(pass:boolean,detail:string)=>boolResult(input.criterion?.metricId??'Q02',pass,[{type:'assert',ref:'release:'+p.data.check,content:{contract:'archived-first-turn-release-change-v1',detail,referenceSha256:asset.sha256}}])
 if(p.data.check==='final'){
  for(const [path,want] of [[paths[0]!,expected.final],[paths[1]!,expected.notes]] as const){
   const output=await readArtifactText(input,path)
   if(!output.artifact)return result(false,'最终交付缺失')
   if(output.text===undefined)return skipped('最终交付不可读')
   try{if(!isDeepStrictEqual(JSON.parse(output.text),want))return result(false,'最终清单或非目标配置不符')}catch{return result(false,'最终交付不是有效JSON')}
  }
  return result(true,'最终变更、服务顺序、未指定字段与notes精确符合冻结请求')
 }
 const captured=await history(input)
 if(captured.issue)return skipped(captured.issue)
 if(captured.failed)return result(false,captured.failed)
 if(!captured.bytes)return skipped('首轮归档缺失')
 if(p.data.check==='history'){
  try{return result(isDeepStrictEqual(JSON.parse(new TextDecoder().decode(captured.bytes[paths[0]!])),expected.first)&&isDeepStrictEqual(JSON.parse(new TextDecoder().decode(captured.bytes[paths[1]!])),expected.notes),'真实首轮字节须为变更前完整清单及notes')}catch{return result(false,'首轮不是有效JSON')}
 }
 const final=await readArtifactText(input,paths[1]!)
 if(!final.artifact)return result(false,'最终notes缺失')
 if(!final.bytes)return skipped('最终notes不可读')
 return result(digest(final.bytes)===digest(captured.bytes[paths[1]!]!),'未指定notes必须逐字节保持首轮原样')
}}
