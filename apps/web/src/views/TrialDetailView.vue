<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, errorMessage } from '../api'
import { normalizeTrialDetail } from '../utils/normalize'
import TraceTimeline from '../components/TraceTimeline.vue'
import CoverageBar from '../components/CoverageBar.vue'
import ScoreBadge from '../components/ScoreBadge.vue'
import EmptyState from '../components/EmptyState.vue'
import {
  trialStatusMeta,
  configCheckMeta,
  coverageStateMeta,
  artifactKindMeta,
  evalStatusMeta,
  fmtBytes,
  fmtDuration,
  fmtNum,
  fmtRaw,
  fmtTs,
  pctNumber,
  type TagType,
} from '../utils/format'
import type { Artifact, Evaluation, Evidence, Experiment, Score, Trial, TrialDetail } from '../types'

const route = useRoute()
const id = computed(() => String(route.params.id))

const loading = ref(true)
const error = ref('')
const operating = ref(false)
const reviewing = ref('')
const reviewEvidence = ref<Array<{id: string; ref: string}>>([])
const reviewForm = ref({reviewer: '', reason: '', evidenceId: '', verdict: 'unverified'})
async function openReview(runId: string) {
  const result = await api.runEvidence(runId)
  reviewEvidence.value = result.records.flatMap(record => record.evidence.map(e => ({id: e.id, ref: record.key + ' · ' + e.ref})))
  reviewForm.value = {reviewer: '', reason: '', evidenceId: '', verdict: 'unverified'}
  reviewing.value = runId
}
async function saveReview() {
  await api.review(reviewing.value, reviewForm.value)
  reviewing.value = ''
  await load()
}
const detail = ref<TrialDetail | null>(null)
const experiments = ref<Experiment[]>([])

const trial = computed<Trial | null>(() => detail.value?.trial ?? null)
const traceEvents = computed(() => detail.value?.traceEvents ?? [])
const artifacts = computed(() => detail.value?.artifacts ?? [])
const evaluations = computed(() => detail.value?.evaluations ?? [])
const scores = computed(() => detail.value?.scores ?? [])
const score = computed(() => detail.value?.score ?? null)

const sortedScores = computed(() =>
  [...scores.value].sort((a, b) => {
    const da = a.dimension ?? ''
    const db = b.dimension ?? ''
    const ma = a.metricId ?? ''
    const mb = b.metricId ?? ''
    return da === db ? ma.localeCompare(mb) : da.localeCompare(db)
  }),
)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const d = await api.trial(id.value)
    detail.value = normalizeTrialDetail(d)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

async function loadExperiments() {
  try {
    experiments.value = (await api.experiments()).items
  } catch {
    experiments.value = []
  }
}

onMounted(() => {
  void loadExperiments()
  void load()
})

const experimentName = computed(() => {
  const tid = trial.value?.experimentId
  return experiments.value.find((e) => e.id === tid)?.name ?? tid ?? '—'
})

async function abortTrial() {
  if (!trial.value) return
  try {
    await ElMessageBox.confirm('确认中止该 Trial？已产出的结果会保留。', '中止执行', { type: 'warning' })
  } catch {
    return
  }
  operating.value = true
  try {
    await api.abortTrial(trial.value.id)
    ElMessage.success('已发出中止指令')
    await load()
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    operating.value = false
  }
}

async function reevaluate(mode: 'judge' | 'recompute') {
  if (!trial.value) return
  operating.value = true
  try {
    await api.reevaluate(trial.value.id, mode)
    ElMessage.success("已生成新评价版本")
    await load()
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    operating.value = false
  }
}

/* ---- 产物预览 ---- */
const previewOpen = ref(false)
const previewLoading = ref(false)
const previewTitle = ref('')
const previewKind = ref<'text' | 'html'>('text')
const previewText = ref('')
const previewHtml = ref('')

async function openPreview(a: Artifact) {
  previewTitle.value = a.path
  previewKind.value = 'text'
  previewText.value = ''
  previewHtml.value = ''
  previewOpen.value = true
  previewLoading.value = true
  try {
    const content = await api.artifactContent(a.id)
    const mime = (a.mime ?? '').toLowerCase()
    if (typeof content === 'string') {
      if (mime.includes('html')) {
        previewKind.value = 'html'
        previewHtml.value = content
        return
      }
      previewKind.value = 'text'
      try {
        previewText.value = JSON.stringify(JSON.parse(content), null, 2)
      } catch {
        previewText.value = content
      }
      return
    }
    previewKind.value = 'text'
    previewText.value = JSON.stringify(content, null, 2)
  } catch (e) {
    previewKind.value = 'text'
    previewText.value = `无法预览：${errorMessage(e)}`
  } finally {
    previewLoading.value = false
  }
}

