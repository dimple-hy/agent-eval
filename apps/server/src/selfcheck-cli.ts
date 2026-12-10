import { loadConfig } from "./config"
import { createRuntime } from "./runtime"
import { computeSelfcheck } from "./routes-meta"

const config = loadConfig()
const runtime = createRuntime(config, { seed: false })
const result = await computeSelfcheck(runtime.ctx)
console.log(JSON.stringify(result, null, 2))
runtime.close()
