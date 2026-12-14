import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {Database} from 'bun:sqlite'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
const {values}=parseArgs({options:{'data-dir':{type:'string',multiple:true}}});assert(values['data-dir']?.length)
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-042/reports');mkdirSync(parent,{recursive:true})
const fingerprint=(db:Database)=>createHash('sha256').update(JSON.stringify(['evaluation_runs','trial_attempts','baselines'].map(table=>db.query('SELECT * FROM '+table+' ORDER BY rowid').all()))).digest('hex')
for(const input of values['data-dir']){
 const dataDir=realpathSync(resolve(input));assert(dataDir.startsWith(join(root,'data/regression-acceptance')+'/'),'Only isolated acceptance data')
 const source=JSON.parse(readFileSync(join(dataDir,'summary.json'),'utf8'));assert.equal(source.source,'real-octoagent-regression-pilot');assert(source.experimentId)
 const read=new Database(join(dataDir,'eval.db'),{readonly:true}),before=fingerprint(read);read.close()
 const config=loadConfig(),runtime=createRuntime({...config,dataDir,autoSeedTasks:false,autoSeedDemoAgent:false}),server=runtime.app.listen(0,'127.0.0.1'),output=mkdtempSync(join(parent,'run-'))
 try{
  await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});const address=server.address();assert(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api/experiments/'+source.experimentId+'/report'
  const json=await fetch(base+'?format=json');assert(json.ok);const bytes=await json.text(),report=JSON.parse(bytes)
  assert.equal(report.summary.plannedTrials,2);assert.equal(report.summary.createdTrials,source.trials.length);assert.equal(report.summary.completedTrials,source.trials.filter((t:any)=>t.status==='done').length);assert.equal(report.summary.formalScoredTrials,source.trials.filter((t:any)=>t.formal).length);assert.equal(report.summary.numericPairs,source.comparison.pairs.filter((p:any)=>p.delta!==null).length)
  for(const row of report.trials)assert(row.evaluationRunId)
  const html=await fetch(base+'?format=html');assert(html.ok);const text=await html.text();assert(text.includes('计划试次')&&text.includes('有效配对'));if(source.trials.some((t:any)=>!t.formal&&t.score!==null&&t.score!==undefined))assert(text.includes('参考 '),'Reference score must be labeled')
  assert.equal(fingerprint(runtime.db.db),before,'Historical evaluation/attempt/baseline changed')
  writeFileSync(join(output,'report.json'),bytes);writeFileSync(join(output,'report.html'),text);writeFileSync(join(output,'verification.json'),JSON.stringify({sourceDataDir:dataDir,experimentId:source.experimentId,summary:report.summary,historyPreserved:true,modelCalls:0,at:new Date().toISOString()},null,2));console.log(JSON.stringify({output,sourceDataDir:dataDir,summary:report.summary,historyPreserved:true,modelCalls:0}))
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));runtime.close()}
}
