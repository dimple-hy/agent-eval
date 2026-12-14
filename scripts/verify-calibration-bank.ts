import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {calibrationBankSchema,verifyCalibrationBankFiles} from '@octoagent-eval/evaluator'
const {values}=parseArgs({options:{input:{type:'string'},output:{type:'string'}}})
if(!values.input)throw Error('Specify --input bank.json')
const input=resolve(values.input),bytes=readFileSync(input),bank=calibrationBankSchema.parse(JSON.parse(bytes.toString())),issues=verifyCalibrationBankFiles(bank,dirname(input))
const report={status:issues.length?'invalid-materials':'materials-integrity-verified-not-calibrated',input,bankSha256:createHash('sha256').update(bytes).digest('hex'),total:bank.cases.length,calibration:bank.cases.filter(c=>c.split==='calibration').length,validation:bank.cases.filter(c=>c.split==='validation').length,issues,reviewerGrades:0,judgeCalls:0,approved:false,limitations:bank.limitations}
if(values.output)writeFileSync(resolve(values.output),JSON.stringify(report,null,2))
console.log(JSON.stringify(report,null,2));if(issues.length)process.exitCode=1
