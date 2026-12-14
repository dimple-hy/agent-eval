import { describe, expect, test } from "bun:test"
import { compareConfig } from "@octoagent-eval/execution-worker"

describe("配置生效校验(compareConfig)", () => {
  test("actual 缺失 → config-unverified", () => {
    expect(compareConfig({ model: "a" }, undefined)).toBe("config-unverified")
  })

  test("expected 缺失 → config-unverified", () => {
    expect(compareConfig(undefined, { model: "a" })).toBe("config-unverified")
  })

  test("expected 全部键存在且相等 → ok", () => {
    expect(compareConfig({ model: "a", temperature: 0 }, { model: "a", temperature: 0, extra: 1 })).toBe("ok")
  })

  test("actual 缺少 expected 键 → config-mismatch", () => {
    expect(compareConfig({ model: "a", temperature: 0 }, { model: "a" })).toBe("config-mismatch")
  })

  test("值不一致 → config-mismatch", () => {
    expect(compareConfig({ model: "a" }, { model: "b" })).toBe("config-mismatch")
  })

  test("嵌套对象深比较", () => {
    const expected = { skill: { name: "s1", params: { topK: 3 } } }
    expect(compareConfig(expected, { skill: { name: "s1", params: { topK: 3 } } })).toBe("ok")
    expect(compareConfig(expected, { skill: { name: "s1", params: { topK: 5 } } })).toBe("config-mismatch")
  })

  test("数组深比较", () => {
    expect(compareConfig({ tags: ["a", "b"] }, { tags: ["a", "b"] })).toBe("ok")
    expect(compareConfig({ tags: ["a", "b"] }, { tags: ["a", "c"] })).toBe("config-mismatch")
  })

  test("空 expected 缺少可核验的冻结配置，保持待核实", () => {
    expect(compareConfig({}, { any: 1 })).toBe("config-unverified")
  })
})
