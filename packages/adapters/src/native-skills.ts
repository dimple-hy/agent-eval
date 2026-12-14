import {createHash} from 'node:crypto'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,relative,join,isAbsolute,sep} from 'node:path'
export interface NativeSkillEntry {name:string;path:string;contentSha256:string}
const digest=(value:Uint8Array|string)=>createHash('sha256').update(value).digest('hex')
const namePattern=/^[a-z][a-z0-9-]{0,63}$/
export function nativeSkillEntries(skill:Record<string,unknown>):NativeSkillEntry[]|null{
 if(!Object.keys(skill).length)return []
 if(Object.keys(skill).length!==1||!Array.isArray(skill.entries)||!skill.entries.length||skill.entries.length>5)return null
 const entries:NativeSkillEntry[]=[]
 for(const e of skill.entries){if(!e||typeof e!=='object'||Object.keys(e).sort().join(',')!=='contentSha256,name,path'||typeof e.name!=='string'||!namePattern.test(e.name)||e.path!=='.agents/skills/'+e.name+'/SKILL.md'||typeof e.contentSha256!=='string'||!/^[a-f0-9]{64}$/.test(e.contentSha256))return null;entries.push({...e})}
 if(new Set(entries.map(e=>e.name)).size!==entries.length)return null
 return entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
}
export function nativeSkillExpectation(skill:Record<string,unknown>):Record<string,unknown>{const entries=nativeSkillEntries(skill);return entries?.length?{entries}:skill}
/** Deliberately narrow LF-only frontmatter subset, compatible with the native Markdown loader. */
export function nativeSkillBody(raw:string,name:string):string{
 const prefix='---\nname: '+name+'\ndescription: ',end=raw.indexOf('\n---\n',prefix.length)
 if(!raw.startsWith(prefix)||end<0||raw.includes('\r')||raw.slice(prefix.length,end).includes('\n')||!raw.slice(prefix.length,end).trim())throw Error('Skill frontmatter不在支持的冻结子集内')
 const body=raw.slice(end+5).trim();if(!body||body.length>24000)throw Error('Skill正文为空或超限');return body
}
function inside(root:string,path:string){const rel=relative(root,path);return rel!==''&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)}
export function validateNativeSkillInputs(workspace:string,manifest:Record<string,string>,entries:NativeSkillEntry[]):void{
 if(!entries.length)return
 const root=realpathSync(workspace)
 for(const entry of entries){const path=realpathSync(resolve(root,entry.path));if(!inside(root,path))throw Error('Skill路径越出试次目录')
 const bytes=readFileSync(path),text=bytes.toString('utf8');if(!Buffer.from(text).equals(bytes)||digest(bytes)!==manifest[entry.path]||digest(nativeSkillBody(text,entry.name))!==entry.contentSha256)throw Error('Skill输入或正文hash不符')}
}
/** Only native completed assistant skill ToolParts count; frontend/user declarations never do. */
export function observedNativeSkill(role:string|undefined,part:{tool?:string;type?:string;state?:unknown},workspace:string):NativeSkillEntry|null{
 if(role!=='assistant'||part.type!=='tool'||part.tool!=='skill'||!part.state||typeof part.state!=='object')return null
 const state=part.state as any,m=state.metadata
 if(state.status!=='completed'||!m||m.source==='user'||typeof m.name!=='string'||!namePattern.test(m.name)||m.name!==state.input?.name||typeof m.dir!=='string'||!isAbsolute(m.dir)||typeof state.output!=='string')return null
 try{
 const root=realpathSync(workspace),dir=realpathSync(m.dir);if(!inside(root,dir))return null
 const path=relative(root,join(dir,'SKILL.md')).split(sep).join('/');if(path!=='.agents/skills/'+m.name+'/SKILL.md')return null
 const prefix='<skill_content name="'+m.name+'">\n# Skill: '+m.name+'\n\n',marker='\n\nSkill directory (absolute path): '+m.dir+'\n',end=state.output.lastIndexOf(marker)
 if(!state.output.startsWith(prefix)||!state.output.endsWith('\n</skill_content>')||end<prefix.length)return null
 const content=state.output.slice(prefix.length,end).trim();if(!content)return null
 return {name:m.name,path,contentSha256:digest(content)}
 }catch{return null}
}

export function nativeSkillRegistrationsMatch(workspace:string,entries:NativeSkillEntry[],available:unknown):boolean{
 if(!Array.isArray(available))return false
 try{return entries.every(entry=>{const found=available.filter(r=>r?.name===entry.name);return found.length===1&&typeof found[0].location==='string'&&typeof found[0].content==='string'&&realpathSync(found[0].location)===realpathSync(resolve(workspace,entry.path))&&digest(found[0].content.trim())===entry.contentSha256})}catch{return false}
}
