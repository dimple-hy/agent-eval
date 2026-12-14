import type { CalibrationManifest } from "@octoagent-eval/evaluator"

// Statistical fixtures only; these in-memory declarations are not real Judge evidence.
export function calibrationFixture(): CalibrationManifest {
  const hash = (n: number) => n.toString(16).padStart(64, "0")
  return {schemaVersion: 1, source: "real-judge", model: "openai:vision-v1",
    policy: {version: "policy-v1", repeatTolerance: 1, hardFailureMaxGrade: 1, lowQualityMaxGrade: 1, highQualityMinGrade: 4},
    cases: Array.from({length: 30}, (_, i) => {
      const category = (["obvious-good", "obvious-failure", "boundary-quality", "interaction-defect"] as const)[i % 4]!
      const hardFailure = category === "obvious-failure" || category === "interaction-defect"
      const rating = hardFailure ? 0 : category === "obvious-good" ? 5 : 3
      return {id: "case-" + i, family: "family-" + i, split: i < 10 ? "calibration" : "validation", category, hardFailure,
        taskId: "task-" + i, taskVersion: 1, images: [{path: "image.png", sha256: hash(i + 1)}], rubric: {path: "rubric.md", sha256: hash(100)},
        annotations: [{reviewer: "A", reviewerType:"human", grade: rating, independent: true}, {reviewer: "B", reviewerType:"human", grade: rating, independent: true}],
        runs: Array.from({length: 3}, (_, repeat) => ({id: `${i}-${repeat}`, model: "openai:vision-v1", rubricSha256: hash(100), imageHashes: [hash(i + 1)],
          response: {path: `${i}-${repeat}.json`, sha256: hash(200 + i * 3 + repeat)}, rating, ratingMax: 5}))}
    })}
}

