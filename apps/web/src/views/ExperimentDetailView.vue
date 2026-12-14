<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, errorMessage } from '../api'
import { normalizeExperimentDetail } from '../utils/normalize'
import EmptyState from '../components/EmptyState.vue'
import {
  experimentStatusMeta,
  trialStatusMeta,
  configCheckMeta,
  fmtDuration,
  fmtTs,
  pctNumber,
} from '../utils/format'
import type { Experiment, ExperimentVariant, Trial } from '../types'

const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id))
const loading = ref(true)
const error = ref('')
const operating = ref(false)
const experiment = ref<Experiment | null>(null)
const trials = ref<Trial[]>([])

async function load() {
  loading.value = true
  error.value = ''
  try {
    const d = await api.experiment(id.value)
    const norm = normalizeExperimentDetail(d)
    experiment.value = norm.experiment
    trials.value = norm.trials
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

const statusMeta = computed(() =>
  experiment.value ? experimentStatusMeta(experiment.value.status) : null,
)

const variantSummaries = computed(() => {
  const exp = experiment.value
  if (!exp) return []
  const byVariant = exp.summary?.scoreByVariant ?? {}
  return exp.variants.map((v: ExperimentVariant) => {
    const vs = byVariant[v.id] ?? {}
    return {
      variant: v,
      agentName: (v.agentConfigSnapshot as { name?: string } | null | undefined)?.name ?? v.agentConfigId,
      scoreAvg: vs.scoreAvg ?? exp.summary?.scoreAvg ?? null,
      passRate: vs.passRate ?? exp.summary?.passRate ?? null,
      coverageRate: vs.coverageRate ?? exp.summary?.coverageRate ?? null,
    }
  })
})

const variantSpan = computed(() => {
  const n = variantSummaries.value.length
  return n ? Math.max(4, Math.floor(24 / n)) : 24
})

function configMeta(row: Trial) {
  return configCheckMeta(row.configCheck)
}

async function runAction(action: 'start' | 'stop') {
  const exp = experiment.value
  if (!exp) return
  const verb = action === 'start' ? '启动' : '停止'
  try {
    await ElMessageBox.confirm(`确认${verb}实验「${exp.name}」？`, `${verb}实验`, { type: 'warning' })
  } catch {
    return
  }
  operating.value = true
  try {
    if (action === 'start') {
      await api.startExperiment(exp.id)
      ElMessage.success('实验已启动')
    } else {
      await api.stopExperiment(exp.id)
      ElMessage.success('已发出停止指令')
    }
    await load()
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    operating.value = false
  }
}
</script>

<template>
  <el-alert v-if="experiment?.budgetState" :title="`已采集 Token：${experiment.budgetState.usedTokens}；未知用量尝试：${experiment.budgetState.unknownAttempts}；整场剩余 Token：${experiment.budgetState.totalRemaining ?? '未限制'}；估算金额：${experiment.budgetState.estimatedCost ?? '未配置单价'}${experiment.budgetState.exhausted ? '；'+experiment.budgetState.exhausted : ''}`" type="info" :closable="false" class="mb-16" />
  <p v-if="experiment"><a :href="'/api/experiments/'+experiment.id+'/report?format=html'">下载 HTML 报告</a> · <a :href="'/api/experiments/'+experiment.id+'/report?format=json'">下载 JSON 报告</a></p>
  <el-alert v-if="experiment" :title="`${experiment.mode === 'formal' ? '正式实验' : '调试实验'} · 冻结任务版本：${Object.entries(experiment.taskVersions ?? {}).map(([id,v])=>id+' v'+v).join('、')}`" type="info" :closable="false" class="mb-16" />
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <template v-if="experiment">
      <div class="card mb-16">
        <div class="flex-between mb-12">
          <div>
            <h3 class="card-title" style="margin-bottom: 4px">
              {{ experiment.name }}
              <el-tag v-if="statusMeta" :type="statusMeta.type" size="small" class="ml-8">{{ statusMeta.label }}</el-tag>
            </h3>
            <span class="text-muted mono">{{ experiment.id }}</span>
          </div>
          <div>
            <el-button type="primary" :disabled="experiment.status === 'running'" :loading="operating" @click="runAction('start')">启动</el-button>
            <el-button type="danger" plain :disabled="experiment.status !== 'running'" :loading="operating" @click="runAction('stop')">停止</el-button>
          </div>
        </div>
        <el-descriptions :column="4" size="small" border>
          <el-descriptions-item label="类型">{{ experiment.type === 'ab' ? 'A/B 对比' : '单 Agent' }}</el-descriptions-item>
          <el-descriptions-item label="任务数">{{ experiment.taskVersionIds?.length ?? 0 }}</el-descriptions-item>
          <el-descriptions-item label="重复次数">{{ experiment.repeatCount }}</el-descriptions-item>
          <el-descriptions-item label="通过分">{{ experiment.passScore ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="覆盖率要求">{{ experiment.evidenceCoverageRequired ? '是' : '否' }}</el-descriptions-item>
          <el-descriptions-item label="评分档">{{ experiment.scoringProfileId ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="Trial 数">{{ experiment.summary?.trialCount ?? trials.length }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ fmtTs(experiment.createdAt) }}</el-descriptions-item>
        </el-descriptions>
      </div>

      <el-row :gutter="16" class="mb-16">
        <el-col v-for="vs in variantSummaries" :key="vs.variant.id" :xs="24" :sm="12" :md="variantSpan">
          <div class="card">
            <h3 class="card-title">
              变体：{{ vs.variant.label }}
              <span class="text-muted" style="font-weight: 400">{{ vs.agentName }}</span>
            </h3>
            <el-descriptions :column="3" size="small">
              <el-descriptions-item label="平均分">
                <b>{{ vs.scoreAvg != null ? vs.scoreAvg.toFixed(1) : '—' }}</b>
              </el-descriptions-item>
              <el-descriptions-item label="通过率">{{ pctNumber(vs.passRate).toFixed(1) }}%</el-descriptions-item>
              <el-descriptions-item label="覆盖率">{{ pctNumber(vs.coverageRate).toFixed(1) }}%</el-descriptions-item>
            </el-descriptions>
          </div>
        </el-col>
      </el-row>

      <div class="card">
        <h3 class="card-title">Trial 列表（{{ trials.length }}）</h3>
        <el-table v-if="trials.length" :data="trials" size="small" row-class-name="row-clickable" @row-click="(row: Trial) => router.push(`/trials/${row.id}`)">
          <el-table-column prop="id" label="ID" min-width="200">
            <template #default="{ row }"><span class="id-cell">{{ row.id }}</span></template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="trialStatusMeta(row.status).type" size="small">{{ trialStatusMeta(row.status).label }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="任务" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">{{ row.taskVersion?.name ?? row.taskVersionId }}</template>
          </el-table-column>
          <el-table-column label="变体" width="100">
            <template #default="{ row }">{{ row.variantLabel ?? row.variantId }}</template>
          </el-table-column>
          <el-table-column label="耗时" width="90">
            <template #default="{ row }">{{ fmtDuration(row.startedAt, row.finishedAt) }}</template>
          </el-table-column>
          <el-table-column label="分数" width="70">
            <template #default="{ row }">{{ row.score?.score != null ? row.score.score.toFixed(1) : '—' }}</template>
          </el-table-column>
          <el-table-column label="覆盖率" width="80">
            <template #default="{ row }">{{ pctNumber(row.score?.coverageRate) }}%</template>
          </el-table-column>
          <el-table-column label="配置校验" width="110">
            <template #default="{ row }">
              <el-tag v-if="configMeta(row as Trial)" :type="configMeta(row as Trial)?.type" size="small">
                {{ configMeta(row as Trial)?.label }}
              </el-tag>
              <span v-else class="text-muted">—</span>
            </template>
          </el-table-column>
        </el-table>
        <EmptyState v-else text="该实验暂无 Trial（启动后生成）" />
      </div>
    </template>

    <EmptyState v-else-if="!loading && !error" text="实验不存在或已被删除" />
  </div>
</template>

<style scoped>
.ml-8 {
  margin-left: 8px;
}
</style>
