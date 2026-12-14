import { writeFileSync } from "node:fs"
import { resolve } from "node:path"

// Authored synthetic input, unrelated to the dev employee data. No real employee records.
const records = Array.from({length: 64}, (_, index) => ({
  id: `H${2001 + index}`, name: `合成员工${String(index + 1).padStart(3, "0")}`,
  team: ["设计", "研发", "运营", "支持"][index % 4], tokens: 2100 + index * 73,
  month: "2026-11",
}))
writeFileSync(resolve(import.meta.dir, "../benchmarks/assets/hidden-token-data-v2.json"), JSON.stringify({
  source: "project-authored-synthetic-hidden-v2", generatedAt: "2026-12-11T00:00:00.000Z", records,
}, null, 2) + "\n")
