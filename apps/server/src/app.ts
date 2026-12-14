import { createOperationsRouter } from "./operations"
import { createDiagnosticsRouter } from "./diagnostics"
import { createInsightsRouter } from "./insights"
import { createBenchmarkRouter } from "./routes-benchmarks"
import { existsSync } from "node:fs"
import { join } from "node:path"
import express, { type Express, type NextFunction, type Request, type Response } from "express"
import { PLATFORM_VERSION } from "@octoagent-eval/protocol"
import { createApiRouter, type ApiContext } from "./routes"
import { createMetaRouter } from "./routes-meta"

export function createApp(ctx: ApiContext): Express {
  const app = express()
  app.disable("x-powered-by")
  app.use(express.json({ limit: "20mb" }))

  app.use("/api", createBenchmarkRouter(ctx))
  app.use("/api", createApiRouter(ctx))
  app.use("/api", createMetaRouter(ctx))
  app.use("/api", createOperationsRouter(ctx))
  app.use("/api", createDiagnosticsRouter(ctx))
  app.use("/api", createInsightsRouter(ctx))

  // 若前端已构建(apps/web/dist),同端口托管 UI + SPA 回退,实现单端口访问
  const distDir = join(ctx.config.repoRoot, "apps", "web", "dist")
  const indexHtml = join(distDir, "index.html")
  const hasUi = existsSync(indexHtml)
  if (hasUi) {
    app.use(express.static(distDir))
  }

  app.get("/", (_req, res) => {
    if (hasUi) return res.sendFile(indexHtml)
    res.json({ name: "octoagent-eval", version: PLATFORM_VERSION, docs: "/docs/API.md" })
  })

  if (hasUi) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === "GET" && !req.path.startsWith("/api")) return res.sendFile(indexHtml)
      next()
    })
  }

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: { code: "not_found", message: `未知接口: ${req.method} ${req.path}` } })
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err)
    // eslint-disable-next-line no-console
    console.error("[server] unhandled error:", message)
    const status = typeof err === "object" && err !== null && "name" in err && err.name === "ZodError" ? 400 : 500
    res.status(status).json({ error: { code: status === 400 ? "bad_request" : "internal", message } })
  })

  return app
}
