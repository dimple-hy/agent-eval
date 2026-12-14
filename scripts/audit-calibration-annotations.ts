import {readFileSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {calibrationBankSchema,verifyCalibrationBankFiles,calibrationAnnotationSchema,auditCalibrationAnnotations} from '@octoagent-eval/evaluator'
const {values}=parseArgs({options:{bank:{type:'string'},review:{type:'string',multiple:true},output:{type:'string'}}})
if(!values.bank||!values.review?.length)throw Error('Required: --bank bank.json --review first.json --review second.json')
const bankFile=resolve(values.bank),bytes=readFileSync(bankFile),bank=calibrationBankSchema.parse(JSON.parse(bytes.toString()))
const issues=verifyCalibrationBankFiles(bank,dirname(bankFile));if(issues.length)throw Error('Bank integrity failed: '+issues.join('; '))
const hash=(v:Buffer)=>createHash('sha256').update(v).digest('hex')
const inputs=values.review.map(path=>{const bytes=readFileSync(resolve(path));return {bytes,sha256:hash(bytes),data:calibrationAnnotationSchema.parse(JSON.parse(bytes.toString()))}})
const audit=auditCalibrationAnnotations(hash(bytes),bank.cases.map(c=>c.id),inputs.map(i=>i.data))
const parent=resolve(values.output??'data/judge-calibration/annotation-audits');mkdirSync(parent,{recursive:true});const output=mkdtempSync(join(parent,'run-'))
inputs.forEach((input,i)=>writeFileSync(join(output,'review-'+(i+1)+'.json'),input.bytes))
writeFileSync(join(output,'summary.json'),JSON.stringify({...audit,bankSha256:hash(bytes),reviews:inputs.map((i,n)=>({path:'review-'+(n+1)+'.json',sha256:i.sha256})),at:new Date().toISOString()},null,2))
console.log(JSON.stringify({status:audit.status,issues:audit.issues,disagreements:audit.disagreements.length,output}));if(audit.issues.length)process.exitCode=1
