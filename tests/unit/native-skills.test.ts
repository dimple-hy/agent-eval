import {test,expect} from 'bun:test'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {nativeSkillEntries,nativeSkillBody,validateNativeSkillInputs,nativeSkillRegistrationsMatch,observedNativeSkill,OctoAgentAdapter,OctoAgentClient} from '@octoagent-eval/adapters'
const hash=(s:string)=>createHash('sha256').update(s).digest('hex'),body='TEST ONLY skill body',raw='---\nname: test-skill\ndescription: TEST ONLY\n---\n'+body+'\n',entry={name:'test-skill',path:'.agents/skills/test-skill/SKILL.md',contentSha256:hash(body)}
function setup(){const root=mkdtempSync(join(tmpdir(),'eval-skill-')),file=join(root,entry.path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,raw);return {root,file,dir:dirname(file),cleanup:()=>rmSync(root,{recursive:true,force:true})}}
const part=(dir:string,content=body)=>({type:'tool',tool:'skill',state:{status:'completed',input:{name:entry.name},metadata:{name:entry.name,dir},output:'<skill_content name="test-skill">\n# Skill: test-skill\n\n'+content+'\n\nSkill directory (absolute path): '+dir+'\nAll listed paths are native absolute filesystem paths.\n<skill_files>\n</skill_files>\n</skill_content>'}})
test('冻结Skill格式、路径、原文件和正文hash，不允许路径越界/重复或伪造内容',()=>{
 const f=setup();try{
 expect(nativeSkillEntries({entries:[entry]})).toEqual([entry]);expect(nativeSkillBody(raw,entry.name)).toBe(body);expect(()=>validateNativeSkillInputs(f.root,{[entry.path]:hash(raw)},[entry])).not.toThrow()
 expect(nativeSkillEntries({entries:[entry,entry]})).toBeNull();expect(nativeSkillEntries({entries:[{...entry,path:'../SKILL.md'}]})).toBeNull()
 expect(()=>validateNativeSkillInputs(f.root,{[entry.path]:hash('changed')},[entry])).toThrow()
 expect(()=>validateNativeSkillInputs(f.root,{[entry.path]:hash(raw)},[{...entry,contentSha256:hash('changed')}])).toThrow()
 }finally{f.cleanup()}
})
test('真实助手Skill工具完成结果独立提取，user激活/文本声明/错误路径不算加载',()=>{
 const f=setup();try{
 const good=part(f.dir);expect(observedNativeSkill('assistant',good,f.root)).toEqual(entry)
 expect(observedNativeSkill('user',good,f.root)).toBeNull();expect(observedNativeSkill('assistant',{...good,type:'text'},f.root)).toBeNull()
 expect(observedNativeSkill('assistant',{...good,state:{...good.state,metadata:{...good.state.metadata,source:'user'}}},f.root)).toBeNull()
 expect(observedNativeSkill('assistant',{...good,state:{...good.state,status:'error'}},f.root)).toBeNull()
 expect(observedNativeSkill('assistant',part(f.root),f.root)).toBeNull();expect(observedNativeSkill('assistant',part(f.dir,'OTHER'),f.root)?.contentSha256).toBe(hash('OTHER'))
 expect(nativeSkillRegistrationsMatch(f.root,[entry],[{name:entry.name,location:f.file,content:body}])).toBe(true)
 expect(nativeSkillRegistrationsMatch(f.root,[entry],[{name:entry.name,location:f.file,content:'OTHER'}])).toBe(false)
 }finally{f.cleanup()}
})
test('符号链接越出试次目录和缺失冻结文件都在模型请求前拒绝',()=>{
 const f=setup(),outside=mkdtempSync(join(tmpdir(),'eval-skill-outside-'));try{
 rmSync(f.dir,{recursive:true});writeFileSync(join(outside,'SKILL.md'),raw);symlinkSync(outside,f.dir)
 expect(()=>validateNativeSkillInputs(f.root,{[entry.path]:hash(raw)},[entry])).toThrow()
 }finally{f.cleanup();rmSync(outside,{recursive:true,force:true})}
})
test('适配器端到端绑定注册路径/正文并仅回读真实工具内容，篡改注册不提交会话',async()=>{
 for(const valid of [true,false]){const f=setup();try{
 const requests:string[]=[],agent={name:'TEST',modelId:'TEST-model',modelProviderId:'TEST',harness:{agent:'TEST-agent'},skill:{entries:[entry]}},fetchImpl=(async(url:any,init:any)=>{const path=new URL(String(url)).pathname;requests.push(path)
 if(path==='/agent')return Response.json([{name:'TEST-agent',mode:'primary',permission:[{permission:'*',pattern:'*',action:'allow'}]}])
 if(path==='/skill')return Response.json([{name:entry.name,location:f.file,content:valid?body:'OTHER'}])
 if(path==='/session')return Response.json({id:'TEST'})
 if(path.endsWith('/prompt_async')){expect(JSON.parse(init.body).parts[0].text).toContain('skill工具');expect(JSON.parse(init.body).agent).toBe('TEST-agent');return new Response(null,{status:204})}
 if(path==='/session/status')return Response.json({})
 if(path.endsWith('/message'))return Response.json([{info:{id:'a',role:'assistant',providerID:'TEST',modelID:'TEST-model',agent:'TEST-agent',finish:'stop'},parts:[part(f.dir)]}])
 return new Response('',{status:404})}) as unknown as typeof fetch
 const result=await new OctoAgentAdapter(new OctoAgentClient({baseURL:'http://test.invalid',fetchImpl}),{pollIntervalMs:1,idlePollsBeforeDone:1}).run({agent,workspaceDir:f.root,variables:{},inputManifest:{[entry.path]:hash(raw)},task:{name:'TEST',prompt:'TEST ONLY',execution:{interaction:'single-turn'},budget:{}},emit:()=>{},signal:AbortSignal.timeout(2000)} as any)
 expect(result.status).toBe(valid?'completed':'failed');if(valid){expect(result.actualConfig?.skill).toEqual({entries:[entry]});expect(result.actualConfig?.skillReadbackSource).toBe('native-local-skill-tool-content')}else{expect(requests).toEqual(['/agent','/skill']);expect(result.agentError?.kind).toBe('invalid_config')}
 }finally{f.cleanup()}}
})
