/// <reference lib="dom" />
import { chromium, type Page, type Locator } from "playwright-core"
import { z } from "zod"
import type { EvaluationResult, Evaluator, EvaluatorInput } from "@octoagent-eval/protocol"
import { boolResult, skipped } from "./helpers"

export async function probeBrowser(executablePath?: string): Promise<{ok: boolean}> {
  try {
    const browser = await chromium.launch({headless: true, timeout: 5000, ...(executablePath ? {executablePath} : {channel: "chrome"})})
    try {
      const page = await browser.newPage()
      await page.setContent("<title>eval-probe</title>")
      return {ok: await page.title() === "eval-probe"}
    } finally {await browser.close()}
  } catch {return {ok: false}}
}

const stepSchema = z.object({
  action: z.enum(["click", "fill", "press", "select", "check", "visible", "hidden", "text", "text-equals", "value", "count"]),
  selector: z.string().min(1).optional(),
  role: z.enum(["button", "textbox", "link", "checkbox", "combobox", "dialog", "tab", "heading", "alert"]).optional(),
  name: z.string().optional(),
  value: z.string().optional(),
  count: z.number().int().nonnegative().optional(),
}).refine(step => !!step.selector || !!step.role, "每个步骤需要 selector 或 role")
  .refine(step => step.action !== "count" || step.count !== undefined, "count 断言需要 count")
  .refine(step => step.action !== "text-equals" || typeof step.value === "string", "text-equals 需要明确 value")
export const browserParamsSchema = z.object({
  path: z.string().default("index.html"),
  readySelector: z.string().optional(),
  timeoutMs: z.number().int().min(100).max(30000).default(5000),
  steps: z.array(stepSchema).max(100).default([]),
  viewports: z.array(z.object({width: z.number().int().min(240).max(2560), height: z.number().int().min(240).max(2160)})).min(1).max(4)
    .default([{width: 1440, height: 900}]),
  variableProbes: z.array(z.object({variable:z.string().regex(/^--[a-zA-Z0-9_-]+$/),value:z.string().min(1),expectedStyles:z.array(z.object({selector:z.string().min(1),property:z.string().min(1),value:z.string()})).min(1)})).max(20).default([]),
  expectedStyles: z.array(z.object({selector: z.string(), property: z.string(), value: z.string()})).default([]),
})

