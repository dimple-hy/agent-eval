import {test,expect} from 'bun:test'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
const repo=resolve(import.meta.dir,'../..'),script=join(repo,'scripts/validate-benchmarks.ts'),sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
test('来源CLI核验固定提交、完整原文件、定义哈希与跨集合家族隔离',()=>{
 const root=mkdtempSync(join(tmpdir(),'agent-eval-provenance-'))
 try{
  mkdirSync(join(root,'dev'));mkdirSync(join(root,'sources'))
  cpSync(join(repo,'benchmarks/sources/miniwob-plusplus'),join(root,'sources/miniwob-plusplus'),{recursive:true})
  const definition=readFileSync(join(repo,'benchmarks/dev/miniwob-checkboxes.yaml'),'utf8');writeFileSync(join(root,'dev/miniwob-checkboxes.yaml'),definition)
  const entry=JSON.parse(readFileSync(join(repo,'benchmarks/PROVENANCE.json'),'utf8')).entries.find((x:any)=>x.taskId==='MW-CHECKBOXES-001')
  const manifest={entries:[entry]};const save=()=>writeFileSync(join(root,'PROVENANCE.json'),JSON.stringify(manifest));save()
  const run=()=>{const result=Bun.spawnSync(['bun',script,'--root',root],{cwd:repo});return {code:result.exitCode,data:JSON.parse(result.stdout.toString())}}
  expect(run()).toMatchObject({code:0,data:{tasks:1,errors:[]}})
  const license=join(root,'sources/miniwob-plusplus/LICENSE'),original=readFileSync(license)
  writeFileSync(license,'altered permission notice');expect(run().code).toBe(1);writeFileSync(license,original)
  writeFileSync(join(root,'dev/miniwob-checkboxes.yaml'),definition.replace('通知偏好精确集合校验','changed task'));expect(run().code).toBe(1);writeFileSync(join(root,'dev/miniwob-checkboxes.yaml'),definition)
  const sourceFile=join(root,entry.sourceManifest),originalSource=readFileSync(sourceFile),source=JSON.parse(originalSource.toString());source.revision='main';writeFileSync(sourceFile,JSON.stringify(source));entry.sourceManifestSha256=sha(readFileSync(sourceFile));save();expect(run().code).toBe(1)
  writeFileSync(sourceFile,originalSource);entry.sourceManifestSha256=sha(originalSource);save()
  mkdirSync(join(root,'hidden'));const other=JSON.parse(definition);other.id='HIDDEN-MW-CHECKBOXES-CLONE';const otherText=JSON.stringify(other);writeFileSync(join(root,'hidden/clone.yaml'),otherText)
  manifest.entries.push({...entry,taskId:other.id,definition:'hidden/clone.yaml',definitionSha256:sha(otherText)})
  save();const crossed=run();expect(crossed.code).toBe(1);expect(JSON.stringify(crossed.data.errors)).toContain('同一来源家族跨任务集')
 }finally{rmSync(root,{recursive:true,force:true})}
})

test('历史来源定义单独归档且严格核验，不混入当前任务数量',()=>{
 const root=mkdtempSync(join(tmpdir(),'agent-eval-history-'))
 try{
 mkdirSync(join(root,'sources'));const definition=JSON.parse(readFileSync(join(repo,'benchmarks/dev/miniwob-checkboxes.yaml'),'utf8'));definition.id='TEST-HISTORY';const text=JSON.stringify(definition),path='sources/history.yaml.txt';writeFileSync(join(root,path),text)
 const entry={taskId:definition.id,version:definition.version,status:'historical-definition-not-current-catalogue',definition:path,definitionSha256:sha(text)};const archive='sources/history.json';writeFileSync(join(root,archive),JSON.stringify(entry));const manifest={entries:[],historicalArchives:[{path:archive,sha256:sha(readFileSync(join(root,archive)))}]};const save=()=>writeFileSync(join(root,'PROVENANCE.json'),JSON.stringify(manifest));save()
 const run=()=>{const r=Bun.spawnSync(['bun',script,'--root',root],{cwd:repo});return {code:r.exitCode,data:JSON.parse(r.stdout.toString())}}
 expect(run()).toMatchObject({code:0,data:{tasks:0,errors:[]}})
 writeFileSync(join(root,path),text+' ');expect(run().code).toBe(1);writeFileSync(join(root,path),text)
 writeFileSync(join(root,archive),JSON.stringify({...entry,version:999}));expect(run().code).toBe(1)
 manifest.historicalArchives[0]!.sha256=sha(readFileSync(join(root,archive)));save();expect(run().code).toBe(1)
 }finally{rmSync(root,{recursive:true,force:true})}
})
