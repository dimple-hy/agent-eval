import { chromium } from "playwright-core"
import { mkdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { parseArgs } from "node:util"

const {values} = parseArgs({options: {output: {type: "string"}}})
const output = resolve(values.output ?? join(import.meta.dir, "../data/ui-acceptance", new Date().toISOString().replace(/[:.]/g, "-")))
const base = process.env.EVAL_BASE_URL ?? "http://127.0.0.1:4310"
mkdirSync(output, {recursive: true})
const browser = await chromium.launch({headless: true, ...(process.env.EVAL_CHROMIUM_PATH ? {executablePath: process.env.EVAL_CHROMIUM_PATH} : {channel: "chrome"})})
const results: unknown[] = []
let passed = true
try {
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, locale: "zh-CN"})
  for (const route of ["/", "/tasks", "/tasks?tab=review", "/agents", "/experiments", "/trials", "/evaluations", "/operations", "/regressions", "/insights", "/compare"]) {
    const page = await context.newPage()
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    page.on("response", response => {
      if (response.url().startsWith(base) && response.status() >= 400) errors.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`)
    })
    try {
      const response = await page.goto(base + route, {waitUntil: "networkidle", timeout: 20000})
      if (!response?.ok()) errors.push("Page request failed")
      const text = (await page.locator("#app").innerText()).trim()
      if (text.length < 20) errors.push("Application content missing")
      if (route === "/operations") {
        if (!await page.getByText(/Judge校准：/).count()) errors.push("Judge calibration status missing")
        const unlimited=page.getByRole("checkbox",{name:"验收Token不设上限",exact:true})
        await page.getByText("验收Token不设上限",{exact:true}).click()
        if (!await unlimited.isChecked()) errors.push("Acceptance Token choice did not enable")
        await page.getByText("验收Token不设上限",{exact:true}).click()
        if (await unlimited.isChecked()) errors.push("Acceptance Token choice did not disable")
      }
      if (route === "/experiments") {
        await page.getByRole("button",{name:"新建实验",exact:true}).click()
        const dialog=page.getByRole("dialog",{name:"新建实验",exact:true})
        const unlimited=dialog.getByRole("checkbox",{name:"不限制单次Token（整场限制仍生效）",exact:true})
        await dialog.getByText("不限制单次Token（整场限制仍生效）",{exact:true}).click()
        if (!await unlimited.isChecked()) errors.push("Experiment Token choice did not enable")
        if (!await dialog.locator(".el-form-item").filter({hasText:"单次 Token 预算"}).getByRole("spinbutton").isDisabled()) errors.push("Unlimited Token choice did not disable the cap")
        await dialog.getByText("不限制单次Token（整场限制仍生效）",{exact:true}).click()
        if (await unlimited.isChecked()) errors.push("Experiment Token choice did not disable")
        await dialog.getByRole("button",{name:"取消",exact:true}).click()
      }
      const screenshot = `page-${results.length}.png`
      await page.screenshot({path: join(output, screenshot), fullPage: true})
      results.push({route, status: errors.length ? "failed" : "passed", errors, screenshot, text})
    } catch (error) {
      errors.push(String(error))
      const screenshot=`failure-${results.length}.png`
      try {await page.screenshot({path:join(output,screenshot),fullPage:true})} catch {}
      results.push({route, status: "failed", errors, screenshot})
    } finally {await page.close()}
    passed &&= errors.length === 0
    console.log(`${route}: ${errors.length ? "failed" : "passed"}`)
  }
} finally {
  await browser.close()
  writeFileSync(join(output, "summary.json"), JSON.stringify({source: "real-chrome-local-ui", base, status: passed ? "passed" : "failed", results}, null, 2))
}
if (!passed) process.exitCode = 1
