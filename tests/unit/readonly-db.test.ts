import {test,expect} from 'bun:test'
import {Database} from 'bun:sqlite'
import {mkdtempSync,readFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EvalDB} from '../../apps/server/src/db'
import {createTestEnv} from '../helpers'
import {taskFixtureDefinitionHash} from '../../apps/server/src/task-fixtures'
test('只读归档复用领域读取映射，SQL写入失败且不改变当前数据',()=>{
 const env=createTestEnv(),reader=new EvalDB({path:join(env.dataDir,'eval.db'),readonly:true})
 try{const original=env.runtime.db.getTaskVersion('INSIGHT-PRORATE-001',1)!,archived=reader.getTaskVersion(original.id,1)!;expect(taskFixtureDefinitionHash(archived)).toBe(taskFixtureDefinitionHash(original));const before=reader.listTaskSets();expect(()=>reader.upsertTaskSet({id:'TEST-should-not-write',name:'TEST',category:'custom',description:'TEST ONLY valid write rejected by read-only connection'})).toThrow();expect(reader.listTaskSets()).toEqual(before);expect(()=>reader.db.exec('CREATE TABLE TEST_forbidden(id TEXT)')).toThrow()}finally{reader.close();env.cleanup()}
})
test('旧库不迁移、不创建缺失父目录或空库，内存库不作为真实归档',()=>{
 const folder=mkdtempSync(join(tmpdir(),'agent-eval-readonly-')),file=join(folder,'old.db'),legacy=new Database(file);legacy.exec('CREATE TABLE TEST_marker(id TEXT)');legacy.close();const before=readFileSync(file),reader=new EvalDB({path:file,readonly:true})
 try{expect(reader.db.query("SELECT name FROM sqlite_master WHERE type='table'").all()).toEqual([{name:'TEST_marker'}]);expect(readFileSync(file)).toEqual(before);const missing=join(folder,'absent/deep/eval.db');expect(()=>new EvalDB({path:missing,readonly:true})).toThrow();expect(existsSync(join(folder,'absent'))).toBe(false);expect(()=>new EvalDB({path:':memory:',readonly:true})).toThrow()}finally{reader.close();rmSync(folder,{recursive:true,force:true})}
})
