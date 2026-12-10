import { describe, expect, test } from "bun:test"
import { compileAssert, runAsserts } from "@octoagent-eval/evaluator"

const root = {
  records: Array.from({ length: 30 }, (_, i) => ({ id: i, name: `员工${i}`, team: "研发" })),
  config: { applied: true },
  title: "员工Token使用看板",
}

describe("json-assert 表达式", () => {
  test("records.length >= 30", () => {
    expect(compileAssert("records.length >= 30")(root)).toBe(true)
    expect(compileAssert("records.length > 30")(root)).toBe(false)
  })

  test("路径访问 records[0].name != ''", () => {
    expect(compileAssert("records[0].name != ''")(root)).toBe(true)
    expect(compileAssert("records[0].team == '设计'")(root)).toBe(false)
  })

  test("对象属性 config.applied == true", () => {
    expect(compileAssert("config.applied == true")(root)).toBe(true)
  })

  test("逻辑组合 && / ||", () => {
    expect(compileAssert("records.length >= 30 && records.length <= 100")(root)).toBe(true)
    expect(compileAssert("records.length < 30 || records.length > 50")(root)).toBe(false)
  })

  test("字符串字面量相等比较", () => {
    expect(compileAssert("title == '员工Token使用看板'")(root)).toBe(true)
    expect(compileAssert("title != '看板'")(root)).toBe(true)
  })

  test("裸路径真值(非空数组)", () => {
    expect(compileAssert("records")(root)).toBe(true)
  })

  test("runAsserts 批量", () => {
    const r = runAsserts(root, ["records.length >= 30", "config.applied == true"])
    expect(r.ok).toBe(true)
    expect(r.results).toHaveLength(2)
  })

  test("非法表达式不抛异常(runAsserts 内吞掉)", () => {
    const r = runAsserts(root, ["records.map(x => x.id)"])
    expect(r.ok).toBe(false)
  })
})
