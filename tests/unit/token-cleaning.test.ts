import {test,expect} from 'bun:test'
import {createHash} from 'node:crypto'
import type {Artifact,EvaluatorInput} from '@octoagent-eval/protocol'
import {deriveCleanTokens,tokenCleaningEvaluator} from '@octoagent-eval/evaluator'
const source={records:[{id:'a',name:'A',team:' ',tokens:'9',month:'m'},{id:'a',name:'ignored',team:'other',tokens:99,month:'other'},{id:'b',name:'B',team:'T',tokens:5,month:'m'},{id:'c',name:'C',team:null,tokens:-2,month:'m'}]}
const expected={records:[{id:'a',name:'A',team:'未分配',tokens:0,month:'m'},{id:'b',name:'B',team:'T',tokens:5,month:'m'},{id:'c',name:'C',team:'未分配',tokens:0,month:'m'}]}
const report={total:3,duplicatesRemoved:1,fixed:4,remainingInvalid:0}
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')
function input(data:unknown=expected,mode='records'):EvaluatorInput {
 const bytes=Buffer.from(JSON.stringify(source)),out=Buffer.from(JSON.stringify(data)),path='output.json',reference='dirty.json'
 return {task:{attachments:[{path:reference,sha256:hash(bytes),size:bytes.length}]} as EvaluatorInput['task'],trial:{id:'fixture'} as EvaluatorInput['trial'],criterion:{key:'clean',name:'clean',evaluatorId:'token-cleaning-check',metricId:'Q02',isRequired:true,weight:1,params:{path,reference,mode}},trace:[],artifacts:[{id:'output',trialId:'fixture',path,kind:'generated',source:'generated',phase:'final',isFinal:true,mime:'application/json',sha256:hash(out),size:out.length} as Artifact],readArtifact:async name=>name===reference?bytes:name===path?out:null}
}
test('先去重再修复，逐字段计数，不把数字字符串当合法Token；保留其他原值',()=>{
 expect(deriveCleanTokens(source.records)).toEqual({...expected,report})
 const rows=[{id:1,name:'A',team:'T ',tokens:0,month:'m'},{id:'1',name:'B',team:'T',tokens:2,month:'m'}]
 expect(deriveCleanTokens(rows)).toEqual({records:rows,report:{total:2,duplicatesRemoved:0,fixed:0,remainingInvalid:0}})
})
test('逐记录拒绝同数量错值/类型、错误去重策略、重复、虚构、遗漏和未修复',async()=>{
 expect((await tokenCleaningEvaluator.evaluate(input({records:[...expected.records].reverse()}))).status).toBe('passed')
 for(const records of [
  [{...expected.records[0],tokens:1},...expected.records.slice(1)],
  [{...expected.records[0],tokens:'0'},...expected.records.slice(1)],
  [{...expected.records[0],name:'ignored',team:'other',tokens:99,month:'other'},...expected.records.slice(1)],
  [expected.records[1],...expected.records.slice(1)],
  [{...expected.records[0],id:'invented'},...expected.records.slice(1)],
  expected.records.slice(1),source.records.slice(0,3),
 ])expect((await tokenCleaningEvaluator.evaluate(input({records}))).status).toBe('failed')
})
test('报告核对精确统计，缺失与伪造自报失败',async()=>{
 expect((await tokenCleaningEvaluator.evaluate(input({...report,description:'可附加解释'},'report'))).status).toBe('passed')
 for(const change of [{fixed:999},{total:4},{duplicatesRemoved:0},{remainingInvalid:'0'},{fixed:undefined}])expect((await tokenCleaningEvaluator.evaluate(input({...report,...change},'report'))).status).toBe('failed')
})
test('缺失或损坏冻结参考保持无证据；输出缺失失败，无法读取输出待核实',async()=>{
 const noReference=input();noReference.task.attachments=[];expect((await tokenCleaningEvaluator.evaluate(noReference)).status).toBe('skipped')
 const tampered=input();const original=tampered.readArtifact!;tampered.readArtifact=async p=>p==='dirty.json'?Buffer.from('{}'):original(p);expect((await tokenCleaningEvaluator.evaluate(tampered)).status).toBe('skipped')
 const missing=input();missing.artifacts=[];expect((await tokenCleaningEvaluator.evaluate(missing)).status).toBe('failed')
 const unreadable=input(),read=unreadable.readArtifact!;unreadable.readArtifact=async p=>p==='output.json'?null:read(p);expect((await tokenCleaningEvaluator.evaluate(unreadable)).status).toBe('skipped')
 for(const value of [{records:[]},{records:[{id:null}]},{records:[{id:'a',team:'T',tokens:1,month:'m'}]}]){
  const bad=input(),bytes=Buffer.from(JSON.stringify(value)),read=bad.readArtifact!;bad.task.attachments[0]!.sha256=hash(bytes);bad.readArtifact=async p=>p==='dirty.json'?bytes:read(p)
  expect((await tokenCleaningEvaluator.evaluate(bad)).status).toBe('skipped')
 }
})
