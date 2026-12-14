import { Router } from "express"
import type { ApiContext } from "./routes"

export function createOperationsRouter(ctx: ApiContext) {
  const router=Router()
  router.get('/operations',async (_req,res)=>{
    const jobs=ctx.db.db.query("SELECT id,type,status,attempts,updated_at,error_json FROM jobs WHERE status IN ('failed','active') ORDER BY updated_at DESC LIMIT 100").all()
    const outcomes=ctx.db.db.query("SELECT status,COUNT(*) AS count FROM trials GROUP BY status").all()
    const attempts=ctx.db.db.query("SELECT snapshot_json FROM trial_attempts").all() as {snapshot_json:string}[]
    let tokens=0,known=0,durationMs=0
    for(const row of attempts){
      const usage=JSON.parse(row.snapshot_json).usage
      if(typeof usage?.tokens==='number'){tokens+=usage.tokens;known++}
      if(typeof usage?.durationMs==='number')durationMs+=usage.durationMs
    }
    res.json({queue:await ctx.queue.stats(),jobs,outcomes,
      usage:{tokens:known ? tokens:null,knownAttempts:known,totalAttempts:attempts.length,durationMs},
      configuration:{octoagent:!!ctx.config.octoagent.baseURL,httpBridge:!!ctx.config.httpBridge.baseURL,
        judge:!!ctx.config.judge.model && (!!ctx.config.judge.baseURL || !!ctx.config.judge.providerConfigURL && !!ctx.config.judge.providerId),browser:ctx.config.browserExecutablePath ?? 'Google Chrome',workspaceRoot:ctx.store.workspaceRoot},
      judgeCalibration:{status:ctx.judgeCalibration?.judgeId===ctx.judgeId && !!ctx.judgeCalibration?'approved':'unverified',
        policyId:ctx.judgeCalibration?.policyId??null,issue:ctx.judgeCalibrationIssue??(ctx.judgeCalibration?.judgeId===ctx.judgeId?null:'校准策略与当前Judge未匹配')},
      evaluators:ctx.evaluators.list()})
  })
  return router
}
