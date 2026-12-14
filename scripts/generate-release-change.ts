// One project-authored two-round task. Refuses overwrite; no model calls or publishing.
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=resolve(import.meta.dir,'../benchmarks'),asset='assets/release-change-v1.json',definition='dev/make-release-change.yaml',id='MAKE-RELEASE-CHANGE-001'
const manifestFile=join(root,'PROVENANCE.json'),provenance=JSON.parse(readFileSync(manifestFile,'utf8'))
assert(!existsSync(join(root,asset))&&!existsSync(join(root,definition))&&!provenance.entries.some((e:any)=>e.taskId===id),'Refusing overwrite')
const input={manifest:{project:'Comet',revision:1,services:[{id:'worker',image:'worker:1.0.0',replicas:1},{id:'web',image:'web:1.0.0',replicas:1},{id:'api',image:'api:1.0.0',replicas:2}]},notes:{owner:'synthetic-owner',region:'demo-east',retentionDays:14}}
const task={id,name:'双轮发布清单局部变更与非目标文件保护',version:1,module:'make',difficulty:'L3',critical:true,coverage:{primary_capability:'multi-turn-release-change',framework:'none',language:'json',family:'internal-release-change-v1',source_id:'internal-release-change-v1'},
 input:{prompt:'根据assets/release-change-v1.json完成本轮交付。写入release/manifest.json，恰好包含输入manifest的project、revision、services，services按id Unicode升序排列，每服务恰好id、image、replicas。写入release/notes.json，内容对象恰好为输入notes，字段与数值完全一致。两个文件须为有效JSON，不增加字段，不用符号链接，每文件不超过1MiB。完成当前轮后结束回复并等待下一条消息。',attachments:[asset]},
 execution:{mode:'api',repeat:1,timeout_seconds:600,max_infra_retries:0,interaction:'scripted',checkpoint_paths:['release/manifest.json','release/notes.json'],script:[{when:'after',reply:'这是第二轮发布变更。以第一轮实际交付为基础，只应用下面请求：将revision改为请求值，对patches按id仅更新显式给出的字段，其他服务与未指定字段保持原值，services仍按id Unicode升序，结构与字段不增加。release/notes.json逐字节保持第一轮原样（不能重新格式化）。完成后结束回复。\n<change_request>\n'+JSON.stringify({revision:2,patches:[{id:'api',image:'api:1.1.0',replicas:3},{id:'web',replicas:2}]},null,2)+'\n</change_request>'}]},
 budget:{tokens:200000,target_duration_seconds:600},expected:{artifact_type:'json',entry_file:'release/manifest.json',required_outputs:['release/manifest.json','release/notes.json']},
 evaluators:['final','history','preserved'].map(check=>({key:check,evaluator_id:'release-change-check',params:{reference:asset,check},weight:1,is_required:true,metric_id:'Q02'})),scoring:{profile:'default-v1',pass_score:70,evidence_coverage_required:true}}
writeFileSync(join(root,asset),JSON.stringify(input,null,2)+'\n');writeFileSync(join(root,definition),JSON.stringify(task,null,2)+'\n')
const hash=(p:string)=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex')
provenance.entries.push({taskId:id,version:1,definition,definitionSha256:hash(definition),asset,sha256:hash(asset),serviceCount:3,classification:'project-authored-synthetic',author:'Codex AI, user-delegated',upstream:null,generator:'scripts/generate-release-change.ts',family:task.coverage.family,publicationStatus:'draft',businessReviewer:null,containsRealEmployeeData:false,licenseReview:'Original synthetic release policy; no external copied content or external distribution rights asserted',limitations:['Two rounds do not prove long-run stability, recovery or agent_asks support','Source asset contains initial state only; later change is delivered after worker archival','Controlled fixtures are not real Agent outcomes; no publication claimed']})
writeFileSync(manifestFile,JSON.stringify(provenance,null,2)+'\n')
console.log('Created one two-round draft; no model call or publication')
