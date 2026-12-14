import { expect, test } from "bun:test"
import { auditCalibration, calibrationSchema, proportion } from "@octoagent-eval/evaluator"

import { calibrationFixture as material } from "../calibration-fixture"

test("以独立案例统计三次Judge复评，20例验证的区间不冒充60个独立样本", () => {
  const report = auditCalibration(calibrationSchema.parse(material()))
  expect(report.meetsPilotTargets).toBe(true)
  expect(report.validation.planned).toBe(20)
  expect(report.validation.withinOne.count).toBe(20)
  expect(report.validation.withinOne.interval95![0]).toBeLessThan(0.85)
  expect(report.validation.withinOne.rate).toBe(1)
  expect(report.calibration.assessed).toBe(10)
  expect(proportion(0, 0).rate).toBeNull()
})

test("缺调用、双人标注争议、相同评审人和跨集家族/图像泄漏不可通过", () => {
  const data = material()
  data.cases[10]!.runs.pop()
  data.cases[11]!.annotations[1].grade = 1
  data.cases[12]!.annotations[1].reviewer = "A"
  data.cases[13]!.family = data.cases[0]!.family
  data.cases[14]!.images[0]!.sha256 = data.cases[0]!.images[0]!.sha256
  const report = auditCalibration(data)
  expect(report.meetsPilotTargets).toBe(false)
  expect(report.validation.decisionCoverage).toBeLessThan(1)
  for (const message of ["三次", "未合议", "不同评审人", "家族泄漏", "图像复用"]) expect(report.issues.some(issue => issue.includes(message))).toBe(true)
})

test("硬性失败逐次识别、三次波动和高低质量混淆单独报告", () => {
  const data = material()
  const hard = data.cases.find(row => row.split === "validation" && row.hardFailure)!
  hard.runs[2]!.rating = 5
  const high = data.cases.find(row => row.split === "validation" && row.annotations[0].grade === 5)!
  high.runs.forEach(run => run.rating = 0)
  const report = auditCalibration(data)
  expect(report.meetsPilotTargets).toBe(false)
  expect(report.validation.hardFailureRecognition.rate).toBeLessThan(1)
  expect(report.validation.repeatWithinTolerance.rate).toBeLessThan(1)
  expect(report.validation.highMisclassifiedLow.successes).toBe(1)
  expect(report.cases.find(row => row.id === hard.id)!.median).toBe(0)
})

test("模型、Rubric、图像或量表异常使证据无效；合成材料不能当正式校准", () => {
  const data = material()
  data.source = "synthetic-test"
  data.cases[10]!.runs[0]!.model = "different-model"
  data.cases[11]!.runs[0]!.rubricSha256 = "f".repeat(64)
  data.cases[12]!.runs[0]!.imageHashes = ["e".repeat(64)]
  data.cases[13]!.runs[0]!.rating = 6
  const report = auditCalibration(data)
  expect(report.eligibleEvidence).toBe(false)
  expect(report.meetsPilotTargets).toBe(false)
  expect(report.issues.some(issue => issue.includes("合成测试"))).toBe(true)
  expect(report.validation.assessed).toBe(16)
})

test("争议合议与不同评分量表可追溯，边界容差不改变人工等级", () => {
  const data = material()
  const row = data.cases[10]!
  row.annotations[1].grade = 2
  row.consensus = {reviewer: "chair", grade: 3, reason: "独立标注争议经复核原图后合议"}
  row.runs.forEach(run => {run.rating = 60; run.ratingMax = 100})
  const report = auditCalibration(data)
  expect(report.meetsPilotTargets).toBe(true)
  expect(report.cases[10]!.median).toBe(3)
  expect(report.reviewerAgreement.exact.successes).toBe(29)
})
