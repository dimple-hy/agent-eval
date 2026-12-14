import { z } from "zod"

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const grade = z.number().int().min(0).max(5)
export const calibrationSchema = z.object({
  schemaVersion: z.literal(1),
  source: z.enum(["real-judge", "synthetic-test"]),
  model: z.string().min(1),
  policy: z.object({version: z.string().min(1), repeatTolerance: z.number().min(0).max(5),
    hardFailureMaxGrade: z.number().min(0).max(5), lowQualityMaxGrade: z.number().min(0).max(5), highQualityMinGrade: z.number().min(0).max(5)}),
  cases: z.array(z.object({
    id: z.string().min(1), family: z.string().min(1), split: z.enum(["calibration", "validation"]),
    category: z.enum(["obvious-good", "obvious-failure", "boundary-quality", "interaction-defect"]), hardFailure: z.boolean(),
    taskId: z.string().min(1), taskVersion: z.number().int().positive(),
    images: z.array(z.object({path: z.string().min(1), sha256: digest})).min(1),
    rubric: z.object({path: z.string().min(1), sha256: digest}),
    annotations: z.tuple([z.object({reviewer: z.string().min(1), reviewerType:z.enum(["human","ai"]), grade, independent: z.literal(true)}),
      z.object({reviewer: z.string().min(1), reviewerType:z.enum(["human","ai"]), grade, independent: z.literal(true)})]),
    consensus: z.object({reviewer: z.string().min(1), grade, reason: z.string().min(1)}).optional(),
    runs: z.array(z.object({
      id: z.string().min(1), model: z.string().min(1), rubricSha256: digest, imageHashes: z.array(digest).min(1),
      response: z.object({path: z.string().min(1), sha256: digest}),
      rating: z.number().nonnegative(), ratingMax: z.number().positive().max(100),
    })).max(3),
  })).min(1),
})
export type CalibrationManifest = z.infer<typeof calibrationSchema>

/** Wilson interval uses independent cases, never treats the three repeats as 3x sample size. */
export function proportion(successes: number, count: number) {
  if (!count) return {successes, count, rate: null, interval95: null}
  const p = successes / count, z2 = 1.96 ** 2, denominator = 1 + z2 / count
  const centre = (p + z2 / (2 * count)) / denominator
  const margin = 1.96 * Math.sqrt(p * (1 - p) / count + z2 / (4 * count ** 2)) / denominator
  return {successes, count, rate: p, interval95: [Math.max(0, centre - margin), Math.min(1, centre + margin)]}
}

