import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createBuiltinRegistry,createStubJudgeClient} from '@octoagent-eval/evaluator'
import type {EvaluatorInput} from '@octoagent-eval/protocol'
const output=resolve('data/goal-acceptance/CP-012/style-targets');mkdirSync(output,{recursive:true})
const evaluator=createBuiltinRegistry({judge:createStubJudgeClient('skip')}).get('design-system-check')
const results=[]
for(const [sample,html] of [['missing','<body>missing main</body>'],['duplicate','<main></main><main></main>']] as const){
 const result=await evaluator.evaluate({task:{} as any,criterion:{key:'theme',name:'公开样式契约',evaluatorId:'design-system-check',weight:1,isRequired:true,params:{expectedStyles:[{selector:'main',property:'background-color',value:'rgb(255, 255, 255)'}]}},artifacts:[],trace:[],trial:{id:'style-target-test'} as EvaluatorInput['trial'],readArtifact:async()=>Buffer.from(html),saveEvidence:async(name,bytes)=>{const file=`${sample}-${name}`;writeFileSync(join(output,file),bytes);return file}} as EvaluatorInput)
 assert.equal(result.status,'failed')
 assert(result.evidence?.some(item=>item.type==='assert'))
 results.push({sample,version:evaluator.version,result})
}
writeFileSync(join(output,'summary.json'),JSON.stringify({status:'passed',source:'real-chrome-style-target-regression',results},null,2))
console.log('Style target regression: passed')
