// Real service registration discovery only. No session or model request is made.
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {OctoAgentClient,nativeSkillRegistrationsMatch} from '@octoagent-eval/adapters'
const parent='/private/tmp/agent-eval-skill-registration-cp064';mkdirSync(parent,{recursive:true});const workspace=mkdtempSync(join(parent,'run-')),name='agent-eval-local-'+randomUUID().slice(0,8),body='This is a project-authored discovery probe. No actions are requested.',entry={name,path:'.agents/skills/'+name+'/SKILL.md',contentSha256:createHash('sha256').update(body).digest('hex')}
const file=join(workspace,entry.path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,'---\nname: '+name+'\ndescription: Local evaluation discovery probe\n---\n'+body+'\n')
const result=await new OctoAgentClient({baseURL:'http://127.0.0.1:54705'}).skills(workspace),matched=nativeSkillRegistrationsMatch(workspace,[entry],result),summary={source:'real-native-skill-registration-only',workspace,entry,status:matched?'registered-path-and-content-verified':'registration-not-verified',sessionCreates:0,modelCalls:0,skillLoadClaimed:false,limitations:['Registration discovery is not runtime Skill tool loading','No global Skill/config files modified']}
writeFileSync('data/goal-acceptance/CP-064/registration-probe.json',JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));if(!matched)process.exitCode=1
