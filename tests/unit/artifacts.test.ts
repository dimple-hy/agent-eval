import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { scanWorkspace } from "@octoagent-eval/execution-worker"

function sha256(text: string): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex")
}

describe("产物分类(scanWorkspace)", () => {
  const dir = mkdtempSync(join(tmpdir(), "octo-eval-artifacts-"))

  test("input / generated / modified / intermediate 分类", () => {
    mkdirSync(join(dir, "dist"), { recursive: true })
    mkdirSync(join(dir, "tmp"), { recursive: true })
    writeFileSync(join(dir, "input.json"), "input-original")
    writeFileSync(join(dir, "dist", "index.html"), "<html>generated</html>")
    writeFileSync(join(dir, "dist", "data.json"), "{\"records\":[]}")
    writeFileSync(join(dir, "tmp", "scratch.txt"), "temp")
    writeFileSync(join(dir, "input-modified.json"), "input-changed")

    const manifest = {
      "input.json": sha256("input-original"),
      "input-modified.json": sha256("input-original"),
    }

    const blobs = scanWorkspace(dir, {
      manifest,
      expected: { entryFile: "dist/index.html", requiredOutputs: ["dist/*.html", "dist/data.json"] },
    })
    const byPath = Object.fromEntries(blobs.map((b) => [b.artifact.path, b.artifact]))

    expect(byPath["input.json"]!.kind).toBe("input")
    expect(byPath["input.json"]!.isFinal).toBe(false)

    expect(byPath["input-modified.json"]!.kind).toBe("modified")
    expect(byPath["input-modified.json"]!.isFinal).toBe(false) // 不在交付模式中

    expect(byPath["dist/index.html"]!.kind).toBe("generated")
    expect(byPath["dist/index.html"]!.isFinal).toBe(true)
    expect(byPath["dist/data.json"]!.kind).toBe("generated")
    expect(byPath["dist/data.json"]!.isFinal).toBe(true)

    expect(byPath["tmp/scratch.txt"]!.kind).toBe("intermediate")
    expect(byPath["tmp/scratch.txt"]!.isFinal).toBe(false)

    expect(blobs.every((b) => b.bytes.length > 0)).toBe(true)
  })

  test("空目录返回空", () => {
    const empty = mkdtempSync(join(tmpdir(), "octo-eval-empty-"))
    const blobs = scanWorkspace(empty, { manifest: {}, expected: { requiredOutputs: [] } })
    expect(blobs).toHaveLength(0)
    rmSync(empty, { recursive: true, force: true })
  })

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })
})
