import type {TaskVersion} from '@octoagent-eval/protocol'
import type {EvalDB} from './db'
/** Preserve declared families and byte-identical input isolation across every historical split. */
export function taskProvenanceErrors(db:EvalDB,task:TaskVersion,binding:{taskSetId:string;family?:string;sourceId?:string}):string[]{
 const metadata=db.db.query('SELECT family,source_id FROM task_metadata WHERE task_id=? ORDER BY version DESC LIMIT 1').get(task.id) as {family:string;source_id:string|null}|null
 const previous=db.getTaskVersions(task.id)[0]?.coverage,errors:string[]=[]
 const families=[binding.family??task.coverage?.family??metadata?.family??previous?.family].filter((v):v is string=>typeof v==='string'&&v.length>0)
 if(binding.family&&task.coverage&&binding.family!==task.coverage.family)errors.push('任务coverage与来源登记的页面家族不一致')
 if(binding.sourceId&&task.coverage&&binding.sourceId!==task.coverage.sourceId)errors.push('任务coverage与来源登记的来源ID不一致')
 if(task.coverage&&!binding.sourceId&&!db.db.query('SELECT id FROM benchmark_sources WHERE id=?').get(task.coverage.sourceId))errors.push('coverage来源ID尚未登记，请先通过来源导入登记')
 if(db.db.query('SELECT id FROM task_versions WHERE id=? AND task_set_id<>? LIMIT 1').get(task.id,binding.taskSetId))errors.push('同一任务ID的不同版本不能跨任务集')
 for(const family of new Set(families)){
  const registered=db.db.query(`SELECT t.id FROM task_metadata m JOIN task_versions t ON t.id=m.task_id AND t.version=m.version WHERE m.family=? AND t.task_set_id<>? LIMIT 1`).get(family,binding.taskSetId)
  const declared=db.db.query(`SELECT id FROM task_versions WHERE json_extract(coverage_json,'$.family')=? AND task_set_id<>? LIMIT 1`).get(family,binding.taskSetId)
  if(registered||declared)errors.push('同一页面家族不能跨任务集 '+family)
 }
 for(const sha256 of new Set(task.attachments.map(asset=>asset.sha256))){
  const collision=db.db.query(`SELECT a.task_version_id FROM task_assets a JOIN task_versions t ON t.id=a.task_version_id AND t.version=a.task_version WHERE a.sha256=? AND t.task_set_id<>? LIMIT 1`).get(sha256,binding.taskSetId)
  if(collision)errors.push('附件内容不能跨任务集 SHA256 '+sha256)
 }
 return errors
}
