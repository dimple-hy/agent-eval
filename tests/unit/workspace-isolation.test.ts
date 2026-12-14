import {test,expect} from 'bun:test'
import {mkdtempSync,mkdirSync,rmSync,symlinkSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createTestEnv} from '../helpers'
import {ArtifactStore} from '../../apps/server/src/storage'
import {runPreflight} from '../../apps/server/src/preflight'
import {loadConfig} from '../../apps/server/src/config'
test('可外置执行目录，归档仍在数据根，历史存储默认路径兼容',()=>{
 const root=mkdtempSync(join(tmpdir(),'eval-workspace-store-'))
 try{
  const data=join(root,'data'),external=join(root,'execution'),store=new ArtifactStore(data,external)
  expect(store.workspaceDir('trial')).toBe(join(external,'trial'))
  const ref=store.saveEvidence('trial',Buffer.from('proof'),'text/plain');expect(ref).toMatch(/evidence/)
  expect(new ArtifactStore(data,external).readEvidence('trial',ref.split('/').at(-1)!)?.bytes.toString()).toBe('proof')
  expect(new ArtifactStore(data).workspaceDir('old')).toBe(join(data,'workspaces/old'))
  const c=loadConfig({EVAL_DATA_DIR:data,EVAL_WORKSPACE_ROOT:external});expect(c.workspaceRoot).toBe(external)
 }finally{rmSync(root,{recursive:true,force:true})}
})
test('正式拒绝仓库内/符号链接伪装工作区；调试警告；外置实际读写通过',async()=>{
 const env=createTestEnv(),root=mkdtempSync(join(tmpdir(),'eval-workspace-gate-'))
 try{
  expect((await env.request.get('/api/operations')).body.configuration.workspaceRoot).toBe(env.runtime.store.workspaceRoot)
  const repo=join(root,'repo'),external=join(root,'outside');mkdirSync(repo);mkdirSync(external)
  const normal=env.runtime.db.listAgentConfigs()[0]!,agent={...normal,id:randomUUID(),adapter:'octoagent' as const};env.runtime.db.insertAgentConfig(agent)
  const draft={mode:'formal' as const,taskVersionIds:[],variants:[{label:'real',agentConfigId:agent.id}]}
  const check=async(path:string,mode:'formal'|'debug'='formal')=>{
   const ctx={...env.runtime.ctx,config:{...env.runtime.config,repoRoot:repo},store:new ArtifactStore(join(root,'data'),path)}
   return (await runPreflight(ctx,{...draft,mode})).checks.find(c=>c.key==='workspace.isolation')
  }
  const inside=join(repo,'trials')
  expect((await check(inside))?.status).toBe('failed')
  expect((await check(inside,'debug'))?.status).toBe('warning')
  expect((await check(external))?.status).toBe('passed')
  const link=join(root,'fake-outside');symlinkSync(inside,link);expect((await check(link))?.status).toBe('failed')
  writeFileSync(join(external,'durable-attempt.txt'),'keep');await check(external);expect(readFileSync(join(external,'durable-attempt.txt'),'utf8')).toBe('keep')
 }finally{env.cleanup();rmSync(root,{recursive:true,force:true})}
})
