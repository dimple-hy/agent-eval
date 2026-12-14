import {nativeSkillEntries} from './native-skills'
import {createHash} from 'node:crypto'
export function systemDigest(system:string){return createHash('sha256').update(system).digest('hex')}
function supported(h:Record<string,unknown>):boolean{return Object.keys(h).every(k=>['system','agent'].includes(k))&&(!Object.hasOwn(h,'system')||typeof h.system==='string'&&h.system.trim().length>0&&h.system.length<=12000)&&(!Object.hasOwn(h,'agent')||typeof h.agent==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(h.agent))}
export function nativeSystemOverride(h:Record<string,unknown>):string|undefined{return supported(h)&&typeof h.system==='string'?h.system:undefined}
export function nativeAgentOverride(h:Record<string,unknown>):string|undefined{return supported(h)&&typeof h.agent==='string'?h.agent:undefined}
export function nativeHarnessExpectation(h:Record<string,unknown>):Record<string,unknown>{if(!supported(h))return h;const system=nativeSystemOverride(h),agent=nativeAgentOverride(h);return {...(agent?{agent}:{}),...(system?{systemSha256:systemDigest(system)}:{})}}
export function unsupportedNativeConfig(agent:{harness:Record<string,unknown>;skill:Record<string,unknown>},variables:Record<string,unknown>):string[]{
 const fields:string[]=[],skills=nativeSkillEntries(agent.skill)
 if(!supported(agent.harness))fields.push('harness')
 if(skills===null)fields.push('skill')
 if(skills?.length&&!nativeAgentOverride(agent.harness))fields.push('harness.agent-for-skill')
 if(Object.keys(variables).length)fields.push('variables')
 return fields
}
function match(pattern:unknown,value:string):boolean|null{
 if(typeof pattern!=='string'||/[?\[\]{}\\]/.test(pattern))return null
 const escaped=pattern.split('*').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')
 return new RegExp('^'+escaped+'$').test(value)
}
/** Conservative ordered permission check, same last-match ordering as native permission/evaluate. */
export function nativeAgentEligibility(available:unknown,name:string,skillNames:string[]){
 const rows=Array.isArray(available)?available.filter(a=>a?.name===name):[]
 if(rows.length!==1||rows[0].hidden===true||!['primary','all'].includes(rows[0].mode))return {ok:false,reason:'原生Agent不存在、隐藏或不允许直接选择',decisions:[]}
 const decisions=skillNames.map(skill=>{let action='ask';for(const r of Array.isArray(rows[0].permission)?rows[0].permission:[]){const p=match(r.permission,'skill'),q=match(r.pattern,skill);if(p===false||q===false)continue;action=p===null||q===null?'unknown':['allow','deny','ask'].includes(r.action)?r.action:'unknown'}return {skill,action}})
 return {ok:decisions.every(d=>d.action==='allow'),reason:decisions.every(d=>d.action==='allow')?'原生Agent及Skill权限已核对':'所选原生Agent没有明确允许全部Skill工具请求',decisions}
}
