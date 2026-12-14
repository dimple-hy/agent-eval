import assert from "node:assert/strict"
import { chromium, type Browser } from "playwright-core"
import { mkdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { parseArgs } from "node:util"
import { createTestEnv } from "../tests/helpers"

// Ephemeral test approvals only. No production library changes and no Agent/Judge calls.
const {values}=parseArgs({options:{output:{type:"string"}}})
const output=resolve(values.output??join(import.meta.dir,"../data/review-ui-acceptance",new Date().toISOString().replace(/[:.]/g,"-")))
mkdirSync(output,{recursive:true})
const env=createTestEnv()
const server=env.runtime.app.listen(0,"127.0.0.1")
const summary:Record<string,unknown>={source:"real-chrome-isolated-review-ui-test",scope:"ephemeral-test-fixture-only",status:"running",modelCalls:0}
let browser:Browser|undefined
try {
  await new Promise<void>((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)})
  const address=server.address();assert(address && typeof address!=="string")
  const base=`http://127.0.0.1:${address.port}`
  async function request(path:string,method="GET",body?:unknown) {
    const response=await fetch(base+"/api"+path,{method,headers:{"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
    assert(response.ok,path+" HTTP "+response.status)
    return response.json() as Promise<any>
  }
  const id="DESIGN-L2-002"
  const fixture=await request(`/tasks/${id}/fixtures`,"POST",{version:1,good:{"index.html":"<html><title>OctoAgent</title><body>OctoAgent test fixture</body></html>"},bad:{}})
  assert.equal(fixture.verified,true)
  for(const status of ["checked","published"])await request(`/tasks/${id}/status`,"PATCH",{version:1,status,reviewer:"TEST AI",reviewerType:"ai",reason:"临时UI测试材料，不代表真实业务批准"})
  const yaml=await request(`/tasks/${id}/yaml`)
  assert.equal((await request(`/tasks/${id}`,"PUT",{yaml:yaml.yaml})).version,2)
  const catalogue=await request("/benchmarks")
  assert.equal(catalogue.published,1)
  assert.equal(catalogue.tasks.find((task:{id:string})=>task.id===id).publishedVersion,1)
  browser=await chromium.launch({headless:true,...(process.env.EVAL_CHROMIUM_PATH?{executablePath:process.env.EVAL_CHROMIUM_PATH}:{channel:"chrome"})})
  const page=await browser.newPage({viewport:{width:1600,height:1100},locale:"zh-CN"})
  const errors:string[]=[]
  page.on("pageerror",error=>errors.push(error.message))
  await page.goto(base+"/tasks?tab=review",{waitUntil:"networkidle"})
  const row=page.getByRole("row").filter({hasText:"产品介绍落地页"})
  await row.getByRole("button",{name:"v1",exact:true}).click()
  const dialog=page.getByRole("dialog",{name:"样例与审核证据",exact:true})
  await dialog.getByText(/审核人：TEST AI/).waitFor()
  assert((await dialog.innerText()).includes("AI代理"))
  assert((await dialog.innerText()).includes("产品介绍落地页 · v1"))
  assert.equal(await dialog.getByRole("link",{name:"当时验证包",exact:true}).count(),2)
  const packetLink=dialog.getByRole("link",{name:"验证包",exact:true})
  assert.equal(await packetLink.getAttribute("href"),fixture.archiveRef)
  assert.equal(await dialog.getByRole("link",{name:"样例 index.html",exact:true}).count(),1)
  const archived=await (await fetch(base+fixture.archiveRef)).json() as {definitionHash:string}
  assert.equal(archived.definitionHash,fixture.definitionHash)
  assert.deepEqual(errors,[])
  await page.screenshot({path:join(output,"old-published-version-evidence.png"),fullPage:true})
  writeFileSync(join(output,"test-fixture-verification-packet.json"),JSON.stringify(fixture,null,2))
  summary.status="passed"
  summary.assertions={latestDraftVersion:2,publishedVersion:1,publishedIndependentIdsInTest:1,reviewerType:"ai",historicalPackets:2,definitionHash:fixture.definitionHash}
} catch(error) {summary.status="failed";summary.error=String(error);process.exitCode=1}
finally {
  await browser?.close()
  await new Promise<void>(resolve=>server.close(()=>resolve()))
  env.cleanup()
  summary.cleanup="Owned HTTP server closed and ephemeral test database removed. No production approvals."
  writeFileSync(join(output,"summary.json"),JSON.stringify(summary,null,2))
  console.log(`Review UI: ${summary.status}\nEvidence: ${join(output,"summary.json")}`)
}
