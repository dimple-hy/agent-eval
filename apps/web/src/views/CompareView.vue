<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { api, errorMessage } from '../api'
import StatCard from '../components/StatCard.vue'
import BarChart from '../components/BarChart.vue'
import RadarChart from '../components/RadarChart.vue'
import EmptyState from '../components/EmptyState.vue'
import { pctNumber } from '../utils/format'
import { Aim, DataAnalysis, VideoPlay, CircleCheck } from '@element-plus/icons-vue'
import type { CompareResult, Experiment, MetricMeta, CompareVariant } from '../types'

const PALETTE = ['#409EFF', '#67C23A', '#E6A23C', '#F56C6C', '#909399', '#8e44ad']

const experiments = ref<Experiment[]>([])
const selectedId = ref('')
const baselineOptions = ref<Array<{id: string; name: string}>>([])
const savedBaseline = ref('')
const result = ref<CompareResult | null>(null)
const loading = ref(false)
const error = ref('')

async function loadExperiments() {
  try {
    experiments.value = (await api.experiments()).items
    baselineOptions.value = (await api.baselines()).items
  } catch (e) {
    error.value = errorMessage(e)
  }
}
onMounted(loadExperiments)

async function runCompare() {
  if (!selectedId.value) return
  loading.value = true
  error.value = ''
  result.value = null
  try {
    result.value = await api.compare(selectedId.value)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

async function freezeBaseline() {
  const experiment = result.value
  const baseline = experiment?.variants[0]
  if (!experiment || !baseline) return
  try {
    await api.freezeBaseline(experiment.experimentId, baseline.id)
    baselineOptions.value = (await api.baselines()).items
    ElMessage.success('已保存基线快照')
  } catch (e) { error.value = errorMessage(e) }
}

async function confirmRegression(baselineId: string, candidateId: string) {
  try {
    const { value } = await ElMessageBox.prompt('填写证据或原因', '确认退化', { inputPattern: /\S/, inputErrorMessage: '请输入原因' })
    await api.confirmRegression(baselineId, candidateId, value)
    ElMessage.success('已记入回归台账')
  } catch (e) { if (e instanceof Error) error.value = errorMessage(e) }
}

const variants = computed<CompareVariant[]>(() => result.value?.variants ?? [])

/* ---- 统计卡 ---- */
const totalTrials = computed(() => variants.value.reduce((sum, v) => sum + (v.trials ?? 0), 0))
const completedTrials = computed(() => variants.value.reduce((sum, v) => sum + (v.completed ?? 0), 0))

/* ---- 变体分数对比 ---- */
const scoreCompare = computed(() => ({
  categories: variants.value.map((v) => v.label),
  series: [
    { name: '平均分', data: variants.value.map((v) => v.scoreAvg == null ? null : round1(v.scoreAvg)), color: '#409EFF' },
    {
      name: '中位分',
      data: variants.value.map((v) => (v.scoreMedian != null ? round1(v.scoreMedian) : 0)),
      color: '#67C23A',
    },
  ],
}))

/* ---- 通过率 / 覆盖率 ---- */
const passCoverage = computed(() => ({
  categories: ['通过率', '证据覆盖率'],
  series: [
    { name: '通过率', data: variants.value.map((v) => round1(pctNumber(v.passRate))), color: '#67C23A' },
    { name: '覆盖率', data: variants.value.map((v) => round1(pctNumber(v.coverageRate))), color: '#E6A23C' },
  ],
}))

/* ---- 各维度平均分雷达 ---- */
const dimensionRadar = computed(() => {
  const dims = result.value?.dimensionMeta ?? []
  return {
    indicators: dims.map((d) => ({ name: d.name })),
    series: variants.value.map((v, i) => ({
      name: v.label,
      value: dims.map((d) => round1(v.scoreByDimension?.[d.id]?.avg ?? 0)),
      color: PALETTE[i % PALETTE.length],
    })),
  }
})

/* ---- 分数分布直方图 ---- */
const hasDistribution = computed(() => variants.value.some((v) => (v.scoreDistribution?.length ?? 0) > 0))

const distribution = computed(() => {
  const n = Math.max(variants.value[0]?.scoreDistribution?.length ?? 0, 1)
  const step = 100 / n
  return {
    categories: Array.from({ length: n }, (_, i) => `${Math.round(i * step)}-${Math.round((i + 1) * step)}`),
    series: variants.value.map((v, i) => ({
      name: v.label,
      data: v.scoreDistribution ?? [],
      color: PALETTE[i % PALETTE.length],
    })),
  }
})

/* ---- 指标明细表 ---- */
interface MetricColumn {
  prop: string
  label: string
  width?: number
  minWidth?: number
  numeric?: boolean
}

interface MetricRow extends Record<string, unknown> {
  id: string
  name: string
  dimension: string
  weight: number
}

const metricColumns = computed<MetricColumn[]>(() => {
  const cols: MetricColumn[] = [
    { prop: 'name', label: '指标', minWidth: 150 },
    { prop: 'dimension', label: '维度', width: 90 },
    { prop: 'weight', label: '权重', width: 64, numeric: true },
  ]
  for (const v of variants.value) {
    cols.push({ prop: `${v.id}_avg`, label: `${v.label} 均值`, width: 96, numeric: true })
    cols.push({ prop: `${v.id}_min`, label: '最小', width: 72, numeric: true })
    cols.push({ prop: `${v.id}_max`, label: '最大', width: 72, numeric: true })
  }
  return cols
})

const metricRows = computed<MetricRow[]>(() => {
  const r = result.value
  if (!r) return []
  return r.metricMeta.map((m: MetricMeta) => {
    const row: MetricRow = { id: m.id, name: m.name, dimension: m.dimension, weight: m.weight }
    for (const v of r.variants) {
      const st = v.scoreByMetric?.[m.id]
      row[`${v.id}_avg`] = st?.avg != null ? round1(st.avg) : null
      row[`${v.id}_min`] = st?.min != null ? round1(st.min) : null
      row[`${v.id}_max`] = st?.max != null ? round1(st.max) : null
    }
    return row
  })
})

function cellClass(v: unknown): string {
  if (typeof v !== 'number') return ''
  if (v >= 80) return 'cell-good'
  if (v >= 60) return 'cell-mid'
  return 'cell-bad'
}

function cellText(v: unknown): string {
  return typeof v === 'number' ? v.toFixed(1) : '—'
}

function round1(v: number): number {
  return Math.round(v * 10) / 10
}

function statCards() {
  return [
    { label: '变体数', value: variants.value.length, icon: Aim, color: '#409EFF' },
    { label: 'Trial 总数', value: totalTrials.value, icon: VideoPlay, color: '#E6A23C' },
    { label: '已完成', value: completedTrials.value, icon: DataAnalysis, color: '#67C23A' },
    { label: '通过分', value: result.value?.passScore ?? '—', icon: CircleCheck, color: '#F56C6C' },
  ]
}
</script>

<template>
  <div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card mb-16">
      <div class="card-title">
        <span>实验组对比分析</span>
        <div class="flex" style="gap: 12px">
          <el-select v-model="selectedId" placeholder="选择实验" filterable clearable style="width: 340px" @change="runCompare">
            <el-option v-for="e in experiments" :key="e.id" :value="e.id" :label="e.name" />
          </el-select>
          <el-button type="primary" :loading="loading" :disabled="!selectedId" @click="runCompare">分析</el-button>
        </div>
      </div>
    </div>

    <EmptyState v-if="!selectedId" :text="experiments.length ? '请选择实验以查看对比分析' : '暂无实验，请先在「实验管理」创建并启动实验'" />

    <div v-else-if="result && variants.length" v-loading="loading">
      <section v-if="result.statistics?.length" class="card mb-16">
        <h3 class="card-title">任务级分差与不确定性</h3>
        <el-table :data="result.statistics">
          <el-table-column prop="candidateLabel" label="候选" />
          <el-table-column prop="tasks" label="有效任务数" />
          <el-table-column label="平均分差"><template #default="{row}">{{ row.mean.toFixed(2) }}</template></el-table-column>
          <el-table-column label="95% bootstrap 区间"><template #default="{row}">{{ row.interval95 ? row.interval95.map((n: number)=>n.toFixed(2)).join(' ～ ') : '样本不足' }}</template></el-table-column>
          <el-table-column label="样本提示"><template #default="{row}">{{ row.lowSample ? '低样本，需复核' : '按任务汇总' }}</template></el-table-column>
        </el-table>
      </section>
      <section class="card mb-16">
        <div class="card-title"><span>正式判定</span>
          <el-select v-model="savedBaseline" clearable placeholder="选择历史基线" style="width: 220px">
            <el-option v-for="b in baselineOptions" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
        </div>
        <el-table :data="variants">
          <el-table-column prop="label" label="变体" />
          <el-table-column v-if="savedBaseline" label="历史对比"><template #default="{ row }"><a :href="'/api/baselines/' + savedBaseline + '/compare/' + row.id" target="_blank" rel="noopener">打开配对报告</a></template></el-table-column>
          <el-table-column label="已判定 / 计划"><template #default="{ row }">{{ row.formalResults?.judged ?? '—' }} / {{ row.formalResults?.planned ?? '—' }}</template></el-table-column>
          <el-table-column label="通过 / 已判定"><template #default="{ row }">{{ row.formalResults?.passed ?? '—' }} / {{ row.formalResults?.judged ?? '—' }}</template></el-table-column>
          <el-table-column label="正式通过率"><template #default="{ row }">{{ row.formalResults?.passRate == null ? '—' : (100 * row.formalResults.passRate).toFixed(1) + '%' }}</template></el-table-column>
        </el-table>
      </section>
      <div v-if="result.pairs?.length" class="card mb-16">
        <div class="card-title"><span>同任务配对结果</span><el-button @click="freezeBaseline">保存基线</el-button></div>
        <el-table :data="result.pairs">
          <el-table-column prop="task" label="任务" />
          <el-table-column prop="version" label="任务版本" />
          <el-table-column prop="repeat" label="重复序号" />
          <el-table-column prop="candidateLabel" label="候选组" />
          <el-table-column label="基线判定"><template #default="{ row }"><router-link v-if="row.baselineId" :to="'/trials/' + row.baselineId">{{ row.baselineVerdict }}</router-link></template></el-table-column>
          <el-table-column label="候选判定"><template #default="{ row }"><router-link :to="'/trials/' + row.candidateId">{{ row.candidateVerdict }}</router-link></template></el-table-column>
          <el-table-column label="候选分差"><template #default="{ row }">{{ row.delta == null ? '证据不足' : row.delta.toFixed(1) }}</template></el-table-column>
          <el-table-column label="回归"><template #default="{ row }"><el-button v-if="row.regression || row.delta < 0" link @click="confirmRegression(row.baselineId, row.candidateId)">确认退化</el-button></template></el-table-column>
        </el-table>
      </div>
      <el-row :gutter="16" class="mb-16">
        <el-col v-for="card in statCards()" :key="card.label" :xs="12" :sm="6">
          <div class="card">
            <StatCard v-bind="card" />
          </div>
        </el-col>
      </el-row>

      <el-row :gutter="16" class="mb-16">
        <el-col :xs="24" :md="12">
          <div class="card">
            <h3 class="card-title">变体分数对比</h3>
            <BarChart :categories="scoreCompare.categories" :series="scoreCompare.series" :height="300" y-axis-name="分" />
          </div>
        </el-col>
        <el-col :xs="24" :md="12">
          <div class="card">
            <h3 class="card-title">原评分档通过率 / 证据覆盖率</h3>
            <BarChart :categories="passCoverage.categories" :series="passCoverage.series" :height="300" y-axis-name="%" />
          </div>
        </el-col>
      </el-row>

      <el-row :gutter="16" class="mb-16">
        <el-col :xs="24" :md="12">
          <div class="card">
            <h3 class="card-title">各维度平均分雷达</h3>
            <RadarChart
              v-if="dimensionRadar.indicators.length && dimensionRadar.series.length"
              :indicators="dimensionRadar.indicators"
              :series="dimensionRadar.series"
              :height="320"
            />
            <EmptyState v-else text="暂无维度评分数据" compact />
          </div>
        </el-col>
        <el-col :xs="24" :md="12">
          <div class="card">
            <h3 class="card-title">分数分布</h3>
            <BarChart
              v-if="hasDistribution"
              :categories="distribution.categories"
              :series="distribution.series"
              :height="320"
              y-axis-name="Trial 数"
            />
            <EmptyState v-else text="暂无分数分布数据" compact />
          </div>
        </el-col>
      </el-row>

      <div class="card">
        <h3 class="card-title">指标明细（各变体 avg / min / max）</h3>
        <el-table :data="metricRows" size="small" :border="true">
          <el-table-column v-for="col in metricColumns" :key="col.prop" :prop="col.prop" :label="col.label" :width="col.width" :min-width="col.minWidth">
            <template #default="{ row }">
              <span v-if="col.numeric" :class="cellClass(row[col.prop])">{{ cellText(row[col.prop]) }}</span>
              <span v-else>{{ row[col.prop] }}</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <EmptyState v-else-if="result" text="该实验暂无对比数据（可能尚未产生 Trial 或缺少评分）" />
  </div>
</template>

<style scoped>
.flex {
  display: flex;
  align-items: center;
}
</style>
