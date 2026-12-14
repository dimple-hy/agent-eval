import {runtimeFixtureSource,runtimeFixtureSample,RUNTIME_MUTATION_CASE,CHECKPOINT_MUTATION_CASE} from './runtime-fixtures'
import {taskProvenanceErrors} from './task-provenance'
import { Router } from "express"
import { randomUUID, createHash } from "node:crypto"
import { z } from "zod"
import { parseTaskYaml, rawAttachmentPaths } from "@octoagent-eval/task-schema"
import type { ApiContext } from "./routes"
import { METRICS, REVIEWER_TYPES, type TaskVersion, type TaskFixtureBundle } from "@octoagent-eval/protocol"
import { browserParamsSchema, minimumJudgeRating } from "@octoagent-eval/evaluator"
import { taskFixtureSnapshot, taskFixtureDefinitionHash, taskFixtureCurrent, parseTaskFixture } from "./task-fixtures"

const sourceSchema = z.object({id: z.string().trim().min(1), repository: z.string().url(), revision: z.string().min(1), license: z.string().min(1), mode: z.enum(["original", "adapted", "internal"])})
const taskImportSchema = z.object({source: sourceSchema, taskSetId: z.string().min(1), tasks: z.array(z.object({yaml: z.string(), originalId: z.string().min(1), family: z.string().trim().min(1), assets: z.array(z.object({path: z.string(), base64: z.string()})).default([])})).min(1).max(1000)})
const transitionSchema = z.object({status: z.enum(["draft", "checked", "published", "archived"]), reviewer: z.string().trim().min(1), reviewerType:z.enum(REVIEWER_TYPES).default("unspecified"), reason: z.string().trim().min(1)})

export function taskErrors(ctx: ApiContext, task: TaskVersion): string[] {
  const errors: string[] = []
  const keys = new Set<string>()
  for (const criterion of task.evaluators) {
    if (keys.has(criterion.key)) errors.push("验收项重复 " + criterion.key)
    keys.add(criterion.key)
    if (!criterion.metricId || !METRICS.some(metric => metric.id === criterion.metricId)) errors.push("缺少有效指标 " + criterion.key)
    if (!ctx.evaluators.tryGet(criterion.evaluatorId)) errors.push("未知评价器 " + criterion.evaluatorId)
    if (["vlm-judge","screenshot-judge"].includes(criterion.evaluatorId)) {
      try {minimumJudgeRating(criterion.params)} catch {errors.push(criterion.key+" minimumRating 必须为0~5的有限数值")}
    }
    if (["render-check", "browser-assert", "responsive-check", "accessibility-check", "design-system-check", "screenshot-judge"].includes(criterion.evaluatorId)) {
      const checked = browserParamsSchema.safeParse(criterion.params)
      if (!checked.success) errors.push(criterion.key + " 浏览器参数无效")
      if (criterion.evaluatorId === "browser-assert" && !(criterion.params.steps as unknown[] | undefined)?.length) errors.push(criterion.key + " 缺少交互步骤")
    }
  }
  return errors
}

