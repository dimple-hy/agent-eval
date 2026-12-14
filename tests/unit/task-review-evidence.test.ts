import {createLegacyDesignEnv as createTestEnv} from '../legacy-design-env'
import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { rmSync } from "node:fs"
import { join } from "node:path"

import { taskFixtureDefinitionHash } from "../../apps/server/src/task-fixtures"
import type { TaskFixtureBundle } from "@octoagent-eval/protocol"

const good={"index.html":"<html><title>OctoAgent</title><body>OctoAgent</body></html>"}
const reviewer={reviewer:"TEST AI",reviewerType:"ai",reason:"Isolated test fixture; not a production approval"}
function evidenceHash(ref:string){return ref.split("/").at(-1)!}

test("审核保存原样例、定义、评价版本和不可变验证包，重验后旧审核仍能复核", async () => {
  const env=createTestEnv()
  try {
    const id="DESIGN-L2-002"
    const response=await env.request.post(`/api/tasks/${id}/fixtures`).send({version:1,good,bad:{}})
    expect(response.status).toBe(200)
    const fixture=response.body as TaskFixtureBundle
    expect(fixture.verified).toBe(true)
    expect(fixture.evaluatorVersions["file-check"]).toBe("1.0.0")
    const file=fixture.samples.find(sample=>sample.sample==="good")!
    const stored=env.runtime.store.readEvidence("fixture",evidenceHash(file.ref))!
    expect(Buffer.from(stored.bytes).toString()).toBe(good["index.html"])
    expect(stored.mime).toBe("text/plain")
    expect(file.sha256).toBe(createHash("sha256").update(stored.bytes).digest("hex"))
    const snapshot=env.runtime.store.readEvidence("fixture",evidenceHash(fixture.taskSnapshotRef))!
    expect(createHash("sha256").update(snapshot.bytes).digest("hex")).toBe(fixture.definitionHash)
    for(const status of ["checked","published"])expect((await env.request.patch(`/api/tasks/${id}/status`).send({version:1,status,...reviewer})).status).toBe(200)
    const history=await env.request.get(`/api/tasks/${id}/reviews?version=1`)
    expect(history.body.history).toHaveLength(2)
    for(const row of history.body.history) {
      const record=JSON.parse(row.review_json)
      expect(record.reviewerType).toBe("ai")
      expect(record.fixtureRef).toBe(fixture.archiveRef)
      expect(record.definitionHash).toBe(fixture.definitionHash)
    }
    const before=env.runtime.store.readEvidence("fixture",evidenceHash(fixture.archiveRef!))!
    await env.request.post(`/api/tasks/${id}/fixtures`).send({version:1,good:{"index.html":"<title>OctoAgent</title>OctoAgent changed"},bad:{}})
    const after=await env.request.get(`/api/tasks/${id}/reviews?version=1`)
    expect(after.body.metadata.status).toBe("draft")
    expect(after.body.history).toEqual(history.body.history)
    expect(env.runtime.store.readEvidence("fixture",evidenceHash(fixture.archiveRef!))?.bytes).toEqual(before.bytes)
  } finally {env.cleanup()}
})

test("新草稿不抹去旧发布版本，多版本发布按独立ID只计一题", async () => {
  const env=createTestEnv()
  try {
    const id="DESIGN-L2-002",template=env.runtime.db.getTaskVersion(id,1)!
    async function publish(version:number) {
      expect((await env.request.post(`/api/tasks/${id}/fixtures`).send({version,good,bad:{}})).body.verified).toBe(true)
      for(const status of ["checked","published"])expect((await env.request.patch(`/api/tasks/${id}/status`).send({version,status,...reviewer})).status).toBe(200)
    }
    await publish(1)
    env.runtime.db.insertTaskVersion({...template,version:2},template.attachments,template.evaluators,"dev")
    let catalogue=(await env.request.get("/api/benchmarks")).body
    expect(catalogue.published).toBe(1)
    expect(catalogue.publishedVersionCount).toBe(1)
    expect(catalogue.tasks.find((task:{id:string})=>task.id===id).version).toBe(2)
    expect(catalogue.tasks.find((task:{id:string})=>task.id===id).publishedVersion).toBe(1)
    await publish(2)
    catalogue=(await env.request.get("/api/benchmarks")).body
    expect(catalogue.published).toBe(1)
    expect(catalogue.publishedVersionCount).toBe(2)
    expect(catalogue.publishedBySet).toEqual({dev:1})
    expect((await env.request.get(`/api/tasks/${id}/reviews?version=1`)).body.metadata.status).toBe("published")
  } finally {env.cleanup()}
})

test("归档丢失、定义指纹或评价器版本不匹配禁止新签审；缺主体来源不能默认人工", async () => {
  const env=createTestEnv()
  try {
    const id="DESIGN-L2-002"
    const fixture=(await env.request.post(`/api/tasks/${id}/fixtures`).send({version:1,good,bad:{}})).body as TaskFixtureBundle
    const update=(value:unknown)=>env.runtime.db.db.query("UPDATE task_metadata SET fixture_json=? WHERE task_id=? AND version=1").run(JSON.stringify(value),id)
    const approve=()=>env.request.patch(`/api/tasks/${id}/status`).send({version:1,status:"checked",reviewer:"TEST",reason:"test"})
    update({...fixture,definitionHash:"f".repeat(64)})
    expect((await approve()).status).toBe(409)
    const wrongPacket={...fixture,evaluatorVersions:{...fixture.evaluatorVersions,"file-check":"99.0.0"},archiveRef:undefined}
    const wrongRef=env.runtime.store.saveEvidence("fixture",Buffer.from(JSON.stringify(wrongPacket)),"application/json")
    update({...fixture,archiveRef:wrongRef})
    expect((await approve()).status).toBe(409)
    update(fixture)
    expect((await approve()).status).toBe(200)
    const review=JSON.parse((await env.request.get(`/api/tasks/${id}/reviews?version=1`)).body.metadata.review_json)
    expect(review.reviewerType).toBe("unspecified")
    rmSync(join(env.dataDir,"evidence","fixture",evidenceHash(fixture.samples[0]!.ref)))
    expect((await env.request.patch(`/api/tasks/${id}/status`).send({version:1,status:"published",...reviewer})).status).toBe(409)
  } finally {env.cleanup()}
})

test("定义指纹忽略存储ID/时间且稳定排序参数，保留实际需求变化", () => {
  const env=createTestEnv()
  try {
    const task=env.runtime.db.getTaskVersion("DESIGN-L2-002",1)!
    const changedStorage={...task,createdAt:0,evaluators:task.evaluators.map(rule=>({...rule,id:"other-row-id",params:Object.fromEntries(Object.entries(rule.params).reverse())}))}
    expect(taskFixtureDefinitionHash(changedStorage)).toBe(taskFixtureDefinitionHash(task))
    expect(taskFixtureDefinitionHash({...task,prompt:task.prompt+" new requirement"})).not.toBe(taskFixtureDefinitionHash(task))
    expect(taskFixtureDefinitionHash({...task,version:2})).not.toBe(taskFixtureDefinitionHash(task))
  } finally {env.cleanup()}
})