type Step = z.infer<typeof stepSchema>
const mimes: Record<string, string> = {html: "text/html", css: "text/css", js: "text/javascript", json: "application/json", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2"}

function locator(page: Page, step: Step): Locator {
  return step.role ? page.getByRole(step.role, {name: step.name, exact: true}) : page.locator(step.selector!)
}

async function perform(page: Page, step: Step, timeout: number) {
  const target = locator(page, step)
  switch (step.action) {
    case "click": return target.click({timeout})
    case "fill": return target.fill(step.value ?? "", {timeout})
    case "press": return target.press(step.value ?? "Enter", {timeout})
    case "select": return target.selectOption(step.value ?? "", {timeout})
    case "check": return target.check({timeout})
    case "visible": return target.waitFor({state: "visible", timeout})
    case "hidden": return target.waitFor({state: "hidden", timeout})
    case "text":
    case "text-equals":
    case "value":
    case "count": {
      const deadline = Date.now() + timeout
      do {
        const actual = (step.action === "text" || step.action === "text-equals") ? await target.textContent({timeout}) : step.action === "value" ? await target.inputValue({timeout}) : await target.count()
        if (step.action === "count" ? actual === step.count : step.action === "text-equals" ? String(actual) === (step.value ?? "") : String(actual).includes(step.value ?? "")) return
        await new Promise(resolve => setTimeout(resolve, 50))
      } while (Date.now() < deadline)
      throw new Error(`断言失败 ${JSON.stringify(step)}`)
    }
  }
}

export interface BrowserReport {
  steps: Array<{viewport: string; step: number; passed: boolean; detail: string}>
  screenshots: Array<{ref: string; width: number; height: number}>
  errors: string[]
  violations: unknown[]
}

export async function inspectBrowser(input: EvaluatorInput, mode: string): Promise<BrowserReport> {
  const params = browserParamsSchema.parse(input.criterion?.params ?? {})
  if (!input.readArtifact) throw new Error("产物读取能力缺失")
  if (!await input.readArtifact(params.path)) throw new Error("缺少入口文件 " + params.path)
  const executablePath = input.browserExecutablePath ?? process.env.EVAL_CHROMIUM_PATH
  const browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {channel: "chrome"})})
  const report: BrowserReport = {steps: [], screenshots: [], errors: [], violations: []}
  try {
    for (const viewport of params.viewports) {
      const context = await browser.newContext({viewport, deviceScaleFactor: 1, locale: "zh-CN", timezoneId: "UTC", serviceWorkers: "block"})
      const page = await context.newPage()
      const label = `${viewport.width}×${viewport.height}`
      page.on("pageerror", error => report.errors.push(error.message))
      await context.route("**/*", async route => {
        const url = new URL(route.request().url())
        if (url.origin !== "http://eval.local") { report.errors.push("外部资源被阻止 " + url.origin); await route.abort(); return }
        let path: string
        try { path = decodeURIComponent(url.pathname).slice(1) } catch { await route.abort(); return }
        if (path.split("/").some(part => part === "..") || path.includes("\\")) { await route.abort(); return }
        const bytes = await input.readArtifact!(path || params.path)
        await route.fulfill({status: bytes ? 200 : 404, body: bytes ? Buffer.from(bytes) : "资源不存在", contentType: mimes[path.split(".").pop() ?? ""] ?? "application/octet-stream"})
        if (!bytes) report.errors.push("缺少资源 " + path)
      })
      try {
        await page.goto("http://eval.local/" + params.path, {waitUntil: "load", timeout: params.timeoutMs})
        if (params.readySelector) await page.locator(params.readySelector).waitFor({timeout: params.timeoutMs})
        await page.addStyleTag({content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"})
        await page.evaluate(() => (document as any).fonts.ready)
        for (const [index, step] of params.steps.entries()) {
          try {
            await perform(page, step, params.timeoutMs)
            report.steps.push({viewport: label, step: index + 1, passed: true, detail: JSON.stringify(step)})
          } catch (error) {
            report.steps.push({viewport: label, step: index + 1, passed: false, detail: String(error)})
            break
          }
        }
        if (mode === "responsive-check") {
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
          report.steps.push({viewport: label, step: 0, passed: !overflow, detail: "水平溢出检查"})
        }
        if (mode === "design-system-check") {
          for (const rule of params.expectedStyles) {
            const target = page.locator(rule.selector)
            const count = await target.count()
            if (count !== 1) {
              report.steps.push({viewport: label, step: 0, passed: false, detail: `${rule.selector} 匹配 ${count} 个元素，期望唯一元素`})
              continue
            }
            const actual = await target.evaluate((element, property) => getComputedStyle(element).getPropertyValue(property).trim(), rule.property)
            report.steps.push({viewport: label, step: 0, passed: actual === rule.value, detail: `${rule.selector} ${rule.property} = ${actual}，期望 ${rule.value}`})
          }
        }
        if(mode === "css-variable-check") {
          for(const probe of params.variableProbes){
            const checks=await page.evaluate(probe=>{
              const root=document.documentElement,original=root.style.getPropertyValue(probe.variable),priority=root.style.getPropertyPriority(probe.variable)
              try{root.style.setProperty(probe.variable,probe.value,'important');return probe.expectedStyles.map(rule=>{const nodes=document.querySelectorAll(rule.selector);return {selector:rule.selector,property:rule.property,expected:rule.value,count:nodes.length,actual:nodes.length===1?getComputedStyle(nodes[0]!).getPropertyValue(rule.property).trim():null}})}
              finally{if(original)root.style.setProperty(probe.variable,original,priority);else root.style.removeProperty(probe.variable)}
            },probe)
            for(const check of checks)report.steps.push({viewport:label,step:0,passed:check.count===1&&check.actual===check.expected,detail:JSON.stringify({variable:probe.variable,...check})})
          }
        }
        if (mode === "accessibility-check") {
          const axe = await import("axe-core")
          await page.addScriptTag({content: axe.default.source})
          const results = await page.evaluate(async () => (window as any).axe.run(document, {runOnly: {type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"]}}))
          report.violations.push(...results.violations)
        }
        const screenshot = await page.screenshot({fullPage: true, animations: "disabled"})
        if (input.saveEvidence) {
          const ref = await input.saveEvidence(`${mode}-${viewport.width}.png`, screenshot, "image/png")
          report.screenshots.push({ref, ...viewport})
        }
      } finally { await context.close() }
    }
  } finally { await browser.close() }
  return report
}

export function createBrowserEvaluator(id: string): Evaluator {
  return {id, version: id === "design-system-check" ? "1.1.0" : "1.0.0", async evaluate(input): Promise<EvaluationResult> {
    const params = browserParamsSchema.parse(input.criterion?.params ?? {})
    if(id === "css-variable-check" && !params.variableProbes.length) throw new Error("变量响应评价需要 variableProbes")
    if (id === "browser-assert" && !params.steps.length) throw new Error("交互评价需要 steps")
    if (id === "design-system-check" && !params.expectedStyles.length) throw new Error("规范评价需要 expectedStyles")
    if (input.readArtifact && !await input.readArtifact(params.path)) return boolResult(input.criterion?.metricId ?? "Q05", false, [{type:"file",ref:params.path,content:{error:"入口产物缺失"}}])
    try {
      const report = await inspectBrowser(input, id)
      const ok = !report.errors.length && !report.violations.length && report.steps.every(step => step.passed)
      return boolResult(input.criterion?.metricId ?? "Q05", ok, [
        {type: "assert", ref: "browser:" + id, content: report},
        ...report.screenshots.map(item => ({type: "file" as const, ref: item.ref, content: item})),
      ])
    } catch (error) {
      return skipped("浏览器评价无法完成 " + String(error))
    }
  }}
}
