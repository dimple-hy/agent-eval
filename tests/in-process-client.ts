import { IncomingMessage, ServerResponse } from "node:http"
import { Socket } from "node:net"
import type { createRuntime } from "../apps/server/src/runtime"
type App = ReturnType<typeof createRuntime>["app"]

interface Result {status: number; body: any; text: string; headers: Record<string, unknown>}

/** Exercise Express routing, validation and middleware without binding a TCP port. */
export function inProcessClient(app: App) {
  function request(method: string, path: string) {
    let data: unknown
    let promise: Promise<Result> | undefined
    function run(): Promise<Result> {
      promise ??= new Promise((resolve, reject) => {
        const req = Object.assign(new IncomingMessage(new Socket()), {body: data})
        req.method = method
        req.url = path
        req.body = data
        const res = new ServerResponse(req)
        const chunks: Buffer[] = []
        const timer = setTimeout(() => reject(new Error(`请求超时 ${method} ${path}`)), 30000)
        res.write = ((chunk: any) => {chunks.push(Buffer.from(chunk)); return true}) as typeof res.write
        res.end = ((chunk?: any) => {
          clearTimeout(timer)
          if (chunk) chunks.push(Buffer.from(chunk))
          const bytes = Buffer.concat(chunks)
          const text = bytes.toString()
          const headers = res.getHeaders()
          let body: unknown = bytes
          if (String(headers['content-type']).includes('json')) {
            try {body = JSON.parse(text)} catch (error) {reject(error); return res}
          }
          resolve({status: res.statusCode, body, text, headers})
          return res
        }) as typeof res.end
        app(req,res)
      })
      return promise
    }
    return {
      send(body: unknown) {data = body; return run()},
      then<TResult1 = Result, TResult2 = never>(fulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null, rejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null) {
        return run().then(fulfilled,rejected)
      },
    }
  }
  return {get: (path: string) => request('GET',path), post: (path: string) => request('POST',path), patch: (path: string) => request('PATCH',path), put: (path: string) => request('PUT',path), delete: (path: string) => request('DELETE',path)}
}
