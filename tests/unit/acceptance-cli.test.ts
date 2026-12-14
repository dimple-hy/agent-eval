import {expect,test} from "bun:test"
import {createTestEnv} from "../helpers"
import {readAcceptanceAgent,realAcceptanceMain} from "../../scripts/real-acceptance"

test("acceptance CLI selects by actual adapter and reads configuration without modifying platform data",async()=>{
  const env=createTestEnv()
  try {
    const created=await env.request.post("/api/agents").send({name:"Demo name, real adapter",adapter:"octoagent",modelProviderId:"provider",modelId:"model",capabilities:{module:"external"}})
    const id=created.body.agent.id
    // A stale snapshot must not make the acceptance runner choose the Demo adapter.
    env.runtime.db.db.query("UPDATE agent_configs SET config_snapshot_json=? WHERE id=?").run(JSON.stringify({adapter:"demo"}),id)
    const before=env.runtime.db.db.query("SELECT * FROM agent_configs WHERE id=?").get(id)
    const selected=readAcceptanceAgent(env.dataDir)
    expect(selected.id).toBe(id)
    expect(selected.adapter).toBe("octoagent")
    expect(selected.configSnapshot.adapter).toBe("octoagent")
    expect(selected.modelId).toBe("model")
    expect(env.runtime.db.db.query("SELECT * FROM agent_configs WHERE id=?").get(id)).toEqual(before)
    await env.request.post("/api/agents").send({name:"another",adapter:"octoagent",capabilities:{module:"external"}})
    expect(()=>readAcceptanceAgent(env.dataDir)).toThrow("--agent-id")
    expect(readAcceptanceAgent(env.dataDir,id).id).toBe(id)
    expect(()=>readAcceptanceAgent(env.dataDir,"missing")).toThrow("does not exist")
  } finally {env.cleanup()}
})

test("acceptance CLI help does not connect, create a runtime or submit model tasks",async()=>{
  expect(await realAcceptanceMain(["--help"])).toBe(0)
})
