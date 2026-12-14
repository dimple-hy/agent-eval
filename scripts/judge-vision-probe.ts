import { chromium } from "playwright-core"
import { createHash, randomInt } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

// One small real image-input probe. Existing credentials stay in memory only.
const {values} = parseArgs({options: {"octoagent-url": {type: "string"}, provider: {type: "string"}, model: {type: "string"},
  output: {type: "string"}}})
if (!values["octoagent-url"] || !values.provider || !values.model) throw new Error("Specify --octoagent-url, --provider and --model")
const output = resolve(values.output ?? join(import.meta.dir, "../data/judge-vision-probe", new Date().toISOString().replace(/[:.]/g, "-")))
mkdirSync(output, {recursive: true})
const summary: Record<string, unknown> = {source: "real-image-model-probe", model: values.model, provider: values.provider, startedAt: new Date().toISOString(), status: "failed", modelCalls: 0}
try {
  const configResponse = await fetch(values["octoagent-url"].replace(/\/$/, "") + "/config", {signal: AbortSignal.timeout(10000)})
  if (!configResponse.ok) throw new Error("Provider config unavailable")
  const config = await configResponse.json() as {provider?: Record<string, {options?: {baseURL?:string;apiKey?:string}}>}
  const provider = config.provider?.[values.provider]?.options
  if (!provider?.baseURL || !provider.apiKey) throw new Error("Selected provider lacks an existing endpoint or credential")
  const palette = [{name:"red",hex:"#ff0000"},{name:"green",hex:"#008000"},{name:"blue",hex:"#0000ff"},{name:"yellow",hex:"#ffff00"},{name:"purple",hex:"#800080"},{name:"orange",hex:"#ffa500"}]
  for (let i=palette.length-1; i>0; i--) {const j=randomInt(i+1); [palette[i],palette[j]]=[palette[j]!,palette[i]!]}
  const colors = palette.slice(0, 3)
  const browser = await chromium.launch({headless: true, ...(process.env.EVAL_CHROMIUM_PATH ? {executablePath: process.env.EVAL_CHROMIUM_PATH} : {channel: "chrome"})})
  let png: Buffer
  try {
    const page = await browser.newPage({viewport: {width:360,height:120},deviceScaleFactor:1})
    await page.setContent(`<body style="margin:0;display:flex">${colors.map(color=>`<div style="width:120px;height:120px;background:${color.hex}"></div>`).join("")}</body>`)
    png = await page.screenshot({path:join(output,"probe.png")})
  } finally {await browser.close()}
  const prompt = 'Read the three solid color blocks in this image from left to right. Output only JSON: {"colors":["color1","color2","color3"]}. Use lowercase English basic color names.'
  const body = {model: values.model, temperature: 0, messages: [{role:"user",content:[{type:"text",text:prompt},
    {type:"image_url",image_url:{url:"data:image/png;base64,"+png.toString("base64")}}]}]}
  writeFileSync(join(output,"request.json"),JSON.stringify(body,null,2))
  summary.imageSha256=createHash("sha256").update(png).digest("hex")
  summary.expectedColors=colors.map(color=>color.name)
  summary.modelCalls=1
  const response=await fetch(provider.baseURL.replace(/\/$/,"")+"/chat/completions",{method:"POST",signal:AbortSignal.timeout(120000),
    headers:{"content-type":"application/json",authorization:"Bearer "+provider.apiKey},body:JSON.stringify(body)})
  summary.httpStatus=response.status
  if (!response.ok) throw new Error("Image model request rejected")
  const json=await response.json() as {choices?:Array<{message?:{content?:string}}>;usage?:{total_tokens?:number}}
  writeFileSync(join(output,"response.json"),JSON.stringify(json,null,2))
  summary.observedTokens=json.usage?.total_tokens ?? null
  const content=json.choices?.[0]?.message?.content?.trim().replace(/^```(?:json)?\s*/,"").replace(/\s*```$/,"")
  if (!content) throw new Error("Image model returned no content")
  const actual=JSON.parse(content) as {colors?:unknown}
  summary.actualColors=actual.colors
  if (JSON.stringify(actual.colors)!==JSON.stringify(summary.expectedColors)) throw new Error("Image content recognition did not match")
  summary.status="passed"
} catch (error) {
  // No upstream body, URL, headers or secrets in the diagnostic error.
  summary.errorType=error instanceof Error?error.name:"Error"
  summary.status="failed"
  process.exitCode=1
} finally {
  summary.finishedAt=new Date().toISOString()
  writeFileSync(join(output,"summary.json"),JSON.stringify(summary,null,2))
  console.log(JSON.stringify({...summary,output},null,2))
}
