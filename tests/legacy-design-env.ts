// Generic workflow tests pin the immutable v1 fixture. They do not exercise current browser quality.
// Current landing-page v2 is separately checked by real Chrome positive/negative fixtures.
import {resolve} from 'node:path'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {createTestEnv} from './helpers'
export function createLegacyDesignEnv(){
 const env=createTestEnv()
 try{
  const legacy=loadTaskFile(resolve(import.meta.dir,'../benchmarks/sources/history/DESIGN-L2-002-v1.yaml.txt'),{taskSetId:'dev',assetRoot:resolve(import.meta.dir,'../benchmarks')}).loaded
  if(!legacy)throw Error('Archived workflow fixture unavailable')
  // This is a newly-created isolated TEST database, before any trial or user data exists.
  for(const table of ['acceptance_criteria','task_assets'])env.runtime.db.db.query('DELETE FROM '+table+' WHERE task_version_id=? AND task_version>1').run(legacy.task.id)
  env.runtime.db.db.query('DELETE FROM task_metadata WHERE task_id=? AND version>1').run(legacy.task.id)
  env.runtime.db.db.query('DELETE FROM task_versions WHERE id=? AND version>1').run(legacy.task.id)
  env.runtime.db.insertTaskVersion(legacy.task,legacy.task.attachments,legacy.task.evaluators,'dev')
  return env
 }catch(error){env.cleanup();throw error}
}
