// Zero-model read-only report verification against real archived success and legacy unknown usage.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {loadConfig} from '../apps/server/src/config'
import {createRuntime} from '../apps/server/src/runtime'
const root=resolve(import.meta.dir,'..'),parent=join(root,'data/goal-acceptance/CP-061/reports');mkdirSync(parent,{recursive:true})
for(const [path,kind] of [['data/studio-acceptance/run-p5DzNO','studio'],['data/regression-acceptance/run-v3EG3I','stock']] as const){
 const dataDir=join(root,path),source=JSON.parse(readFileSync(join(dataDir,'summary.json'),'utf8')),experimentId=kind==='studio'?source.experiments[0].experimentId:source.experimentId
 const runtime=createRuntime({...loadConfig(),dataDir},{seed:false}),server=runtime.app.listen(0,'127.0.0.1'),output=mkdtempSync(join(parent,'run-'))
 const fingerprint=()=>createHash('sha256').update(JSON.stringify(['evaluation_runs','trial_attempts','baselines'].map(t=>runtime.db.db.query('SELECT * FROM '+t+' ORDER BY rowid').all()))).digest('hex'),before=fingerprint()
 try{
 await new Promise<void>((r,j)=>{server.once('listening',r);server.once('error',j)});const address=server.address();assert(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api/experiments/'+experimentId+'/report'
 const response=await fetch(base+'?format=json');assert(response.ok);const bytes=await response.text(),report=JSON.parse(bytes),s=report.summary
 if(kind==='studio'){assert.equal(s.agentTotalTokens,38919);assert.equal(s.judgeKnownObservedTokens,1830);assert.equal(s.judgeTotalTokens,null);assert.equal(s.combinedKnownObservedTokens,40749);assert.equal(s.combinedTotalTokens,null);assert.equal(s.judgeUninstrumentedRules,1);assert.equal(s.judgeHttpAttemptsObserved,1);assert.equal(report.trials[0].judgeUsage.evaluations,2);assert.equal(report.trials[0].report.formal,false)}
 else{assert.equal(s.agentTotalTokens,90582);assert.equal(s.judgeTotalTokens,0);assert.equal(s.combinedTotalTokens,90582);assert.equal(s.judgeHttpAttemptsObserved,0)}
 const html=await fetch(base+'?format=html');assert(html.ok);const text=await html.text();assert(text.includes('Agent执行Token'));assert(text.includes('Judge全历史Token'));assert(text.includes('不含预检探针'));assert.equal(fingerprint(),before)
 writeFileSync(join(output,'report.json'),bytes);writeFileSync(join(output,'report.html'),text);writeFileSync(join(output,'verification.json'),JSON.stringify({dataDir,kind,summary:s,historyPreserved:true,modelCalls:0},null,2));console.log(JSON.stringify({output,kind,summary:s,historyPreserved:true,modelCalls:0}))
 }finally{await new Promise<void>(r=>server.close(()=>r()));runtime.close()}
}
