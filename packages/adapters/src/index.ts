import type { AdapterType } from "@octoagent-eval/protocol"
import { DemoAgentAdapter } from "./demo"
import { HttpBridgeAdapter, type HttpBridgeOptions } from "./http-bridge"
import { OctoAgentAdapter, OctoAgentClient, type OctoAgentAdapterOptions } from "./octoagent"
import type { RuntimeAdapter } from "./types"

export * from "./types"
export * from "./demo"
export * from "./octoagent"
export * from "./http-bridge"

export interface AdapterFactoryOptions {
  octoagent?: OctoAgentAdapterOptions
  httpBridge?: HttpBridgeOptions
}

export function createAdapter(type: AdapterType, opts: AdapterFactoryOptions = {}): RuntimeAdapter {
  switch (type) {
    case "demo":
      return new DemoAgentAdapter()
    case "octoagent": {
      if (!opts.octoagent?.baseURL) throw new Error("octoagent 适配器需要 baseURL")
      return new OctoAgentAdapter(new OctoAgentClient(opts.octoagent), opts.octoagent)
    }
    case "http-bridge": {
      if (!opts.httpBridge?.baseURL) throw new Error("http-bridge 适配器需要 baseURL")
      return new HttpBridgeAdapter(opts.httpBridge)
    }
  }
}

export * from './native-config'

export * from './native-skills'
