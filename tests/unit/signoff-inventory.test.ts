import {test,expect} from 'bun:test'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {verifyJudgeSignoffInventory,calibrationSchema} from '@octoagent-eval/evaluator'
const hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex')
function fixture(){
 const parent=mkdtempSync(join(tmpdir(),'eval-signoff-')),root=join(parent,'package');mkdirSync(root);mkdirSync(join(root,'reviewer-materials'))
 const paths=['evidence.json','reviewer-materials/review.html','reviewer-materials/reviewer-1-blank.json','reviewer-materials/reviewer-2-blank.json'],files=paths.map(path=>{const bytes='TEST ONLY file '+path;writeFileSync(join(root,path),bytes);return {path,sha256:hash(bytes),size:Buffer.byteLength(bytes)}})
 const inventory={source:'judge-signoff-package-inventory',status:'pending-human-review-not-approved',files},save=()=>{const bytes=JSON.stringify(inventory);writeFileSync(join(root,'inventory.json'),bytes);writeFileSync(join(root,'inventory.sha256'),hash(bytes))};save();return {parent,root,inventory,save,clean:()=>rmSync(parent,{recursive:true,force:true})}
}
test('文件完整性不是正式校准；批准状态不能混入待签审清单',()=>{const f=fixture();try{expect(verifyJudgeSignoffInventory(f.root)).toEqual([]);expect(calibrationSchema.safeParse(f.inventory).success).toBe(false);f.inventory.status='approved';f.save();expect(verifyJudgeSignoffInventory(f.root)).not.toEqual([])}finally{f.clean()}})
test('清单/文件篡改、大小、重复及缺少必要项均被发现',()=>{const f=fixture();try{
 writeFileSync(join(f.root,'inventory.sha256'),'0'.repeat(64));expect(verifyJudgeSignoffInventory(f.root)).toContain('清单hash不匹配');f.save()
 writeFileSync(join(f.root,'evidence.json'),'tampered');expect(verifyJudgeSignoffInventory(f.root).some(s=>s.includes('文件hash'))).toBe(true)
 f.inventory.files[1]!.size++;f.inventory.files.push({...f.inventory.files[1]!});f.inventory.files=f.inventory.files.filter(r=>!r.path.endsWith('reviewer-2-blank.json'));f.save();const issues=verifyJudgeSignoffInventory(f.root);for(const text of ['文件大小','重复文件','缺少必要文件'])expect(issues.some(s=>s.includes(text))).toBe(true)
 }finally{f.clean()}})
test('路径与符号链接不能越出签审包，即使内容hash匹配',()=>{const f=fixture();try{const text='TEST ONLY outside';writeFileSync(join(f.parent,'outside'),text);symlinkSync(join(f.parent,'outside'),join(f.root,'linked'));for(const path of ['../outside',join(f.parent,'outside'),'linked']){f.inventory.files.push({path,sha256:hash(text),size:text.length});f.save();expect(verifyJudgeSignoffInventory(f.root).some(s=>s.includes('越出'))).toBe(true);f.inventory.files.pop()}}finally{f.clean()}})
