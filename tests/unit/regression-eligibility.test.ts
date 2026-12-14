import {createLegacyDesignEnv as createTestEnv} from '../legacy-design-env'
import {test,expect} from 'bun:test'
import {drainQueue} from '../helpers'
test('退化确认仅接受同策略的可信失败或正式分数下降，拒绝待核实与非退化',async()=>{
 const env=createTestEnv()
 try{
  const normal=env.runtime.db.listAgentConfigs().find(a=>a.name==='Demo Agent·正常')!
  const broken=env.runtime.db.listAgentConfigs().find(a=>a.name==='Demo Agent·执行失败')!
  const created=await env.request.post('/api/experiments').send({name:'eligibility',type:'ab',taskVersionIds:['DESIGN-L2-002'],variants:[{label:'A',agentConfigId:normal.id},{label:'B',agentConfigId:normal.id},{label:'C',agentConfigId:broken.id}]})
  expect(created.status).toBe(201)
  const id=created.body.experiment.id
  await env.request.post(`/api/experiments/${id}/start`);await drainQueue(env.runtime)
  const pairs=(await env.request.get(`/api/analysis/experiments/${id}/compare`)).body.pairs
  const same=pairs.find((p:any)=>p.candidateVerdict==='passed'),failure=pairs.find((p:any)=>p.candidateVerdict==='failed')
  expect(same).toBeDefined();expect(failure).toBeDefined()
  const confirm=(pair:any)=>env.request.post('/api/regressions').send({baselineId:pair.baselineId,candidateId:pair.candidateId,reason:'test actual eligibility'})
  const row=env.runtime.db.db.query('SELECT id,report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1').get(same.candidateId) as {id:string,report_json:string}
  const original=JSON.parse(row.report_json)
  // Demo timing metrics can differ by milliseconds. Explicitly construct the equal-score case.
  const baseline=env.runtime.db.db.query('SELECT report_json FROM evaluation_runs WHERE trial_id=? ORDER BY rowid DESC LIMIT 1').get(same.baselineId) as {report_json:string}
  original.score=JSON.parse(baseline.report_json).score
  const change=(patch:Record<string,unknown>)=>env.runtime.db.db.query('UPDATE evaluation_runs SET report_json=? WHERE id=?').run(JSON.stringify({...original,...patch}),row.id)
  change({})
  expect((await confirm(same)).status).toBe(400)
  expect((await confirm(failure)).status).toBe(200)
  for(const patch of [{verdict:'unverified',formal:false,score:0},{policyHash:'different',score:0},{formal:false,score:0},{score:null},{score:Number.MAX_VALUE}]){
   change(patch);expect((await confirm(same)).status).toBe(400)
  }
  change({score:original.score-5})
  expect((await confirm(same)).status).toBe(200)
  const stored=(await env.request.get('/api/regressions')).body.items
  expect(stored).toHaveLength(2)
 }finally{env.cleanup()}
})
