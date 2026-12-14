import {test,expect} from 'bun:test'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {calibrationBankSchema,verifyCalibrationBankFiles,calibrationSchema,type CalibrationBank} from '@octoagent-eval/evaluator'
function fixture(){
 const parent=mkdtempSync(join(tmpdir(),'eval-bank-fixture-')),root=join(parent,'bank');mkdirSync(root)
 const file=(path:string,text:string)=>{writeFileSync(join(root,path),text);return {path,sha256:createHash('sha256').update(text).digest('hex')}}
 const rubric=file('rubric.md','TEST ONLY rubric'),candidate=file('candidate.txt','TEST ONLY source'),task=file('task.json','{}'),capture=file('capture.json','{}')
 const categories=['obvious-good','obvious-failure','boundary-quality','interaction-defect'] as const
 const cases=Array.from({length:30},(_,i)=>({id:i.toString(16).padStart(16,'0'),taskId:'TEST-'+i,taskVersion:1,taskDefinitionHash:'a'.repeat(64),family:i<10?'test-cal':'test-validation',split:i<10?'calibration':'validation',category:categories[i%4],hardFailure:i%4===1,images:[file('image-'+i+'.png','TEST ONLY image bytes '+i)],rubric,candidate,task,capture,context:'TEST ONLY',annotations:[],runs:[]}))
 const bank=calibrationBankSchema.parse({schemaVersion:1,source:'rendered-calibration-candidate-materials',status:'awaiting-independent-annotations-and-real-judge-runs',rubricFrozenBeforeRendering:true,rubricSha256:rubric.sha256,cases,limitations:['TEST ONLY fixture; not a real rendered bank']})
 return {parent,root,bank,clean:()=>rmSync(parent,{recursive:true,force:true})}
}
test('材料完整性与正式校准分离，空白案例不能冒充已标注或真实复评',()=>{
 const f=fixture()
 try{
  expect(verifyCalibrationBankFiles(f.bank,f.root)).toEqual([])
  expect(calibrationSchema.safeParse(f.bank).success).toBe(false)
  expect(calibrationBankSchema.safeParse({...f.bank,status:'approved'}).success).toBe(false)
  const c={...f.bank.cases[0]!,annotations:[{reviewer:'fake',grade:0}]}
  expect(calibrationBankSchema.safeParse({...f.bank,cases:[c,...f.bank.cases.slice(1)]}).success).toBe(false)
 }finally{f.clean()}
})
test('篡改文件、跨集家族/图像复用和重复ID均使材料校验失败',()=>{
 const f=fixture()
 try{
  writeFileSync(join(f.root,f.bank.cases[0]!.images[0]!.path),'tampered')
  expect(verifyCalibrationBankFiles(f.bank,f.root).some(x=>x.includes('hash不符'))).toBe(true)
  const clone=structuredClone(f.bank);clone.cases[10]!.family=clone.cases[0]!.family;clone.cases[10]!.images=clone.cases[0]!.images;clone.cases[10]!.id=clone.cases[0]!.id
  const issues=verifyCalibrationBankFiles(clone,f.root)
  expect(issues.some(x=>x.includes('家族泄漏'))).toBe(true);expect(issues.some(x=>x.includes('图像复用'))).toBe(true);expect(issues.some(x=>x.includes('重复案例'))).toBe(true)
 }finally{f.clean()}
})
test('文件路径和符号链接不能越出独立材料目录，即使hash匹配',()=>{
 const f=fixture()
 try{
  const bytes='owned test file outside package',outside=join(f.parent,'outside.txt');writeFileSync(outside,bytes)
  const hash=createHash('sha256').update(bytes).digest('hex')
  for(const path of ['../outside.txt',outside,'linked.txt']){
   if(path==='linked.txt')symlinkSync(outside,join(f.root,path))
   const clone=structuredClone(f.bank);clone.cases[0]!.candidate={path,sha256:hash}
   expect(verifyCalibrationBankFiles(clone,f.root).some(x=>x.includes('超出材料目录'))).toBe(true)
  }
 }finally{f.clean()}
})
