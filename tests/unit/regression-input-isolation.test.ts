import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadTaskFile} from '@octoagent-eval/task-schema'
import {createHash} from 'node:crypto'
const root=resolve(import.meta.dir,'../../benchmarks')
test('回归v3保留全部36条独立合成记录，dev/hidden IDs与完整记录不交叉',()=>{
 const bytes=readFileSync(resolve(root,'assets/regression-token-data-v2.json')),source=JSON.parse(bytes.toString())
 expect(source.records).toHaveLength(36);expect(new Set(source.records.map((r:any)=>r.id)).size).toBe(36)
 for(const path of ['assets/token-data.json','assets/hidden-token-data-v2.json']){
  const other=JSON.parse(readFileSync(resolve(root,path),'utf8')),ids=new Set(other.records.map((r:any)=>r.id)),rows=new Set(other.records.map((r:any)=>JSON.stringify(r)))
  expect(source.records.some((r:any)=>ids.has(r.id)||rows.has(JSON.stringify(r)))).toBe(false)
 }
 const task=loadTaskFile(resolve(root,'regression/design-REG-DESIGN-001.yaml'),{assetRoot:root,taskSetId:'regression'}).loaded!.task
 expect(task.version).toBe(3);expect(task.attachments[0]!.sha256).toBe(createHash('sha256').update(bytes).digest('hex'))
 const rule=task.evaluators.find(r=>r.key==='source_records_match')!;expect(rule.isRequired).toBe(true);expect(rule.params.reference).toBe('assets/regression-token-data-v2.json')
})