export function auditCalibration(data: CalibrationManifest) {
  const issues: string[] = []
  if (data.source !== "real-judge") issues.push("合成测试不是正式校准证据")
  if (/stub|mock|demo/i.test(data.model)) issues.push("Judge模型必须是真实模型")
  const humanLabels = data.cases.every(row => row.annotations.every(annotation => annotation.reviewerType === "human"))
  if (!humanLabels) issues.push("AI参考标注不能冒充双人业务标注；须单独签审校准方法")
  if (data.policy.lowQualityMaxGrade >= data.policy.highQualityMinGrade) issues.push("高低质量边界必须分离")
  if (data.policy.hardFailureMaxGrade > data.policy.lowQualityMaxGrade) issues.push("硬性失败等级上限不能高于低质量边界")
  if (data.cases.length < 30) issues.push("标注案例少于30个")
  if (data.cases.filter(row => row.split === "validation").length < 20) issues.push("独立验证案例少于20个")
  if (!data.cases.some(row => row.split === "calibration")) issues.push("缺少Rubric校准案例")
  const categories = ["obvious-good", "obvious-failure", "boundary-quality", "interaction-defect"]
  for (const category of categories) {
    if (!data.cases.some(row => row.category === category)) issues.push("缺少案例类别:" + category)
    if (!data.cases.some(row => row.split === "validation" && row.category === category)) issues.push("独立验证集缺少案例类别:" + category)
  }
  const uniqueIds = new Set<string>(), runIds = new Set<string>()
  const splitFamilies = {calibration: new Set<string>(), validation: new Set<string>()}
  const splitImages = {calibration: new Set<string>(), validation: new Set<string>()}
  const assessed = data.cases.map(row => {
    const local: string[] = []
    if (uniqueIds.has(row.id)) local.push("重复案例ID")
    uniqueIds.add(row.id)
    splitFamilies[row.split].add(row.family)
    for (const image of row.images) splitImages[row.split].add(image.sha256)
    const [a, b] = row.annotations
    if (a.reviewer === b.reviewer) local.push("两份独立标注必须来自不同评审人")
    if (a.grade !== b.grade && !row.consensus) local.push("争议标注未合议")
    const humanGrade = a.grade === b.grade ? a.grade : row.consensus?.grade ?? null
    if (row.hardFailure && humanGrade !== null && humanGrade > data.policy.hardFailureMaxGrade) local.push("硬性失败标注与等级边界矛盾")
    if (row.runs.length !== 3) local.push("同证据须有三次独立调用记录")
    const grades: number[] = []
    for (const run of row.runs) {
      if (runIds.has(run.id)) local.push("重复调用ID")
      runIds.add(run.id)
      if (run.model !== data.model || run.rubricSha256 !== row.rubric.sha256) local.push("模型或Rubric不一致")
      if (JSON.stringify([...run.imageHashes].sort()) !== JSON.stringify(row.images.map(image => image.sha256).sort())) local.push("重复调用图像证据不一致")
      if (run.rating > run.ratingMax) local.push("评分超出量表")
      grades.push(run.rating / run.ratingMax * 5)
    }
    const median = grades.length === 3 ? [...grades].sort((a, b) => a - b)[1]! : null
    const range = grades.length === 3 ? Math.max(...grades) - Math.min(...grades) : null
    for (const issue of new Set(local)) issues.push(`${row.id}: ${issue}`)
    return {id: row.id, split: row.split, category: row.category, hardFailure: row.hardFailure, humanGrade,
      annotatorsAgree: a.grade === b.grade, annotatorsWithinOne: Math.abs(a.grade - b.grade) <= 1,
      valid: local.length === 0, grades, median, range,
      withinOne: humanGrade !== null && median !== null && Math.abs(humanGrade - median) <= 1,
      hardFailureRecognized: grades.length === 3 && grades.every(value => value <= data.policy.hardFailureMaxGrade),
      repeatWithinTolerance: range !== null && range <= data.policy.repeatTolerance}
  })
  for (const family of splitFamilies.calibration) if (splitFamilies.validation.has(family)) issues.push("校准/验证家族泄漏:" + family)
  for (const hash of splitImages.calibration) if (splitImages.validation.has(hash)) issues.push("校准/验证图像复用:" + hash)
  const summarize = (split: "calibration" | "validation") => {
    const planned = assessed.filter(row => row.split === split)
    const valid = planned.filter(row => row.valid && row.humanGrade !== null && row.median !== null)
    const hard = valid.filter(row => row.hardFailure)
    const low = valid.filter(row => row.humanGrade! <= data.policy.lowQualityMaxGrade)
    const high = valid.filter(row => row.humanGrade! >= data.policy.highQualityMinGrade)
    return {planned: planned.length, assessed: valid.length, decisionCoverage: planned.length ? valid.length / planned.length : 0,
      withinOne: proportion(valid.filter(row => row.withinOne).length, valid.length),
      hardFailureRecognition: proportion(hard.filter(row => row.hardFailureRecognized).length, hard.length),
      repeatWithinTolerance: proportion(valid.filter(row => row.repeatWithinTolerance).length, valid.length),
      lowMisclassifiedHigh: proportion(low.filter(row => row.median! >= data.policy.highQualityMinGrade).length, low.length),
      highMisclassifiedLow: proportion(high.filter(row => row.median! <= data.policy.lowQualityMaxGrade).length, high.length),
      categories: Object.fromEntries(categories.map(category => {
        const rows = valid.filter(row => row.category === category)
        return [category, {count: rows.length, withinOne: proportion(rows.filter(row => row.withinOne).length, rows.length)}]
      }))}
  }
  const calibration = summarize("calibration"), validation = summarize("validation")
  if (!validation.hardFailureRecognition.count) issues.push("独立验证集没有硬性失败样例")
  const meetsPilotTargets = issues.length === 0 && validation.withinOne.rate !== null && validation.withinOne.rate >= 0.9 &&
    validation.hardFailureRecognition.rate === 1 && assessed.every(row => row.repeatWithinTolerance)
  return {source: data.source, model: data.model, policy: data.policy, eligibleEvidence: issues.length === 0, meetsPilotTargets,
    issues, humanLabels, reviewerAgreement: {exact: proportion(assessed.filter(row => row.annotatorsAgree).length, assessed.length),
      withinOne: proportion(assessed.filter(row => row.annotatorsWithinOne).length, assessed.length)},
    calibration, validation, cases: assessed,
    limitation: "本报告检查输入声明及统计，不能单独认证调用来源或双人标注独立性；原始响应、人工签审和策略发布仍须复核。"}
}
