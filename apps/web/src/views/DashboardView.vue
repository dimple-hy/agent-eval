<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, errorMessage } from '../api'
import { useMetaStore } from '../stores/meta'
import StatCard from '../components/StatCard.vue'
import CoverageBar from '../components/CoverageBar.vue'
import BarChart from '../components/BarChart.vue'
import RadarChart from '../components/RadarChart.vue'
import EmptyState from '../components/EmptyState.vue'
import {
  Files,
  Aim,
  VideoPlay,
  CircleCheck,
  Picture,
  DataAnalysis,
} from '@element-plus/icons-vue'
import { experimentStatusMeta, fmtTs, pctNumber } from '../utils/format'
import type { Experiment, TaskListItem } from '../types'

const router = useRouter()
const metaStore = useMetaStore()

const loading = ref(true)
const error = ref('')
const tasks = ref<TaskListItem[]>([])
const experiments = ref<Experiment[]>([])
const trialsTotal = ref(0)
const agentsCount = ref(0)

async function load() {
  loading.value = true
  error.value = ''
  try {
    await Promise.all([
      metaStore.load(),
      api.tasks().then((r) => {
        tasks.value = r.items
      }),
      api.agents().then((r) => {
        agentsCount.value = r.items.length
      }),
      api.experiments().then((r) => {
        experiments.value = r.items
      }),
      api.trials({ limit: 1000 }).then((r) => {
        trialsTotal.value = r.total
      }),
    ])
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

const backendDown = computed(
  () => !loading.value && !error.value && tasks.value.length === 0 && experiments.value.length === 0 && !metaStore.meta,
)

const includeDebug=ref(false)
const statisticalExperiments=computed(()=>experiments.value.filter(e=>includeDebug.value || e.mode==='formal'))
const judgedCount=computed(()=>statisticalExperiments.value.reduce((sum,e)=>sum+(e.summary?.judgedCount ?? 0),0))
const plannedCount=computed(()=>statisticalExperiments.value.reduce((sum,e)=>sum+(e.summary?.trialCount ?? 0),0))
const overallPassRate=computed(()=>judgedCount.value ? (100*statisticalExperiments.value.reduce((sum,e)=>sum+(e.summary?.passCount ?? 0),0)/judgedCount.value).toFixed(1) : '—')
const overallCoverage=computed(()=>{
  const measured=statisticalExperiments.value.reduce((sum,e)=>sum+(e.summary?.scoredCount ?? 0),0)
  return measured ? (100*statisticalExperiments.value.reduce((sum,e)=>sum+(e.summary?.coverageRate ?? 0)*(e.summary?.scoredCount ?? 0),0)/measured).toFixed(1) : '—'
})

const statCards = computed(() => [
  { label: '任务数', value: tasks.value.length, icon: Files, color: '#409EFF' },
  { label: 'Agent 数', value: agentsCount.value, icon: DataAnalysis, color: '#67C23A' },
  { label: '实验数', value: experiments.value.length, icon: Aim, color: '#E6A23C' },
  { label: 'Trial 数', value: trialsTotal.value, icon: VideoPlay, color: '#F56C6C' },
  { label: '所选范围通过率', value: overallPassRate.value, unit: '%', icon: CircleCheck, color: '#67C23A' },
  { label: '已评价证据覆盖率', value: overallCoverage.value, unit: '%', icon: Picture, color: '#409EFF' },
])

const moduleDist = computed(() => {
  const counts = new Map<string, number>()
  for (const t of tasks.value) {
    const m = t.module || '未分类'
    counts.set(m, (counts.get(m) ?? 0) + 1)
  }
  const order = metaStore.meta?.modules?.length ? metaStore.meta.modules : [...counts.keys()]
  const categories = [...new Set([...order, ...counts.keys()])]
  return { categories, data: categories.map((c) => counts.get(c) ?? 0) }
})

const dimensionRadar = computed(() => {
  const dims = metaStore.meta?.dimensions ?? []
  return {
    indicators: dims.map((d) => ({ name: d.name })),
    series: [
      {
        name: '维度权重',
        value: dims.map((d) => d.weight ?? 0),
        color: '#409EFF',
      },
    ],
  }
})

const recentExperiments = computed(() =>
  [...experiments.value].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 8),
)

const selfcheck = computed(() => metaStore.selfcheck)
</script>

<template>
  <div v-loading="loading" class="dashboard">
    <el-alert
      v-if="backendDown"
      title="后端服务不可用（/api 无法访问），以下数据暂不可用。请确认 eval-server 已启动。"
      type="warning"
      :closable="false"
      class="mb-16"
    />

    <div class="card mb-16"><el-switch v-model="includeDebug" active-text="包含调试实验" /><p>通过率与证据覆盖默认仅统计正式实验；其余数量卡展示全部数据。所选范围已判定 {{ judgedCount }} / {{ plannedCount }} 次执行；待核实结果不计入通过率分母。不同任务与评分口径的汇总仅供总览。</p></div>
    <el-row :gutter="16" class="mb-16">
      <el-col v-for="card in statCards" :key="card.label" :xs="12" :sm="8" :md="4">
        <div class="card">
          <StatCard v-bind="card" />
        </div>
      </el-col>
    </el-row>

    <el-row :gutter="16" class="mb-16">
      <el-col :xs="24" :md="12">
        <div class="card">
          <h3 class="card-title">各模块任务分布</h3>
          <BarChart
            v-if="moduleDist.categories.length"
            :categories="moduleDist.categories"
            :series="[{ name: '任务数', data: moduleDist.data, color: '#409EFF' }]"
            :height="300"
          />
          <EmptyState v-else text="暂无任务数据" compact />
        </div>
      </el-col>
      <el-col :xs="24" :md="12">
        <div class="card">
          <h3 class="card-title">指标维度权重雷达</h3>
          <RadarChart
            v-if="dimensionRadar.indicators.length"
            :indicators="dimensionRadar.indicators"
            :series="dimensionRadar.series"
            :height="300"
          />
          <EmptyState v-else text="暂无维度元数据" compact />
        </div>
      </el-col>
    </el-row>

    <el-row :gutter="16">
      <el-col :xs="24" :md="16">
        <div class="card">
          <h3 class="card-title">最近实验</h3>
          <el-table v-if="recentExperiments.length" :data="recentExperiments" size="default" @row-click="(row: Experiment) => router.push(`/experiments/${row.id}`)">
            <el-table-column prop="name" label="名称" min-width="180" show-overflow-tooltip />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="experimentStatusMeta(row.status).type" size="small">{{ experimentStatusMeta(row.status).label }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="通过率" width="90">
              <template #default="{ row }">{{ pctNumber(row.summary?.passRate).toFixed(1) }}%</template>
            </el-table-column>
            <el-table-column label="平均分" width="80">
              <template #default="{ row }">{{ row.summary?.scoreAvg?.toFixed(1) ?? '—' }}</template>
            </el-table-column>
            <el-table-column label="创建时间" width="170">
              <template #default="{ row }">{{ fmtTs(row.createdAt) }}</template>
            </el-table-column>
          </el-table>
          <EmptyState v-else text="暂无实验" compact />
        </div>
      </el-col>
      <el-col :xs="24" :md="8">
        <div class="card">
          <h3 class="card-title">平台自检</h3>
          <template v-if="selfcheck">
            <div class="mb-12">
              <div class="flex-between mb-12"><span>评分重算一致率</span><span class="text-muted">检查 {{ selfcheck.recomputeChecked ?? 0 }} / 一致 {{ selfcheck.recomputeConsistent ?? 0 }}</span></div>
              <CoverageBar :rate="selfcheck.recomputeConsistencyRate" />
            </div>
            <div class="mb-12">
              <div class="flex-between mb-12"><span>Trace 采集完整率</span></div>
              <CoverageBar :rate="selfcheck.traceCollectionRate" />
            </div>
            <div class="mb-12">
              <div class="flex-between mb-12"><span>产物采集完整率</span><span class="text-muted">覆盖 {{ selfcheck.coveredTrials ?? 0 }} / {{ selfcheck.totalTrials ?? 0 }} Trial</span></div>
              <CoverageBar :rate="selfcheck.artifactCollectionRate" />
            </div>
            <el-alert
              v-if="selfcheck.failedRecompute?.length"
              title="存在重算不一致的 Trial"
              type="error"
              :closable="false"
            >
              <div v-for="t in selfcheck.failedRecompute" :key="t" class="mono">{{ t }}</div>
            </el-alert>
          </template>
          <EmptyState v-else text="自检数据不可用" compact />
        </div>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.dashboard {
  min-height: 200px;
}
</style>
