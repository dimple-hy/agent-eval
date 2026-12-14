import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { CalibrationManifest } from "./calibration"

/** Integrity checks; reviewer independence and model-call provenance still require business review. */
export function verifyCalibrationFiles(manifest: CalibrationManifest, root: string): string[] {
  const issues: string[] = []
  const read = (item:{path:string;sha256:string}, label:string) => {
    try {
      const bytes=readFileSync(resolve(root,item.path))
      if(createHash("sha256").update(bytes).digest("hex")!==item.sha256){issues.push(label+": 文件哈希不符");return null}
      return bytes
    } catch {issues.push(label+": 文件不可读取");return null}
  }
  for(const row of manifest.cases) {
    read(row.rubric,row.id+"/rubric")
    for(const image of row.images)read(image,row.id+"/image")
    for(const run of row.runs) {
      const bytes=read(run.response,row.id+"/"+run.id)
      if(!bytes)continue
      try {
        const raw=JSON.parse(bytes.toString("utf8"))
        const rating=raw.choices?JSON.parse(raw.choices[0].message.content):raw
        if(rating.rating!==run.rating || (rating.ratingMax??5)!==run.ratingMax)issues.push(`${row.id}/${run.id}: 原始响应与记录评分不符`)
      } catch {issues.push(`${row.id}/${run.id}: 响应不是可解析的Judge评分JSON`)}
    }
  }
  return issues
}

export interface JudgeCalibrationApproval {
  policyId: string
  judgeId: string
  rubricHashes: string[]
  auditSha256: string
}
