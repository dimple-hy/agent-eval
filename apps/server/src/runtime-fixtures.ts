import {createHash} from 'node:crypto'
import {SCRIPTED_CHECKPOINT_PREFIX,checkpointExecutionIssue,type TaskVersion,type Trial,type Artifact,type TraceEvent} from '@octoagent-eval/protocol'
import {runtimeConfigParamsSchema,missingRuntimeConfigFields} from '@octoagent-eval/evaluator'
import type {EvalDB} from './db'
import type {ArtifactStore} from './storage'
export const RUNTIME_MUTATION_CASE='runtime-config-mismatch-controlled'
export const CHECKPOINT_MUTATION_CASE='checkpoint-content-controlled'
export function runtimeFixtureSource(db:EvalDB,store:ArtifactStore,task:TaskVersion,trialId:string){
 const trial=db.getTrial(trialId)
 if(!trial||trial.taskVersionId!==task.id||trial.taskVersion!==task.version||trial.status!=='done'||trial.configCheck!=='ok')throw Error('运行时样例须为本库相同任务版本、已完成且配置回读匹配的试次')
 const variant=db.getExperiment(trial.experimentId)?.variants.find(v=>v.id===trial.variantId),adapter=variant?.agentConfigSnapshot?.adapter
 if(adapter!=='octoagent'&&adapter!=='http-bridge')throw Error('运行时审核不接受Demo或未知适配器试次')
 const checkpoint=task.evaluators.some(r=>r.evaluatorId==='release-change-check')
 if(checkpoint&&(adapter!=='octoagent'||checkpointExecutionIssue(task.execution,task.expected)))throw Error('轮次归档审核仅支持有效原生任务')
 const rules=task.evaluators.filter(r=>r.evaluatorId==='runtime-config-check');if(!rules.length&&!checkpoint)throw Error('任务没有运行时配置或轮次归档规则')
 const fields=[...new Set(rules.flatMap(r=>runtimeConfigParamsSchema.parse(r.params).fields))]
 if(missingRuntimeConfigFields(trial.expectedConfig,fields).length||missingRuntimeConfigFields(trial.actualConfig,fields).length)throw Error('运行时审核缺少冻结的非空期望或实际配置回读')
 const files:Record<string,string>={},artifacts=db.getArtifacts(trialId).filter(a=>a.kind==='generated'&&a.isFinal||checkpoint&&a.kind==='intermediate'&&!a.isFinal&&a.path.startsWith(SCRIPTED_CHECKPOINT_PREFIX))
 for(const a of artifacts){const bytes=store.readArtifactBytes(trialId,a.sha256);if(!bytes||createHash('sha256').update(bytes).digest('hex')!==a.sha256)throw Error('运行时产物归档缺失或hash不符')
  const text=Buffer.from(bytes).toString('utf8');if(!Buffer.from(text).equals(Buffer.from(bytes)))throw Error('运行时样例目前仅支持UTF-8文本产物')
  if(Object.hasOwn(files,a.path)&&files[a.path]!==text)throw Error('运行时产物路径存在多个不同版本');files[a.path]=text
 }
 if(!Object.keys(files).length)throw Error('运行时试次缺少最终产物')
 // Project only the facts used by the objective grader; do not archive raw prompts/tools/config secrets in fixture packets.
 const trace:TraceEvent[]=checkpoint?db.getTraceEvents(trialId).filter(e=>e.type==='artifact.checkpoint'||e.type==='session.end'||e.type==='user.message'&&e.data?.scripted===true).map(e=>({...e,data:e.type==='user.message'?{scripted:e.data?.scripted,turn:e.data?.turn,replySha256:e.data?.replySha256}:e.type==='session.end'?{status:e.data?.status,scriptedRounds:e.data?.scriptedRounds}:e.data})):[]
 const protectedArtifacts=checkpoint?artifacts.filter(a=>a.path.startsWith(SCRIPTED_CHECKPOINT_PREFIX)):[]
 if(checkpoint&&(!protectedArtifacts.length||trace.filter(e=>e.type==='artifact.checkpoint'&&e.data?.origin==='execution-worker').length!==1))throw Error('轮次审核缺少实际首轮归档或唯一可信事件')
 const state={trialId,taskId:task.id,version:task.version,status:trial.status,configCheck:trial.configCheck,expectedConfig:trial.expectedConfig,actualConfig:trial.actualConfig,sourceAdapter:adapter,artifacts:Object.entries(files).sort(([a],[b])=>a<b?-1:1).map(([path,text])=>({path,sha256:createHash('sha256').update(text).digest('hex')})),...(checkpoint?{protectedArtifacts,trace}:{})}
 const descriptor={source:'persisted-runtime-trial' as const,trialId,taskId:task.id,version:task.version,sourceAdapter:adapter,stateSha256:createHash('sha256').update(JSON.stringify(state)).digest('hex'),mutationCase:checkpoint?CHECKPOINT_MUTATION_CASE:RUNTIME_MUTATION_CASE,negativeSource:checkpoint?'controlled-checkpoint-mutation-not-real-agent-failure' as const:'controlled-config-mutation-not-real-agent-failure' as const}
 return {trial,files,fields,descriptor,checkpoint,protectedArtifacts,trace}
}
/** Copies only: this mutation never writes source Trial, Trace or artifacts. */
export function runtimeFixtureSample(source:ReturnType<typeof runtimeFixtureSource>,files:Record<string,string>,mutate=false){
 if(!source.checkpoint)return {files,trace:[] as TraceEvent[],protectedArtifacts:[] as Artifact[],trial:mutate?mutateRuntimeConfig(source.trial,source.fields):source.trial}
 if(Object.keys(files).some(p=>p.startsWith(SCRIPTED_CHECKPOINT_PREFIX)&&files[p]!==source.files[p]))throw Error('请求不能替换受保护首轮产物')
 const merged={...files},protectedArtifacts=structuredClone(source.protectedArtifacts),trace=structuredClone(source.trace)
 for(const artifact of protectedArtifacts){let text=source.files[artifact.path]!
  if(mutate&&artifact.path.endsWith('/release/notes.json')){const value=JSON.parse(text);value.owner='controlled-fixture-wrong-owner';text=JSON.stringify(value);artifact.sha256=createHash('sha256').update(text).digest('hex');artifact.size=Buffer.byteLength(text)
   for(const e of trace.filter(e=>e.type==='artifact.checkpoint'))for(const f of (e.data?.files??[]) as Array<Record<string,unknown>>)if(f.artifactId===artifact.id){f.sha256=artifact.sha256;f.size=artifact.size}
  }
  merged[artifact.path]=text
 }
 return {files:merged,trace,protectedArtifacts,trial:source.trial}
}
export function mutateRuntimeConfig(trial:Trial,fields:string[]):Trial{
 const actual=structuredClone(trial.actualConfig??{})
 for(const field of fields){const value=actual[field] as Record<string,unknown>;actual[field]={...value,__fixtureControlledMismatch:value?.__fixtureControlledMismatch===true?false:true}}
 return {...trial,id:'fixture-controlled-config-mutation',actualConfig:actual,configCheck:'config-mismatch'}
}
