/// <reference lib="dom" />
import { chromium } from "playwright-core"
import { z } from "zod"
import type { Evaluator } from "@octoagent-eval/protocol"
import { inspectBrowser } from "../browser"
import { skipped } from "../helpers"

export const visualCompareEvaluator: Evaluator = {
  id: "visual-compare", version: "1.0.0",
  async evaluate(input) {
    const params = z.object({reference: z.string().min(1), threshold: z.number().min(0).max(1), tolerance: z.number().int().min(0).max(255).default(16)}).parse(input.criterion?.params)
    const reference = await input.readArtifact?.(params.reference)
    if (!reference) return skipped("缺少参考截图 " + params.reference)
    const captured: Uint8Array[] = []
    const report = await inspectBrowser({...input, saveEvidence: async (name,bytes,mime) => {
      captured.push(bytes)
      return input.saveEvidence ? input.saveEvidence(name,bytes,mime) : name
    }}, "render-check")
    if (report.errors.length || !captured[0]) return skipped("页面渲染失败 " + report.errors.join("\n"))
    const executablePath=input.browserExecutablePath ?? process.env.EVAL_CHROMIUM_PATH
    const browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {channel: "chrome"})})
    try {
      const page = await browser.newPage()
      const result = await page.evaluate(async ({reference,candidate,tolerance}) => {
        async function image(source: string) { const img = new Image(); img.src = source; await img.decode(); return img }
        const [a,b] = await Promise.all([image(reference),image(candidate)])
        if (a.width !== b.width || a.height !== b.height) return {similarity: 0, dimensionsMatch: false, diff: ""}
        const canvas = document.createElement("canvas"); canvas.width=a.width; canvas.height=a.height
        const ctx=canvas.getContext("2d")!
        ctx.drawImage(a,0,0); const left=ctx.getImageData(0,0,a.width,a.height)
        ctx.clearRect(0,0,a.width,a.height); ctx.drawImage(b,0,0); const right=ctx.getImageData(0,0,a.width,a.height)
        let changed=0
        for (let i=0;i<left.data.length;i+=4) {
          const delta=Math.max(...[0,1,2].map(c => Math.abs(left.data[i+c]!-right.data[i+c]!)))
          if (delta>tolerance) {changed++; right.data[i]=255;right.data[i+1]=0;right.data[i+2]=80}
        }
        ctx.putImageData(right,0,0)
        return {similarity: 1-changed/(a.width*a.height),dimensionsMatch:true,diff:canvas.toDataURL("image/png")}
      }, {reference: "data:image/png;base64,"+Buffer.from(reference).toString("base64"), candidate:"data:image/png;base64,"+Buffer.from(captured[0]).toString("base64"),tolerance:params.tolerance})
      const diff = result.diff && input.saveEvidence ? await input.saveEvidence("diff.png",Buffer.from(result.diff.split(",")[1]!,"base64"),"image/png") : undefined
      return {status: result.similarity >= params.threshold ? "passed" : "failed",
        observations: [{metricId: input.criterion?.metricId ?? "Q03",rawValue:result.similarity,scale:{kind:"numeric",min:0,max:1}}],
        evidence: [{type:"assert",ref:"pixel-compare",content:{...result,diff:undefined,threshold:params.threshold,tolerance:params.tolerance}},
          ...report.screenshots.map(item => ({type:"file" as const,ref:item.ref,content:item})),
          ...(diff ? [{type:"file" as const,ref:diff}] : [])]}
    } finally {await browser.close()}
  },
}
