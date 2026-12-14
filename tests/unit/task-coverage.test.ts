import {test,expect} from 'bun:test'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseTaskYaml,serializeTaskYaml} from '@octoagent-eval/task-schema'
import {EvalDB} from '../../apps/server/src/db'
import {taskFixtureDefinitionHash} from '../../apps/server/src/task-fixtures'
const source=readFileSync(join(import.meta.dir,'../../benchmarks/dev/ui-counter.yaml'),'utf8')
const coverage={primaryCapability:'interaction',framework:'vanilla-dom',language:'javascript',family:'TEST-ONLY-family',sourceId:'TEST-ONLY-source'}
test('覆盖元数据严格校验并往返；缺省不补写，定义hash覆盖所有分类字段',()=>{
 const task=parseTaskYaml(source).task!;expect(task.coverage).toBeUndefined()
 const classified={...task,coverage}
 expect(parseTaskYaml(serializeTaskYaml(classified)).task?.coverage).toEqual(coverage)
 for(const key of Object.keys(coverage) as (keyof typeof coverage)[])expect(taskFixtureDefinitionHash({...classified,coverage:{...coverage,[key]:'different'}})).not.toBe(taskFixtureDefinitionHash(classified))
 const raw=serializeTaskYaml(classified)
 expect(parseTaskYaml(raw.replace('primary_capability: interaction','primary_capability: " "')).ok).toBe(false)
 expect(parseTaskYaml(raw.replace('primary_capability: interaction','primary_capability: interaction\n  typo: value')).ok).toBe(false)
})
test('老库迁移保留原版本hash；新分类持久化且实验冻结版本不漂移',()=>{
 const root=mkdtempSync(join(tmpdir(),'eval-coverage-')),path=join(root,'test.db');let db=new EvalDB({path})
 try{
  const task=parseTaskYaml(source).task!;db.insertTaskVersion(task,[],task.evaluators,'dev')
  const before=taskFixtureDefinitionHash(db.getTaskVersion(task.id,task.version)!)
  db.db.exec('ALTER TABLE task_versions DROP COLUMN coverage_json');db.close();db=new EvalDB({path})
  expect(taskFixtureDefinitionHash(db.getTaskVersion(task.id,task.version)!)).toBe(before)
  expect(db.getTaskVersion(task.id,task.version)?.coverage).toBeUndefined()
  const next={...task,version:task.version+1,coverage};db.insertTaskVersion(next,[],next.evaluators,'dev')
  db.insertExperiment({id:'TEST-e',name:'TEST ONLY',type:'single',taskVersionIds:[task.id],repeatCount:1,budget:{},scoringProfileId:'default-v1',passScore:70,evidenceCoverageRequired:true,variants:[]})
  db.insertTaskVersion({...next,version:next.version+1,coverage:{...coverage,family:'different'}},[],next.evaluators,'dev')
  const frozen=db.getExperiment('TEST-e')!.taskVersions![task.id]!
  expect(frozen).toBe(next.version);expect(db.getTaskVersion(task.id,frozen)?.coverage).toEqual(coverage)
  db.close();db=new EvalDB({path});expect(db.getTaskVersion(task.id,frozen)?.coverage).toEqual(coverage)
 }finally{db.close();rmSync(root,{recursive:true,force:true})}
})
