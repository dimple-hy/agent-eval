import {z} from 'zod'
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const file=z.object({path:z.string().min(1),sha256:digest})
export const calibrationBankSchema=z.object({
 schemaVersion:z.literal(1),source:z.literal('rendered-calibration-candidate-materials'),status:z.literal('awaiting-independent-annotations-and-real-judge-runs'),
 rubricFrozenBeforeRendering:z.literal(true),rubricSha256:digest,
 cases:z.array(z.object({
  id:z.string().regex(/^[a-f0-9]{16}$/),taskId:z.string().min(1),taskVersion:z.number().int().positive(),taskDefinitionHash:digest,
  family:z.string().min(1),split:z.enum(['calibration','validation']),category:z.enum(['obvious-good','obvious-failure','boundary-quality','interaction-defect']),hardFailure:z.boolean(),
  images:z.array(file).min(1),rubric:file,candidate:file,task:file,capture:file,context:z.string().min(1),
  annotations:z.array(z.never()).max(0),runs:z.array(z.never()).max(0),
 })).min(30),limitations:z.array(z.string()).min(1),
})
export type CalibrationBank=z.infer<typeof calibrationBankSchema>
export function verifyCalibrationBankFiles(bank:CalibrationBank,root:string):string[]{
 const issues:string[]=[],ids=new Set<string>(),families={calibration:new Set<string>(),validation:new Set<string>()},images={calibration:new Set<string>(),validation:new Set<string>()}
 const canonicalRoot=realpathSync(root)
 const check=(item:z.infer<typeof file>,label:string)=>{
  try{
   if(isAbsolute(item.path))throw Error('absolute')
   const path=realpathSync(resolve(root,item.path)),rel=relative(canonicalRoot,path)
   if(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('outside')
   if(createHash('sha256').update(readFileSync(path)).digest('hex')!==item.sha256)issues.push(label+': 文件hash不符')
  }catch{issues.push(label+': 文件缺失或超出材料目录')}
 }
 for(const c of bank.cases){
  if(ids.has(c.id))issues.push('重复案例ID:'+c.id);ids.add(c.id)
  families[c.split].add(c.family)
  if(c.rubric.sha256!==bank.rubricSha256)issues.push(c.id+': Rubric未匹配冻结版本')
  for(const image of c.images){images[c.split].add(image.sha256);check(image,c.id+'/image')}
  check(c.rubric,c.id+'/rubric');check(c.candidate,c.id+'/candidate');check(c.task,c.id+'/task');check(c.capture,c.id+'/capture')
 }
 if(bank.cases.filter(c=>c.split==='calibration').length<10)issues.push('校准候选不足10例')
 if(bank.cases.filter(c=>c.split==='validation').length<20)issues.push('独立验证候选不足20例')
 for(const name of ['obvious-good','obvious-failure','boundary-quality','interaction-defect'])if(!bank.cases.some(c=>c.split==='validation'&&c.category===name))issues.push('验证集类别缺失:'+name)
 for(const family of families.calibration)if(families.validation.has(family))issues.push('校准/验证家族泄漏:'+family)
 for(const hash of images.calibration)if(images.validation.has(hash))issues.push('校准/验证图像复用:'+hash)
 return issues
}
