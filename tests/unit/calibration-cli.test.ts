import { expect, test, spyOn } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { calibrationAuditMain } from "../../scripts/judge-calibration-audit"

test("校准CLI核对证据文件和响应评分，拒绝覆盖输入及原始证据", () => {
  const dir = mkdtempSync(join(tmpdir(), "judge-audit-"))
  const quiet = spyOn(console, "log").mockImplementation(() => {})
  try {
    const asset = (path: string, text: string) => {
      writeFileSync(join(dir, path), text)
      return {path, sha256: createHash("sha256").update(text).digest("hex")}
    }
    const image = asset("image.png", "synthetic-test-image-bytes")
    const rubric = asset("rubric.md", "synthetic-test-rubric")
    const runs = [0, 1, 2].map(i => ({id: "run-" + i, model: "test-vision", rubricSha256: rubric.sha256,
      imageHashes: [image.sha256], response: asset(i + ".json", JSON.stringify({rating: 3, ratingMax: 5})), rating: 3, ratingMax: 5}))
    const input = join(dir, "input.json"), output = join(dir, "report.json")
    const manifest = {schemaVersion: 1, source: "synthetic-test", model: "test-vision",
      policy: {version: "test-v1", repeatTolerance: 1, hardFailureMaxGrade: 1, lowQualityMaxGrade: 1, highQualityMinGrade: 4},
      cases: [{id: "case", family: "family", split: "validation", category: "boundary-quality", hardFailure: false,
        taskId: "task", taskVersion: 1, images: [image], rubric,
        annotations: [{reviewer: "A", reviewerType:"human", grade: 3, independent: true}, {reviewer: "B", reviewerType:"human", grade: 3, independent: true}], runs}]}
    writeFileSync(input, JSON.stringify(manifest))
    expect(calibrationAuditMain(["--input", input, "--output", output])).toBe(1)
    expect(JSON.parse(readFileSync(output, "utf8")).meetsPilotTargets).toBe(false)
    const before = readFileSync(input, "utf8")
    expect(() => calibrationAuditMain(["--input", input, "--output", input])).toThrow("overwrite input")
    expect(readFileSync(input, "utf8")).toBe(before)
    expect(() => calibrationAuditMain(["--input", input, "--output", join(dir, "image.png")])).toThrow("overwrite evidence")
    expect(readFileSync(join(dir, "image.png"), "utf8")).toBe("synthetic-test-image-bytes")
    runs[0]!.rating = 5
    writeFileSync(input, JSON.stringify(manifest))
    calibrationAuditMain(["--input", input, "--output", output])
    expect(JSON.parse(readFileSync(output, "utf8")).issues.some((issue: string) => issue.includes("响应与记录评分不符"))).toBe(true)
    writeFileSync(join(dir, "rubric.md"), "changed")
    calibrationAuditMain(["--input", input, "--output", output])
    expect(JSON.parse(readFileSync(output, "utf8")).issues.some((issue: string) => issue.includes("文件哈希不符"))).toBe(true)
  } finally {quiet.mockRestore(); rmSync(dir, {recursive: true, force: true})}
})
