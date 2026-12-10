import { join } from "node:path"
import { loadConfig } from "./config"
import { EvalDB } from "./db"
import { ArtifactStore } from "./storage"
import { seedDatabase } from "./seed"

const config = loadConfig()
const db = new EvalDB({ path: join(config.dataDir, "eval.db") })
const store = new ArtifactStore(config.dataDir)
const result = seedDatabase({ db, store, config })
console.log(JSON.stringify({ ...result, dataDir: config.dataDir }, null, 2))
db.close()
