<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, errorMessage } from '../api'
import EmptyState from '../components/EmptyState.vue'
import { TRIAL_STATUS, trialStatusMeta, configCheckMeta, fmtDuration, fmtTs, pctNumber } from '../utils/format'
import type { Experiment, Trial } from '../types'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const trials = ref<Trial[]>([])
const experiments = ref<Experiment[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

const filters = reactive({
  status: '' as string,
  experimentId: '' as string,
})

const statusOptions = Object.entries(TRIAL_STATUS).map(([value, meta]) => ({ value, label: meta.label }))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.trials({
      limit: pageSize.value,
      offset: (page.value - 1) * pageSize.value,
      status: filters.status || undefined,
      experimentId: filters.experimentId || undefined,
    })
    trials.value = res.items
    total.value = res.total
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

async function loadExperiments() {
  try {
    const res = await api.experiments()
    experiments.value = res.items
  } catch {
    experiments.value = []
  }
}

onMounted(() => {
  void loadExperiments()
  void load()
})

watch(
  () => [filters.status, filters.experimentId],
  () => {
    if (page.value !== 1) {
      page.value = 1
      return
    }
    void load()
  },
)

watch(page, () => void load())

const experimentMap = computed(() => new Map(experiments.value.map((e) => [e.id, e.name])))

function onPageChange(p: number) {
  page.value = p
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card">
      <div class="card-title">
        <span>执行记录（{{ total }}）</span>
        <div class="filters">
          <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 150px">
            <el-option v-for="opt in statusOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
          <el-select v-model="filters.experimentId" placeholder="全部实验" clearable filterable style="width: 240px">
            <el-option v-for="e in experiments" :key="e.id" :value="e.id" :label="e.name" />
          </el-select>
        </div>
      </div>

      <el-table v-if="trials.length" :data="trials" size="default" row-class-name="row-clickable" @row-click="(row: Trial) => router.push(`/trials/${row.id}`)">
        <el-table-column prop="id" label="Trial ID" min-width="210">
          <template #default="{ row }: { row: Trial }"><span class="id-cell">{{ row.id }}</span></template>
        </el-table-column>
        <el-table-column label="实验" min-width="150" show-overflow-tooltip>
          <template #default="{ row }: { row: Trial }">{{ experimentMap.get(row.experimentId) ?? row.experimentId }}</template>
        </el-table-column>
        <el-table-column label="任务" min-width="140" show-overflow-tooltip>
          <template #default="{ row }: { row: Trial }">{{ row.taskVersion?.name ?? row.taskVersionId }}</template>
        </el-table-column>
        <el-table-column label="变体" width="100">
          <template #default="{ row }: { row: Trial }">{{ row.variantLabel ?? row.variantId }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }: { row: Trial }">
            <el-tag :type="trialStatusMeta(row.status).type" size="small">{{ trialStatusMeta(row.status).label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="耗时" width="90">
          <template #default="{ row }: { row: Trial }">{{ fmtDuration(row.startedAt, row.finishedAt) }}</template>
        </el-table-column>
        <el-table-column label="分数" width="70">
          <template #default="{ row }: { row: Trial }">{{ row.score?.score?.toFixed(1) ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="覆盖率" width="80">
          <template #default="{ row }: { row: Trial }">{{ pctNumber(row.score?.coverageRate) }}%</template>
        </el-table-column>
        <el-table-column label="配置校验" width="110">
          <template #default="{ row }: { row: Trial }">
            <el-tag v-if="configCheckMeta(row.configCheck)" :type="configCheckMeta(row.configCheck)?.type" size="small">
              {{ configCheckMeta(row.configCheck)?.label }}
            </el-tag>
            <span v-else class="text-muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="开始时间" width="170">
          <template #default="{ row }: { row: Trial }">{{ fmtTs(row.startedAt) }}</template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无执行记录" />

      <div class="pager">
        <el-pagination
          :current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="onPageChange"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  gap: 12px;
}
.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
