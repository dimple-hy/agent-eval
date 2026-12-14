import {z} from 'zod'
export const calibrationAnnotationSchema=z.object({
 schemaVersion:z.literal(1),source:z.literal('independent-calibration-annotation'),bankSha256:z.string().regex(/^[a-f0-9]{64}$/),
 reviewer:z.string().trim().min(1),reviewerType:z.enum(['human','ai']),independent:z.literal(true),note:z.string(),at:z.string().datetime(),
 annotations:z.array(z.object({id:z.string().regex(/^[a-f0-9]{16}$/),grade:z.number().int().min(0).max(5),reason:z.string().trim().min(1)})).min(1),
})
export type CalibrationAnnotation=z.infer<typeof calibrationAnnotationSchema>
/** Identity and independence remain declarations, never authenticated by this audit. */
export function auditCalibrationAnnotations(bankSha256:string,caseIds:string[],reviews:CalibrationAnnotation[]){
 const issues:string[]=[],expected=new Set(caseIds),identities=new Set<string>()
 if(expected.size!==caseIds.length)issues.push('材料案例ID重复')
 if(reviews.length!==2)issues.push('需要两份独立标注')
 for(const review of reviews){
  const identity=review.reviewer.normalize('NFKC').trim().toLocaleLowerCase()
  if(identities.has(identity))issues.push('评审身份重复:'+review.reviewer)
  identities.add(identity)
  if(review.bankSha256!==bankSha256)issues.push('材料hash不匹配:'+review.reviewer)
  const seen=new Set<string>()
  for(const row of review.annotations){
   if(seen.has(row.id))issues.push('重复标注:'+review.reviewer+'/'+row.id)
   if(!expected.has(row.id))issues.push('未知案例:'+review.reviewer+'/'+row.id)
   seen.add(row.id)
  }
  for(const id of expected)if(!seen.has(id))issues.push('缺少标注:'+review.reviewer+'/'+id)
 }
 const disagreements=reviews.length===2?caseIds.flatMap(id=>{
  const a=reviews[0]!.annotations.find(r=>r.id===id),b=reviews[1]!.annotations.find(r=>r.id===id)
  return a&&b&&a.grade!==b.grade?[{id,grades:[a.grade,b.grade],reasons:[a.reason,b.reason]}]:[]
 }):[]
 const humanOnly=reviews.length===2&&reviews.every(r=>r.reviewerType==='human')
 return {status:issues.length?'invalid-annotation-package':'annotation-package-verified-not-calibrated',issues,caseCount:caseIds.length,reviewCount:reviews.length,humanOnly,
  eligibleForHumanConsensus:issues.length===0&&humanOnly,disagreements,
  limitations:['身份及独立性仅本人声明，未认证','AI参考标注不能作为双人工正式校准证据','分歧未自动合议；未生成Judge结果或批准策略']}
}
