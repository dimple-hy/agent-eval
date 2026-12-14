// Read-only: report exact attachment reuse across task-set IDs, including historical versions.
import {Database} from 'bun:sqlite'
import {loadTasksInDir} from '@octoagent-eval/task-schema'
import {resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {writeFileSync} from 'node:fs'
const {values}=parseArgs({options:{database:{type:'string'},output:{type:'string'}}})
type Row={taskId:string;version:number;setId:string;path:string;sha256:string}
let rows:Row[],source:string
if(values.database){
 source=resolve(values.database);const db=new Database(source,{readonly:true})
 try{rows=db.query('SELECT a.task_version_id AS taskId,a.task_version AS version,t.task_set_id AS setId,a.path,a.sha256 FROM task_assets a JOIN task_versions t ON t.id=a.task_version_id AND t.version=a.task_version').all() as Row[]}finally{db.close()}
}else{
 source=resolve(import.meta.dir,'../benchmarks');const result=loadTasksInDir(source,{assetRoot:source});if(result.errors.length)throw Error('Task load errors')
 rows=result.loaded.flatMap(({task})=>task.attachments.map(a=>({taskId:task.id,version:task.version,setId:task.taskSetId??'unknown',path:a.path,sha256:a.sha256})))
}
const groups=new Map<string,Row[]>();for(const row of rows)groups.set(row.sha256,[...(groups.get(row.sha256)??[]),row])
const collisions=[...groups].filter(([,items])=>new Set(items.map(r=>r.setId)).size>1).map(([sha256,items])=>({sha256,sets:[...new Set(items.map(r=>r.setId))].sort(),references:items})).sort((a,b)=>a.sha256.localeCompare(b.sha256))
const report={source,mode:'read-only',status:collisions.length?'cross-split-input-reuse-found':'no-byte-identical-cross-split-inputs',attachmentReferences:rows.length,uniqueAttachmentHashes:groups.size,collisions,limitations:['Exact bytes only; modified or semantically equivalent inputs are not detected','No retroactive repair or historical deletion','Repository YAML and database history are separate audit scopes']}
const text=JSON.stringify(report,null,2)+'\n';if(values.output)writeFileSync(resolve(values.output),text);console.log(text);if(collisions.length)process.exitCode=1
