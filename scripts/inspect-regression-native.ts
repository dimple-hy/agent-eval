import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
const root=resolve(import.meta.dir,'..'),summary=JSON.parse(readFileSync(join(root,'data/regression-acceptance/run-R5meBe/summary.json'),'utf8')),results=[]
for(const trial of summary.trials){
 const directory=trial.workspaceDir;assert(directory.startsWith('/private/tmp/agent-eval-execution/cp-033/'))
 const get=async(path:string)=>{const res=await fetch('http://127.0.0.1:54705'+path,{headers:{'x-opencode-directory':directory},signal:AbortSignal.timeout(10000)});assert(res.ok,'Native GET HTTP '+res.status);return res.json() as Promise<any>}
 const sessions=await get('/session'),owned=sessions.filter((s:any)=>s.directory===directory&&s.title==='弹窗确认与取消');assert.equal(owned.length,1,'Expected exactly one owned session')
 const messages=await get('/session/'+encodeURIComponent(owned[0].id)+'/message?limit=100')
 assert(Array.isArray(messages))
 results.push({trialId:trial.trialId,directory,sessionCount:owned.length,messages:messages.map((m:any)=>({role:m.info?.role,infoKeys:Object.keys(m.info??{}),created:m.info?.time?.created,completed:m.info?.time?.completed,finish:m.info?.finish??null,errorName:m.info?.error?.name??null,providerID:m.info?.providerID??null,modelID:m.info?.modelID??null,tokens:m.info?.tokens??null,parts:(m.parts??[]).map((p:any)=>({type:p.type,tool:p.tool??null,status:p.state?.status??null,textLength:typeof p.text==='string'?p.text.length:null,started:p.state?.time?.start??null,ended:p.state?.time?.end??null}))}))})
}
writeFileSync(join(root,'data/goal-acceptance/CP-034/native-metadata.json'),JSON.stringify({source:'readonly-owned-native-session-metadata',at:new Date().toISOString(),results,limitations:['Read after cancellation; completion/error may be caused by cancellation','No text, tool arguments/outputs, arbitrary error bodies or credentials saved','No new model calls']},null,2));console.log(JSON.stringify(results.map(r=>({trialId:r.trialId,messages:r.messages}))))
