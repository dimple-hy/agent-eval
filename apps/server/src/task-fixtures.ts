import type {EvalDB} from './db'
import {runtimeFixtureSource,runtimeFixtureSample} from './runtime-fixtures'
import { createHash } from "node:crypto"
import type { TaskVersion, TaskFixtureBundle } from "@octoagent-eval/protocol"
import type { ArtifactStore } from "./storage"
import type { EvaluatorRegistry } from "@octoagent-eval/evaluator"

function ordered(value:unknown):unknown {
  if(Array.isArray(value))return value.map(ordered)
  if(value && typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,item])=>[key,ordered(item)]))
  return value
}

/** Portable definition fingerprint: database timestamps and criterion row IDs are not task semantics. */
export function taskFixtureSnapshot(task:TaskVersion):Buffer {
  const {createdAt,...definition}=task
  return Buffer.from(JSON.stringify(ordered({...definition,evaluators:task.evaluators.map(rule=>Object.fromEntries(Object.entries(rule).filter(([key])=>key!=="id")))})))
}

export function taskFixtureDefinitionHash(task:TaskVersion):string {
  return createHash("sha256").update(taskFixtureSnapshot(task)).digest("hex")
}

export function parseTaskFixture(json:string|undefined|null):Partial<TaskFixtureBundle>|undefined {
  try {const value=JSON.parse(json??"");return value && typeof value==="object"?value:undefined} catch {return undefined}
}

/** Approval references the immutable verification packet, not mutable "latest" metadata. */
export function taskFixtureCurrent(task:TaskVersion,fixture:Partial<TaskFixtureBundle>,store:ArtifactStore,evaluators:EvaluatorRegistry,db?:EvalDB):boolean {
  try {
    const read=(ref:string|undefined) => {
      const hash=ref?.match(/^\/api\/trials\/fixture\/evidence\/([a-f0-9]{64})$/)?.[1]
      if(!hash)throw new Error("Invalid fixture reference")
      const result=store.readEvidence("fixture",hash)
      if(!result || createHash("sha256").update(result.bytes).digest("hex")!==hash)throw new Error("Fixture evidence missing or changed")
      return result.bytes
    }
    const packet=JSON.parse(Buffer.from(read(fixture.archiveRef)).toString("utf8")) as TaskFixtureBundle
    const expected=taskFixtureDefinitionHash(task)
    if(fixture.verified!==true || packet.verified!==true || fixture.definitionHash!==expected || packet.definitionHash!==expected)return false
    if(createHash("sha256").update(read(packet.taskSnapshotRef)).digest("hex")!==expected)return false
    if(task.evaluators.some(rule=>rule.evaluatorId!=="trace-metric" && packet.evaluatorVersions[rule.evaluatorId]!==evaluators.get(rule.evaluatorId).version))return false
    if(packet.runtimeSource){
      if(!db)return false
      const source=runtimeFixtureSource(db,store,task,packet.runtimeSource.trialId),{sourceRef,...metadata}=packet.runtimeSource
      if(JSON.stringify(source.descriptor)!==JSON.stringify(metadata)||JSON.stringify(JSON.parse(Buffer.from(read(sourceRef)).toString()))!==JSON.stringify(source.descriptor))return false
      for(const label of ['good','bad:'+source.descriptor.mutationCase]){
        const files=runtimeFixtureSample(source,source.files,label!=='good').files
        const samples=packet.samples.filter(s=>s.sample===label)
        if(samples.length!==Object.keys(files).length||samples.some(s=>!Object.hasOwn(files,s.path)||createHash('sha256').update(files[s.path]!).digest('hex')!==s.sha256))return false
      }
    }
    for(const sample of packet.samples)if(createHash("sha256").update(read(sample.ref)).digest("hex")!==sample.sha256)return false
    for(const result of packet.results)for(const evidence of result.evidence)if(evidence.type==="file" && evidence.ref.startsWith("/api/trials/fixture/evidence/"))read(evidence.ref)
    for(const asset of task.attachments){const bytes=store.readAsset(asset.sha256);if(!bytes || createHash("sha256").update(bytes).digest("hex")!==asset.sha256)return false}
    return true
  } catch {return false}
}