export function createBenchmarkRouter(ctx: ApiContext): Router {
  const {db, store} = ctx
  const router = Router()
  db.db.exec(`CREATE TABLE IF NOT EXISTS benchmark_sources (id TEXT PRIMARY KEY, source_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS task_metadata (task_id TEXT NOT NULL, version INTEGER NOT NULL,
      source_id TEXT, original_id TEXT, family TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
      fixture_json TEXT, review_json TEXT, PRIMARY KEY(task_id,version));
    CREATE TABLE IF NOT EXISTS regression_experiments (regression_id TEXT NOT NULL, experiment_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS task_review_history (id TEXT PRIMARY KEY, task_id TEXT NOT NULL, version INTEGER NOT NULL, review_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS regression_history (id TEXT PRIMARY KEY, regression_id TEXT NOT NULL,
      status TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL, experiment_id TEXT, created_at INTEGER NOT NULL);`)

  router.get("/benchmarks", (_req, res) => {
    const tasks = db.listTaskVersions().filter(task=>task.taskSetId !== "diagnostics")
    const metadata = db.db.query("SELECT * FROM task_metadata").all() as Array<Record<string, unknown>>
    const allVersions=tasks.flatMap(task=>db.getTaskVersions(task.id)).filter(task=>task.taskSetId!=="diagnostics")
    const publishedVersions=allVersions.filter(task=>metadata.some(row=>row.task_id===task.id && row.version===task.version && row.status==="published"))
    const published=new Map<string,TaskVersion>()
    for(const task of publishedVersions)if(!published.has(task.id) || published.get(task.id)!.version<task.version)published.set(task.id,task)
    const bySet:Record<string,number>={}
    for(const task of published.values()){const key=task.taskSetId??"unknown";bySet[key]=(bySet[key]??0)+1}
    res.json({target: 120, total: tasks.length, versionCount:allVersions.length, published:published.size,publishedVersionCount:publishedVersions.length,publishedBySet:bySet,
      sets: db.listTaskSets(), sources: db.db.query("SELECT source_json FROM benchmark_sources").all().map(row => JSON.parse((row as {source_json: string}).source_json)),
      tasks: tasks.map(task => ({id: task.id, version: task.version, name: task.name, module: task.module, taskSetId: task.taskSetId,
        ...metadata.find(row => row.task_id === task.id && row.version === task.version),publishedVersion:published.get(task.id)?.version??null}))})
  })

  router.get("/tasks/:id/reviews",(req,res)=>{
    const versions=db.getTaskVersions(String(req.params.id))
    if(!versions.length){res.status(404).json({error:{message:"任务不存在"}});return}
    const version=Number(req.query.version??versions[0]!.version)
    if(!Number.isInteger(version) || version<=0){res.status(400).json({error:{message:"版本必须为正整数"}});return}
    const task=versions.find(item=>item.version===version)
    if(!task){res.status(404).json({error:{message:"任务版本不存在"}});return}
    const metadata=db.db.query("SELECT * FROM task_metadata WHERE task_id=? AND version=?").get(task.id,version)
    const history=db.db.query("SELECT id,version,review_json FROM task_review_history WHERE task_id=? AND version=? ORDER BY rowid").all(task.id,version)
    res.json({task:{id:task.id,version:task.version,name:task.name,module:task.module},metadata:metadata??{status:"draft"},history})
  })

  router.post("/benchmarks/import", (req, res) => {
    const parsed = taskImportSchema.safeParse(req.body)
    if (!parsed.success) {res.status(400).json({error: {message: parsed.error.message}}); return}
    const {source, taskSetId, tasks} = parsed.data
    const errors: string[] = []
    const seen = new Set<string>()
    const prepared = tasks.flatMap(item => {
      const parsed = parseTaskYaml(item.yaml)
      if (!parsed.task) {errors.push(...(parsed.errors ?? [])); return []}
      const task = parsed.task
      const key = JSON.stringify([task.id,task.version])
      if (seen.has(key) || db.taskVersionExists(task.id, task.version)) errors.push("任务版本已存在 " + key)
      seen.add(key)
      errors.push(...taskErrors(ctx, task))
      const assets = item.assets.map(asset => {
        if (asset.path.startsWith("/") || asset.path.split(/[\\/]/).includes("..")) errors.push("附件路径无效 " + asset.path)
        const bytes = Buffer.from(asset.base64, "base64")
        const sha256 = createHash("sha256").update(bytes).digest("hex")
        return {bytes, path: asset.path, sha256, size: bytes.length}
      })
      for (const path of rawAttachmentPaths(item.yaml)) if (!assets.some(asset => asset.path === path)) errors.push("附件缺失 " + path)
      task.attachments = assets.map(({bytes: _, ...asset}) => asset)
      errors.push(...taskProvenanceErrors(db,task,{taskSetId,family:item.family,sourceId:source.id}))
      return [{task, assets, item}]
    })
    if (errors.length) {res.status(400).json({error: {message: errors.join("\n")}}); return}
    const existing = db.db.query("SELECT source_json FROM benchmark_sources WHERE id=?").get(source.id) as {source_json: string} | null
    if (existing && existing.source_json !== JSON.stringify(source)) {res.status(409).json({error: {message: "来源版本不同，请使用新的来源 ID"}}); return}
    db.tx(() => {
      db.db.query("INSERT OR IGNORE INTO benchmark_sources VALUES (?,?)").run(source.id, JSON.stringify(source))
      db.upsertTaskSet({id: taskSetId, name: taskSetId, category: "imported", description: source.id})
      for (const {task, assets, item} of prepared) {
        for (const asset of assets) store.writeAsset(asset.sha256, asset.bytes)
        db.insertTaskVersion(task, task.attachments, task.evaluators, taskSetId)
        db.db.query("INSERT INTO task_metadata(task_id,version,source_id,original_id,family) VALUES (?,?,?,?,?)").run(task.id,task.version,source.id,item.originalId,item.family)
      }
    })
    res.status(201).json({imported: prepared.length, source})
  })

  router.post("/tasks/:id/fixtures", async (req, res, next) => {
    try {
      const schema = z.object({version: z.number().int().positive(), good: z.record(z.string()).default({}),goodTrialId:z.string().min(1).optional(), bad: z.record(z.string()).default({}), badCases: z.record(z.record(z.string())).default({})})
      const body = schema.parse(req.body)
      const task = db.getTaskVersion(String(req.params.id), body.version)
      if (!task) {res.status(404).json({error: {message: "任务不存在"}}); return}
      let runtimeSource:ReturnType<typeof runtimeFixtureSource>|undefined
      if(body.goodTrialId){
        if(Object.keys(body.good).length||[RUNTIME_MUTATION_CASE,CHECKPOINT_MUTATION_CASE].some(k=>Object.hasOwn(body.badCases,k))){res.status(400).json({error:{message:'运行时原产物不能由good替换，受控变异名称为保留值'}});return}
        try{runtimeSource=runtimeFixtureSource(db,store,task,body.goodTrialId)}catch(error){res.status(400).json({error:{message:error instanceof Error?error.message:'运行时样例无效'}});return}
        if(runtimeSource.checkpoint&&[body.bad,...Object.values(body.badCases)].some(files=>Object.keys(files).some(p=>p.startsWith('__eval_checkpoints__/')))){res.status(400).json({error:{message:'请求不能替换受保护首轮产物'}});return}
        body.good=runtimeSource.files;body.badCases[runtimeSource.descriptor.mutationCase]=runtimeSource.files
      }
      const results:TaskFixtureBundle["results"] = []
      const samples:TaskFixtureBundle["samples"] = []
      const evaluatorVersions:Record<string,string>={}
      for (const [sample, candidateFiles] of [["good", body.good], ["bad", body.bad], ...Object.entries(body.badCases).map(([key, files]) => ["bad:" + key, files] as const)] as const) {
        const runtimeSample=runtimeSource?runtimeFixtureSample(runtimeSource,candidateFiles,sample==='bad:'+runtimeSource.descriptor.mutationCase):undefined
        const files=runtimeSample?.files??candidateFiles
        for(const [path,text] of Object.entries(files)) {
          const bytes=Buffer.from(text)
          samples.push({sample,path,sha256:createHash("sha256").update(bytes).digest("hex"),size:bytes.length,ref:store.saveEvidence("fixture",bytes,"text/plain")})
        }
        for (const criterion of task.evaluators) {
          if (criterion.evaluatorId === "trace-metric") continue
          const protectedArtifacts=runtimeSample?.protectedArtifacts??[]
          const artifacts = [...Object.entries(files).filter(([path])=>!protectedArtifacts.some(a=>a.path===path)).map(([path,text]) => ({id: path, trialId: runtimeSample?.trial.id??"fixture", kind: "generated" as const, path,
            sha256: createHash("sha256").update(text).digest("hex"), size: Buffer.byteLength(text), phase: "final", source: "generated" as const, isFinal: true, mime: "text/plain"})),...protectedArtifacts]
          const evaluator=ctx.evaluators.get(criterion.evaluatorId)
          evaluatorVersions[evaluator.id]=evaluator.version
          const result = await evaluator.evaluate({task, criterion, artifacts, trace: runtimeSample?.trace??[], trial: runtimeSample?.trial??{id: "fixture"} as any,
            readArtifact: async path => {
              if (Object.hasOwn(files,path)) return Buffer.from(files[path]!)
              const asset=task.attachments.find(a=>a.path===path)
              return asset ? store.readAsset(asset.sha256) : null
            },
            saveEvidence: async (_name, bytes, mime) => store.saveEvidence("fixture", bytes, mime)})
          results.push({sample,key:criterion.key,status:result.status,evaluatorId:evaluator.id,evaluatorVersion:evaluator.version,evidence:result.evidence})
        }
      }
      const good = results.filter(row => row.sample === "good")
      const bad = results.filter(row => row.sample.startsWith("bad"))
      const requiredKeys = task.evaluators.filter(rule => rule.isRequired && rule.evaluatorId !== "trace-metric").map(rule => rule.key)
      const uncoveredRules = requiredKeys.filter(key => !bad.some(row => row.key === key && row.status === "failed"))
      const verified = uncoveredRules.length === 0 && good.length > 0 && good.every(row => row.status === "passed") && bad.some(row => row.status === "failed") && bad.every(row => row.status !== "skipped")
      const bundle:TaskFixtureBundle={verified,uncoveredRules,results,samples,evaluatorVersions,definitionHash:taskFixtureDefinitionHash(task),
        taskSnapshotRef:store.saveEvidence("fixture",taskFixtureSnapshot(task),"application/json"),at:Date.now()}
      if(runtimeSource)bundle.runtimeSource={...runtimeSource.descriptor,sourceRef:store.saveEvidence('fixture',Buffer.from(JSON.stringify(runtimeSource.descriptor)),'application/json')}
      bundle.archiveRef=store.saveEvidence("fixture",Buffer.from(JSON.stringify(bundle)),"application/json")
      db.db.query(`INSERT INTO task_metadata(task_id,version,family,fixture_json) VALUES (?,?,?,?)
        ON CONFLICT(task_id,version) DO UPDATE SET fixture_json=excluded.fixture_json`).run(task.id,task.version,task.id,JSON.stringify(bundle))
      db.db.query("UPDATE task_metadata SET status='draft',review_json=NULL WHERE task_id=? AND version=? AND status IN ('checked','published')").run(task.id, task.version)
      res.json(bundle)
    } catch (error) {next(error)}
  })

  router.patch("/tasks/:id/status", (req, res) => {
    const parsed = transitionSchema.extend({version: z.number().int().positive()}).safeParse(req.body)
    if (!parsed.success) {res.status(400).json({error: {message: "请填写版本、状态、审核人与理由"}}); return}
    const body = parsed.data
    const task = db.getTaskVersion(String(req.params.id),body.version)
    if (!task) {res.status(404).json({error: {message: "任务不存在"}}); return}
    const row = db.db.query("SELECT fixture_json,status FROM task_metadata WHERE task_id=? AND version=?").get(task.id,task.version) as {fixture_json: string | null;status: string} | null
    const fixture=parseTaskFixture(row?.fixture_json)
    if (["checked", "published"].includes(body.status) && !fixture?.verified) {
      res.status(409).json({error: {message: "请先通过正确与缺陷样例验证"}}); return
    }
    if(["checked","published"].includes(body.status)) {
      if(!taskFixtureCurrent(task,fixture!,store,ctx.evaluators,db)) {
        res.status(409).json({error:{message:"任务定义、评价器或归档证据未匹配，请重新验证并归档样例"}});return
      }
    }
    if (body.status === "published" && row?.status !== "checked") {res.status(409).json({error: {message: "任务需先进入已校验状态"}}); return}
    const review={...body,definitionHash:fixture?.definitionHash??null,fixtureRef:fixture?.archiveRef??null,at:Date.now()}
    db.tx(()=>{
      db.db.query(`INSERT INTO task_metadata(task_id,version,family,status,review_json) VALUES (?,?,?,?,?)
        ON CONFLICT(task_id,version) DO UPDATE SET status=excluded.status,review_json=excluded.review_json`).run(task.id,task.version,task.id,body.status,JSON.stringify(review))
      db.db.query("INSERT INTO task_review_history VALUES (?,?,?,?)").run(randomUUID(),task.id,task.version,JSON.stringify(review))
    })
    res.json({status: body.status})
  })
  return router
}
