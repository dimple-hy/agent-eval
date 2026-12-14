import {test,expect} from 'bun:test'
import {auditCalibrationAnnotations,calibrationAnnotationSchema} from '@octoagent-eval/evaluator'
const hash='a'.repeat(64),id='0'.repeat(16)
const review=(reviewer:string,grade=3,reviewerType='human')=>calibrationAnnotationSchema.parse({schemaVersion:1,source:'independent-calibration-annotation',bankSha256:hash,reviewer,reviewerType,independent:true,note:'TEST ONLY',at:'2026-12-12T00:00:00.000Z',annotations:[{id,grade,reason:'TEST ONLY rationale'}]})
test('完整双人标注只提供合议资格，分歧保留原理由且不自动决定等级',()=>{
 const result=auditCalibrationAnnotations(hash,[id],[review('one'),review('two',4)])
 expect(result.issues).toEqual([]);expect(result.eligibleForHumanConsensus).toBe(true)
 expect(result.disagreements).toEqual([{id,grades:[3,4],reasons:['TEST ONLY rationale','TEST ONLY rationale']}])
 expect(result.status).toBe('annotation-package-verified-not-calibrated')
})
test('AI参考可归档但不进入双人工合议资格，身份大小写和全角不能绕过重复检查',()=>{
 expect(auditCalibrationAnnotations(hash,[id],[review('one'),review('two',3,'ai')]).eligibleForHumanConsensus).toBe(false)
 expect(auditCalibrationAnnotations(hash,[id],[review('ONE'),review('ｏｎｅ')]).issues.some(s=>s.includes('身份重复'))).toBe(true)
})
test('错材料、缺失、未知、重复案例和单份标注均拒绝',()=>{
 const r=review('one');r.bankSha256='b'.repeat(64);r.annotations.push({...r.annotations[0]!},{id:'1'.repeat(16),grade:0,reason:'TEST ONLY'})
 const result=auditCalibrationAnnotations(hash,[id,'2'.repeat(16)],[r])
 for(const text of ['两份','hash','重复标注','未知案例','缺少标注'])expect(result.issues.some(s=>s.includes(text))).toBe(true)
 expect(result.eligibleForHumanConsensus).toBe(false)
})
test('空理由、非整数、无独立声明和空白身份不能导入',()=>{
 for(const change of [{reviewer:' '},{independent:false},{annotations:[{id,grade:3.5,reason:'x'}]},{annotations:[{id,grade:3,reason:' '}]}])expect(calibrationAnnotationSchema.safeParse({...review('one'),...change}).success).toBe(false)
})
