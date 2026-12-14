import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import {parseTaskYaml} from '@octoagent-eval/task-schema'
import {miniwobExpansion} from './miniwob-expansion-fixtures'
const root=resolve(import.meta.dir,'..'),sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const sourcePath='sources/miniwob-plusplus/SOURCE-EXTENSION-v1.json',source=JSON.parse(readFileSync(join(root,'benchmarks',sourcePath),'utf8'))
for(const file of source.files){const bytes=readFileSync(join(root,'benchmarks/sources/miniwob-plusplus',file.path));assert.equal(sha(bytes),file.sha256)}
const manifestPath=join(root,'benchmarks/PROVENANCE.json'),manifest=JSON.parse(readFileSync(manifestPath,'utf8'))
for(const f of miniwobExpansion){
 assert.notEqual(f.good,f.bad);assert.notEqual(f.good,f.badResponsive)
 for(const html of [f.good,f.bad,f.badResponsive])new Script(html.match(/<script>([\s\S]*?)<\/script>/)![1]!)
 const task={id:f.id,name:f.name,version:1,module:f.module,difficulty:f.difficulty,input:{prompt:f.prompt+' 页面需中文标题和清楚可见的标签、控件与反馈，适配390/1440宽度且无水平溢出；仅交付内联样式/脚本的index.html，不依赖网络。'},execution:{mode:'api',interaction:'single-turn',timeout_seconds:300,max_infra_retries:0},budget:{tokens:60000,target_duration_seconds:180},expected:{entry_file:'index.html',required_outputs:['index.html']},evaluators:[{key:'render',evaluator_id:'render-check',metric_id:'Q05',is_required:true,params:{path:'index.html'}},{key:'interaction',evaluator_id:'browser-assert',metric_id:'Q02',is_required:true,params:{path:'index.html',steps:f.steps}},{key:'responsive',evaluator_id:'responsive-check',metric_id:'Q03',is_required:true,params:{path:'index.html',viewports:[{width:1440,height:900},{width:390,height:844}]}}],scoring:{profile:'default-v1',pass_score:75,evidence_coverage_required:true}}
 const yaml=JSON.stringify(task,null,2)+'\n',definition='dev/'+f.file+'.yaml',path=join(root,'benchmarks',definition)
 assert(parseTaskYaml(yaml).ok)
 if(existsSync(path))assert.equal(readFileSync(path,'utf8'),yaml,'Existing version changed; author a new version')
 else writeFileSync(path,yaml)
 const entry={taskId:f.id,version:1,definition,definitionSha256:sha(yaml),classification:'external-adapted',sourceManifest:sourcePath,sourceManifestSha256:sha(readFileSync(join(root,'benchmarks',sourcePath))),upstream:{repository:source.repository,revision:source.revision,originalId:f.originalId},family:'miniwob-control-workflow-v1',upstreamFamily:f.originalId,familyNote:'Four different workflows share one evaluation-side visual frame; all remain in dev',publicationStatus:'draft',businessReviewer:null,licenseReview:'Fixed-revision MIT source file and notice retained; dependencies/assets not copied',changes:'Operation task adapted into offline generation with deterministic business requirements and new objective assertions; no official MiniWoB score equivalence'}
 const existing=manifest.entries.find((x:any)=>x.taskId===f.id&&x.version===1)
 if(existing)assert.equal(existing.definitionSha256,entry.definitionSha256)
 else manifest.entries.push(entry)
}
writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n')
console.log('Four draft definitions and source records generated; no approvals or model calls')
