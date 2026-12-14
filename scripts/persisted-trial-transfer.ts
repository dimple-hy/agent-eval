// Copies a terminal history graph, never jobs or task publication state. No model calls.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import type {SQLQueryBindings} from 'bun:sqlite'
import type {EvalDB} from '../apps/server/src/db'
import type {ArtifactStore} from '../apps/server/src/storage'
import {taskFixtureDefinitionHash} from '../apps/server/src/task-fixtures'
type Row=Record<string,SQLQueryBindings>
const hash=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex')
export function transferPersistedTrial(source:EvalDB,destination:EvalDB,sourceStore:ArtifactStore,destinationStore:ArtifactStore,trialId:string){
 assert(source!==destination,'Distinct archive and destination required')
 const trial=source.getTrial(trialId);assert(trial);assert.equal(trial.status,'done');assert.equal(trial.configCheck,'ok')
 const task=source.getTaskVersion(trial.taskVersionId,trial.taskVersion),target=destination.getTaskVersion(trial.taskVersionId,trial.taskVersion);assert(task&&target);assert.equal(taskFixtureDefinitionHash(task),taskFixtureDefinitionHash(target),'Destination task semantics differ')
 assert.equal(destination.getTrial(trialId),null,'History already imported: inspect existing copy, do not overwrite')
 const exp=source.getExperiment(trial.experimentId);assert(exp);assert.equal(exp.status,'completed');assert.equal(exp.variants.length,1);assert.deepEqual(exp.taskVersionIds,[task.id]);const variant=exp.variants[0]!;assert.equal(variant.id,trial.variantId);assert.equal(variant.agentConfigSnapshot.adapter,'octoagent')
 assert.equal((source.db.query('select count(*) n from trials where experiment_id=?').get(exp.id) as {n:number}).n,1,'Only isolated single-trial archives supported')
 const rows=(sql:string,...args:SQLQueryBindings[])=>source.db.query(sql).all(...args) as Row[]
 const graph:[string,Row[]][]=[
  ['agent_configs',rows('select * from agent_configs where id=?',variant.agentConfigId)],
  ['experiments',rows('select * from experiments where id=?',exp.id)],
  ['experiment_variants',rows('select * from experiment_variants where experiment_id=?',exp.id)],
  ['experiment_profiles',rows('select * from experiment_profiles where experiment_id=?',exp.id)],
  ['trials',rows('select * from trials where id=?',trialId)],
  ['trial_attempts',rows('select * from trial_attempts where trial_id=? order by attempt_no',trialId)],
  ['trace_events',rows('select * from trace_events where trial_id=? order by seq,id',trialId).map(({id,...rest})=>rest)],
  ['artifacts',rows('select * from artifacts where trial_id=? order by id',trialId)],
  ['evaluations',rows('select * from evaluations where trial_id=? order by id',trialId)],
  ['observations',rows('select * from observations where trial_id=? order by id',trialId)],
  ['evidence',rows('select * from evidence where evaluation_id in (select id from evaluations where trial_id=?) order by id',trialId)],
  ['scores',rows('select * from scores where trial_id=? order by id',trialId)],
  ['evaluation_runs',rows('select * from evaluation_runs where trial_id=? order by created_at,id',trialId)],
 ]
 assert.equal(graph[0]![1].length,1);assert.equal(graph.find(([t])=>t==='trial_attempts')![1].length,1)
 const reports=graph.find(([t])=>t==='evaluation_runs')![1];assert.equal(reports.length,1);const report=JSON.parse(String(reports[0]!.report_json));assert.equal(report.formal,true);assert.equal(report.verdict,'passed')
 // Refuse ID collisions before any write, including an unrelated existing agent with the same ID.
 for(const [table,records] of graph){assert(/^[a-z_]+$/.test(table));for(const row of records){assert(Object.keys(row).every(c=>/^[a-z_][a-z0-9_]*$/.test(c)))}for(const row of records)if(row.id!==undefined)assert.equal((destination.db.query(`select count(*) n from ${table} where id=?`).get(row.id) as {n:number}).n,0,'Destination history ID collision: '+table)}
 for(const asset of task.attachments){const bytes=sourceStore.readAsset(asset.sha256),copied=destinationStore.readAsset(asset.sha256);assert(bytes&&copied);assert.equal(hash(bytes),asset.sha256);assert.equal(hash(copied),asset.sha256)}
 const blobs=source.getArtifacts(trialId).map(artifact=>{const bytes=sourceStore.readArtifactBytes(trialId,artifact.sha256);assert(bytes,'Missing original artifact bytes');assert.equal(hash(bytes),artifact.sha256);assert.equal(bytes.length,artifact.size);return {artifact,bytes}})
 const evidenceFiles=new Map<string,{bytes:Uint8Array;mime:string}>()
 // Only references from this history graph, never arbitrary source paths.
 const refs=JSON.stringify(graph).matchAll(/\/api\/trials\/([A-Za-z0-9_-]+)\/evidence\/([a-f0-9]{64})/g)
 for(const ref of refs){assert.equal(ref[1],trialId,'Cross-trial evidence reference');const digest=ref[2]!,evidence=sourceStore.readEvidence(trialId,digest);assert(evidence);assert.equal(hash(evidence.bytes),digest);evidenceFiles.set(digest,evidence)}
 // Files are content-addressed and fully checked before committing SQL. On SQL failure they remain unreferenced, never overwrite history.
 destinationStore.writeArtifactBlobs(trialId,blobs)
 for(const evidence of evidenceFiles.values())destinationStore.saveEvidence(trialId,evidence.bytes,evidence.mime)
 destination.tx(()=>{for(const [table,records] of graph)for(const row of records){const columns=Object.keys(row);assert(columns.every(c=>/^[a-z_][a-z0-9_]*$/.test(c)));destination.db.query(`insert into ${table} (${columns.join(',')}) values (${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c]!))}})
 // SQLite numeric Trace row IDs are storage-local. Logical traceId/seq and original bytes/IDs stay exact.
 const logical=(db:EvalDB)=>db.getTraceEvents(trialId).map(({id,...e})=>e)
 assert.deepEqual(destination.getTrial(trialId),trial);assert.deepEqual(destination.getArtifacts(trialId),source.getArtifacts(trialId));assert.deepEqual(logical(destination),logical(source))
 return {sourceTrialId:trialId,experimentId:exp.id,evaluationRunId:String(reports[0]!.id),sourceGraphSha256:hash(JSON.stringify(graph)),tables:graph.map(([table,records])=>({table,rows:records.length})),artifactCount:blobs.length,evidenceFileCount:evidenceFiles.size,jobsCopied:0,agentCalls:0,traceStorageIds:'destination-local; logical traceId/seq preserved',publicationPerformed:false}
}
