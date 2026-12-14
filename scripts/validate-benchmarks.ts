import { loadTasksInDir,loadTaskFile } from '@octoagent-eval/task-schema'
import { createBuiltinRegistry, createStubJudgeClient, minimumJudgeRating } from '@octoagent-eval/evaluator'
import { resolve, dirname, sep } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
const {values}=parseArgs({options:{root:{type:'string'}}})
const root=resolve(values.root??resolve(import.meta.dir,'../benchmarks'))
const {loaded,errors}=loadTasksInDir(root,{assetRoot:root})
const registry=createBuiltinRegistry({judge:createStubJudgeClient('skip')})
for(const item of loaded)for(const rule of item.task.evaluators){
 if(!registry.tryGet(rule.evaluatorId))errors.push({sourcePath:item.sourcePath,errors:['评价器未注册 '+rule.evaluatorId]})
 if(['vlm-judge','screenshot-judge'].includes(rule.evaluatorId))try{minimumJudgeRating(rule.params)}catch{errors.push({sourcePath:item.sourcePath,errors:[rule.key+' minimumRating 必须为0~5的有限数值']})}
}
const provenanceFile=resolve(root,'PROVENANCE.json')
if(existsSync(provenanceFile)) {
 const provenance=JSON.parse(readFileSync(provenanceFile,'utf8')) as {historicalArchives?:Array<{path:string;sha256:string}>;entries:Array<{taskId:string;version:number;asset?:string;sha256?:string;definition?:string;definitionSha256?:string;sourceManifest?:string;sourceManifestSha256?:string;family?:string;recordCount?:number;classification:string}>}
 for(const ref of provenance.historicalArchives??[]) {
  const failures:string[]=[],file=resolve(root,ref.path)
  try {
   if(!file.startsWith(root+sep))throw Error('历史来源路径越界')
   const bytes=readFileSync(file);if(createHash('sha256').update(bytes).digest('hex')!==ref.sha256)throw Error('历史来源归档hash不符')
   const record=JSON.parse(bytes.toString()),definition=resolve(root,record.definition)
   if(record.status!=='historical-definition-not-current-catalogue'||!definition.startsWith(root+sep))throw Error('历史定义标识或路径无效')
   const raw=readFileSync(definition);if(createHash('sha256').update(raw).digest('hex')!==record.definitionSha256)throw Error('历史定义hash不符')
   const snapshot=loadTaskFile(definition,{assetRoot:root}).loaded
   if(!snapshot||snapshot.task.id!==record.taskId||snapshot.task.version!==record.version)throw Error('历史定义身份或附件无效')
   if(loaded.some(item=>item.task.id===record.taskId&&item.task.version===record.version))throw Error('历史定义仍在当前目录中')
   if(record.asset&&!snapshot.attachments.some(a=>a.asset.path===record.asset&&a.asset.sha256===record.sha256))throw Error('历史定义附件hash不符')
  } catch(error){failures.push(error instanceof Error?error.message:'历史来源归档无效')}
  if(failures.length)errors.push({sourcePath:file,errors:failures})
 }
 const familySets=new Map<string,Set<string>>()
 for(const entry of provenance.entries) {
  const task=loaded.find(item=>item.task.id===entry.taskId && item.task.version===entry.version)
  const asset=task?.attachments.find(item=>item.asset.path===entry.asset)
  const failures:string[]=[]
  if(!task) failures.push('来源manifest任务版本不存在')
  if(!entry.asset && !entry.definition) failures.push('来源manifest缺少附件或定义引用')
  if(entry.asset && (!asset || asset.asset.sha256!==entry.sha256)) failures.push('来源manifest与冻结任务附件不符')
  if(entry.definition) {
   const file=resolve(root,entry.definition)
   if(file!==task?.sourcePath || !existsSync(file) || createHash('sha256').update(readFileSync(file)).digest('hex')!==entry.definitionSha256) failures.push('来源manifest与任务定义文件hash不符')
  }
  if(entry.sourceManifest) {
   const file=resolve(root,entry.sourceManifest)
   if(!file.startsWith(root+sep) || !existsSync(file) || createHash('sha256').update(readFileSync(file)).digest('hex')!==entry.sourceManifestSha256) failures.push('上游来源归档manifest缺失或hash变化')
   else {
    const archive=JSON.parse(readFileSync(file,'utf8')) as {revision:string;files:Array<{path:string;blob:string;sha256:string;size:number}>}
    if(!/^[a-f0-9]{40}$/.test(archive.revision) || !archive.files?.length) failures.push('上游来源缺少固定提交或原文件')
    for(const item of archive.files??[]) {
     const path=resolve(dirname(file),item.path)
     if(!path.startsWith(dirname(file)+sep) || !existsSync(path)) {failures.push('上游归档路径无效或缺失');continue}
     const bytes=readFileSync(path)
     if(bytes.length!==item.size || createHash('sha256').update(bytes).digest('hex')!==item.sha256 || createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex')!==item.blob) failures.push('上游原文件Git blob/SHA256不符 '+item.path)
    }
   }
  }
  if(entry.family && task?.task.taskSetId) {
   const sets=familySets.get(entry.family)??new Set<string>();sets.add(task.task.taskSetId);familySets.set(entry.family,sets)
   if(sets.size>1)failures.push('同一来源家族跨任务集 '+entry.family)
  }
  if(asset && entry.recordCount!==undefined && JSON.parse(new TextDecoder().decode(asset.content)).records?.length!==entry.recordCount) failures.push('来源manifest记录数不符')
  if(asset && entry.classification==='project-authored-synthetic' && task?.task.taskSetId==='hidden' && loaded.some(other=>other.task.taskSetId!=='hidden' && other.attachments.some(a=>a.asset.sha256===asset.asset.sha256))) failures.push('独立隐藏输入与非隐藏集重复')
  if(failures.length)errors.push({sourcePath:provenanceFile,errors:[entry.taskId+'@'+entry.version,...failures]})
 }
}
console.log(JSON.stringify({tasks:loaded.length,sets:Object.fromEntries(['dev','regression','hidden'].map(set=>[set,loaded.filter(item=>item.task.taskSetId===set).length])),errors},null,2))
if(errors.length)process.exit(1)