/* ---- 评分 / 证据辅助 ---- */
function ratingPct(rating: number): number {
  if (!Number.isFinite(rating)) return 0
  return Math.max(0, Math.min(100, (rating / 5) * 100))
}

const artifactById = computed(() => new Map(artifacts.value.map((a) => [a.id, a])))

function evidenceTypeTag(type: string): TagType {
  if (type === 'assert') return 'success'
  if (type === 'log') return 'warning'
  if (type === 'reason') return 'primary'
  return 'info'
}

function evidenceArtifact(ev: Evidence): Artifact | undefined {
  return artifactById.value.get(ev.ref)
}

function openEvidence(ev: Evidence) {
  const artifact = evidenceArtifact(ev)
  if (artifact) void openPreview(artifact)
}

function configMeta(t: Trial) {
  return configCheckMeta(t.configCheck)
}

function durationText(e: Evaluation): string {
  return fmtDuration(e.startedAt, e.finishedAt)
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <el-dialog :model-value="!!reviewing" title="人工复核" @close="reviewing = ''">
      <el-form label-width="80">
        <el-form-item label="复核人"><el-input v-model="reviewForm.reviewer" /></el-form-item>
        <el-form-item label="证据"><el-select v-model="reviewForm.evidenceId"><el-option v-for="e in reviewEvidence" :key="e.id" :value="e.id" :label="e.ref" /></el-select></el-form-item>
        <el-form-item label="判定"><el-select v-model="reviewForm.verdict"><el-option label="通过" value="passed" /><el-option label="失败" value="failed" /><el-option label="待核实" value="unverified" /></el-select></el-form-item>
        <el-form-item label="理由"><el-input type="textarea" v-model="reviewForm.reason" /></el-form-item>
      </el-form>
      <template #footer><el-button type="primary" :disabled="!reviewForm.reason.trim() || !reviewForm.reviewer.trim() || !reviewForm.evidenceId" @click="saveReview">保存复核</el-button></template>
    </el-dialog>
    <template v-if="trial">
      <div class="card mb-16">
        <div class="flex-between mb-12">
          <div>
            <h3 class="card-title" style="margin-bottom: 4px">
              Trial 详情
              <el-tag :type="trialStatusMeta(trial.status).type" size="small" class="ml-8">{{ trialStatusMeta(trial.status).label }}</el-tag>
              <el-tag v-if="configMeta(trial)" :type="configMeta(trial)?.type" size="small" class="ml-8">{{ configMeta(trial)?.label }}</el-tag>
            </h3>
            <span class="text-muted mono">{{ trial.id }}</span>
          </div>
          <div>
            <el-button type="primary" plain :loading="operating" @click="reevaluate('judge')">重新评价</el-button>
            <el-button v-if="detail?.evaluationRuns?.length" :loading="operating" @click="reevaluate('recompute')">按原观测重算</el-button>
            <el-button type="danger" plain :loading="operating" @click="abortTrial">中止</el-button>
          </div>
        </div>
        <el-collapse>
          <el-collapse-item title="运行尝试与配置" name="attempts">
            <el-table :data="detail?.attempts ?? []">
              <el-table-column prop="attempt" label="尝试" width="80" />
              <el-table-column prop="result.status" label="结果" width="120" />
              <el-table-column prop="usage.tokens" label="Token" width="100" />
              <el-table-column prop="usage.durationMs" label="耗时（ms）" width="120" />
              <el-table-column prop="workspaceDir" label="工作目录" />
            </el-table>
            <h4>期望配置</h4><pre>{{ JSON.stringify(trial.expectedConfig ?? {}, null, 2) }}</pre>
            <h4>实际配置</h4><pre>{{ JSON.stringify(trial.actualConfig ?? null, null, 2) }}</pre>
          </el-collapse-item>
        </el-collapse>
        <el-descriptions :column="4" size="small" border>
          <el-descriptions-item label="实验">{{ experimentName }}</el-descriptions-item>
          <el-descriptions-item label="任务">{{ trial.taskVersion?.name ?? trial.taskVersionId }}</el-descriptions-item>
          <el-descriptions-item label="变体">{{ trial.variantLabel ?? trial.variantId }}</el-descriptions-item>
          <el-descriptions-item v-if="detail?.evaluationRuns?.length" label="评价历史">
            <div v-for="run in detail.evaluationRuns" :key="run.id">
              <a :href="'/evaluation-runs/' + run.id" target="_blank" rel="noopener">{{ new Date(run.createdAt).toLocaleString() }} · {{ run.verdict }}</a>
            </div>
            <el-button link @click="openReview(detail.evaluationRuns[0]!.id)">人工复核</el-button>
          </el-descriptions-item>
          <el-descriptions-item label="尝试次数">{{ trial.attempt ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ fmtTs(trial.startedAt) }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ fmtTs(trial.finishedAt) }}</el-descriptions-item>
          <el-descriptions-item label="耗时">{{ fmtDuration(trial.startedAt, trial.finishedAt) }}</el-descriptions-item>
          <el-descriptions-item label="Trace / 产物">{{ trial.traceCount ?? traceEvents.length }} / {{ trial.artifactCount ?? artifacts.length }}</el-descriptions-item>
          <el-descriptions-item v-if="trial.agentError" label="Agent 错误" :span="4">
            <span class="text-danger">{{ trial.agentError }}</span>
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <el-row :gutter="16" class="mb-16">
        <!-- 左：Trace 时间线 -->
        <el-col :xs="24" :lg="8">
          <div class="card column-card">
            <h3 class="card-title">Trace 时间线（{{ traceEvents.length }}）</h3>
            <div class="column-scroll">
              <TraceTimeline :events="traceEvents" />
            </div>
          </div>
        </el-col>

        <!-- 中：Artifacts -->
        <el-col :xs="24" :lg="8">
          <div class="card column-card">
            <h3 class="card-title">Artifacts（{{ artifacts.length }}）</h3>
            <div class="column-scroll">
              <template v-if="artifacts.length">
                <div v-for="a in artifacts" :key="a.id" class="artifact-row">
                  <div class="artifact-head">
                    <el-tag :type="artifactKindMeta(a.kind).type" size="small">{{ artifactKindMeta(a.kind).label }}</el-tag>
                    <span class="artifact-path mono" :title="a.path">{{ a.path }}</span>
                    <el-tag v-if="a.isFinal" type="success" size="small" effect="plain">final</el-tag>
                  </div>
                  <div class="artifact-meta">
                    <span>{{ fmtBytes(a.size) }}</span>
                    <span class="mono">sha256: {{ a.sha256 ? a.sha256.slice(0, 8) : '—' }}</span>
                    <span v-if="a.phase" class="text-muted">{{ a.phase }}</span>
                    <el-button link type="primary" size="small" @click="openPreview(a)">预览</el-button>
                  </div>
                </div>
              </template>
              <EmptyState v-else text="暂无产物" compact />
            </div>
          </div>
        </el-col>

        <!-- 右：评分 -->
        <el-col :xs="24" :lg="8">
          <div class="card column-card">
            <h3 class="card-title">评分</h3>
            <div class="column-scroll">
              <div class="score-summary">
                <div class="score-top">
                  <div class="score-value">{{ score?.score != null ? score.score.toFixed(1) : '—' }}</div>
                  <div class="score-badges">
                    <ScoreBadge :verdict="score?.verdict" :pass="score?.pass ?? null" :formal="score?.formal ?? null" />
                    <div class="text-muted" style="margin-top: 4px">综合分</div>
                  </div>
                </div>
                <div class="coverage-block">
                  <div class="flex-between mb-12">
                    <span class="text-muted">证据覆盖率</span>
                    <span class="text-muted">{{ pctNumber(score?.coverageRate).toFixed(1) }}%</span>
                  </div>
                  <CoverageBar :rate="score?.coverageRate" />
                </div>
                <el-alert
                  v-if="score && score.formal === false"
                  title="证据覆盖率未达标，当前为参考分，不产出正式综合分"
                  type="warning"
                  :closable="false"
                  class="mt-12"
                />
              </div>

              <el-table v-if="sortedScores.length" :data="sortedScores" size="small" class="score-table">
                <el-table-column label="指标" min-width="120">
                  <template #default="{ row }">
                    <div>{{ row.name }}</div>
                    <div class="id-cell">{{ row.metricId }} · {{ row.dimension }}</div>
                  </template>
                </el-table-column>
                <el-table-column label="评分" width="110">
                  <template #default="{ row }">
                    <el-progress :percentage="ratingPct(row.rating)" :stroke-width="6" :show-text="false" :color="row.rating >= 4 ? '#67C23A' : row.rating >= 3 ? '#E6A23C' : '#F56C6C'" />
                    <span class="rating-text">{{ fmtNum(row.rating, 1) }}/5</span>
                  </template>
                </el-table-column>
                <el-table-column label="加权" width="60">
                  <template #default="{ row }">{{ fmtNum(row.weightedScore, 2) }}</template>
                </el-table-column>
                <el-table-column label="覆盖" width="80">
                  <template #default="{ row }">
                    <el-tag :type="coverageStateMeta(row.coverageState).type" size="small">{{ coverageStateMeta(row.coverageState).label }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="原始值" min-width="90" show-overflow-tooltip>
                  <template #default="{ row }">{{ fmtRaw(row.rawValue) }}</template>
                </el-table-column>
              </el-table>
              <EmptyState v-else text="暂无指标评分" compact />
            </div>
          </div>
        </el-col>
      </el-row>

      <div class="card">
        <h3 class="card-title">评价记录（{{ evaluations.length }}）</h3>
        <el-table v-if="evaluations.length" :data="evaluations" size="small">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="eval-detail">
                <template v-if="row.observations?.length">
                  <div v-for="obs in row.observations" :key="obs.id" class="obs-row">
                    <div class="obs-head">
                      <el-tag size="small" effect="plain">{{ obs.metricId }}</el-tag>
                      <span class="mono">{{ fmtRaw(obs.rawValue) }}</span>
                      <span v-if="obs.unit" class="text-muted">{{ obs.unit }}</span>
                    </div>
                    <div v-if="obs.evidence?.length" class="evidence-list">
                      <div v-for="ev in obs.evidence" :key="ev.id" class="evidence-item">
                        <el-tag size="small" :type="evidenceTypeTag(ev.type)" effect="plain">{{ ev.type }}</el-tag>
                        <el-button v-if="evidenceArtifact(ev)" link type="primary" size="small" @click="openEvidence(ev)">
                          {{ ev.ref }}
                        </el-button>
                        <span v-else class="mono">{{ ev.ref }}</span>
                        <span v-if="ev.content != null" class="text-muted evidence-content">{{ fmtRaw(ev.content) }}</span>
                      </div>
                    </div>
                  </div>
                </template>
                <EmptyState v-else text="该评价无 observations / evidence 明细" compact />
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="evaluatorId" label="Evaluator" min-width="140" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="evalStatusMeta(row.status).type" size="small">{{ evalStatusMeta(row.status).label }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="开始时间" width="170">
            <template #default="{ row }">{{ fmtTs(row.startedAt) }}</template>
          </el-table-column>
          <el-table-column label="结束时间" width="170">
            <template #default="{ row }">{{ fmtTs(row.finishedAt) }}</template>
          </el-table-column>
          <el-table-column label="耗时" width="90">
            <template #default="{ row }">{{ durationText(row as Evaluation) }}</template>
          </el-table-column>
          <el-table-column label="错误" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.error" class="text-danger">{{ row.error }}</span>
              <span v-else class="text-muted">—</span>
            </template>
          </el-table-column>
        </el-table>
        <EmptyState v-else text="暂无评价记录" compact />
      </div>
    </template>

    <EmptyState v-else-if="!loading && !error" text="Trial 不存在或已被删除" />

    <!-- 产物预览弹窗 -->
    <el-dialog v-model="previewOpen" :title="previewTitle" width="72%" top="6vh" destroy-on-close>
      <div v-loading="previewLoading" class="preview-body">
        <iframe v-if="previewKind === 'html'" :srcdoc="previewHtml" class="preview-frame" sandbox="" />
        <pre v-else class="preview-text">{{ previewText }}</pre>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.ml-8 {
  margin-left: 8px;
}
.column-card {
  height: 640px;
  display: flex;
  flex-direction: column;
  margin-bottom: 16px;
}
.column-scroll {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}
.score-summary {
  border-bottom: 1px solid #f0f2f5;
  padding-bottom: 12px;
  margin-bottom: 12px;
}
.score-top {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
}
.score-value {
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  color: #1f2937;
  font-variant-numeric: tabular-nums;
}
.score-table {
  --el-table-header-bg-color: #f8fafc;
}
.rating-text {
  font-size: 12px;
  color: #606266;
}
.artifact-row {
  padding: 8px 0;
  border-bottom: 1px solid #f0f2f5;
}
.artifact-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.artifact-path {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.artifact-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: #606266;
  margin-top: 4px;
}
.eval-detail {
  padding: 8px 16px 8px 48px;
}
.obs-row {
  padding: 6px 0;
  border-bottom: 1px dashed #ebeef5;
}
.obs-head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}
.evidence-list {
  margin: 4px 0 0 0;
  padding-left: 8px;
}
.evidence-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 2px 0;
  min-width: 0;
}
.evidence-content {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 420px;
}
.preview-body {
  min-height: 200px;
}
.preview-frame {
  width: 100%;
  height: 64vh;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  background: #fff;
}
.preview-text {
  margin: 0;
  max-height: 64vh;
  overflow: auto;
  background: #f8fafc;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  padding: 12px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
</style>
