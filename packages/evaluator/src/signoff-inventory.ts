import {z} from 'zod'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
const schema=z.object({source:z.literal('judge-signoff-package-inventory'),status:z.literal('pending-human-review-not-approved'),files:z.array(z.object({path:z.string().min(1),sha256:z.string().regex(/^[a-f0-9]{64}$/),size:z.number().int().nonnegative()})).min(1)})
/** File integrity only. This does not certify model provenance, reviewer identities or policy approval. */
export function verifyJudgeSignoffInventory(root:string):string[]{
 const issues:string[]=[],seen=new Set<string>()
 try{
  const canonicalRoot=realpathSync(root),bytes=readFileSync(resolve(root,'inventory.json'))
  if(hash(bytes)!==readFileSync(resolve(root,'inventory.sha256'),'utf8').trim())issues.push('清单hash不匹配')
  const inventory=schema.parse(JSON.parse(bytes.toString()))
  for(const item of inventory.files){
   if(seen.has(item.path))issues.push('重复文件路径:'+item.path);seen.add(item.path)
   try{
    if(isAbsolute(item.path)||item.path.split(/[\\/]/).includes('..'))throw Error('Invalid path')
    const path=realpathSync(resolve(root,item.path)),rel=relative(canonicalRoot,path)
    if(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Outside root')
    const bytes=readFileSync(path)
    if(hash(bytes)!==item.sha256)issues.push('文件hash不匹配:'+item.path)
    if(bytes.length!==item.size)issues.push('文件大小不匹配:'+item.path)
   }catch{issues.push('文件缺失或越出签审包:'+item.path)}
  }
  for(const path of ['evidence.json','reviewer-materials/review.html','reviewer-materials/reviewer-1-blank.json','reviewer-materials/reviewer-2-blank.json'])if(!seen.has(path))issues.push('缺少必要文件:'+path)
 }catch{issues.push('签审清单缺失或结构无效')}
 return issues
}
