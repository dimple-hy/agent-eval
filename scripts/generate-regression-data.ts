import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
// Independent synthetic population, no development/hidden employee IDs or rows.
const records=Array.from({length:36},(_,i)=>({id:`R${7001+i}`,name:`回归样例${String(i+1).padStart(2,'0')}`,team:['产品','测试','文档'][i%3],tokens:1700+i*89,month:'2027-01'}))
writeFileSync(resolve(import.meta.dir,'../benchmarks/assets/regression-token-data-v2.json'),JSON.stringify({source:'project-authored-synthetic-regression-v2',generatedAt:'2026-12-12T00:00:00.000Z',records},null,2)+'\n')
