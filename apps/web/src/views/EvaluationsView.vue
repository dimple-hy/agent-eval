<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, errorMessage } from '../api'
import EmptyState from '../components/EmptyState.vue'
import { evalStatusMeta, fmtDuration, fmtRaw, fmtTs, type TagType } from '../utils/format'
import type { Evaluation } from '../types'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const evaluations = ref<Evaluation[]>([])

const filters = reactive({
  status: '' as string,
  trialId: '' as string,
})

const statusOptions = ['pending', 'running', 'passed', 'failed', 'skipped', 'error'].map((value) => ({
  value,
  label: evalStatusMeta(value).label,
}))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.evaluations({
      status: filters.status || undefined,
      trialId: filters.trialId.trim() || undefined,
    })
    evaluations.value = res.items
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

watch(
  () => filters.status,
  () => void load(),
)

let trialTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => filters.trialId,
  () => {
    if (trialTimer) clearTimeout(trialTimer)
    trialTimer = setTimeout(() => void load(), 350)
  },
)

function searchTrial() {
  if (trialTimer) clearTimeout(trialTimer)
  void load()
}

function evidenceTag(type: string): TagType {
  if (type === 'assert') return 'success'
  if (type === 'log') return 'warning'
  if (type === 'reason') return 'primary'
  return 'info'
}

function durationText(e: Evaluation): string {
  return fmtDuration(e.startedAt, e.finishedAt)
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card">
      <div class="card-title">
        <span>评价记录（{{ evaluations.length }}）</span>
        <div class="filters">
          <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 150px">
            <el-option v-for="opt in statusOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
          <el-input
            v-model="filters.trialId"
            placeholder="按 Trial ID 筛选"
            clearable
            style="width: 260px"
            @keyup.enter="searchTrial"
            @clear="searchTrial"
          />
        </div>
      </div>

      <el-table v-if="evaluations.length" :data="evaluations" size="default">
        <el-table-column type="expand">
          <template #default="{ row }: { row: Evaluation }">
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
                      <el-tag size="small" :type="evidenceTag(ev.type)" effect="plain">{{ ev.type }}</el-tag>
                      <span class="mono">{{ ev.ref }}</span>
                      <span v-if="ev.content != null" class="text-muted evidence-content">{{ fmtRaw(ev.content) }}</span>
                    </div>
                  </div>
                </div>
              </template>
              <EmptyState v-else text="该评价无 observations / evidence 明细" compact />
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="id" label="ID" min-width="190">
          <template #default="{ row }: { row: Evaluation }"><span class="id-cell">{{ row.id }}</span></template>
        </el-table-column>
        <el-table-column label="Trial" min-width="200">
          <template #default="{ row }: { row: Evaluation }">
            <el-button link type="primary" size="small" @click="router.push(`/trials/${row.trialId}`)">
              <span class="mono">{{ row.trialId }}</span>
            </el-button>
          </template>
        </el-table-column>
        <el-table-column prop="evaluatorId" label="Evaluator" min-width="140" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }: { row: Evaluation }">
            <el-tag :type="evalStatusMeta(row.status).type" size="small">{{ evalStatusMeta(row.status).label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="开始时间" width="170">
          <template #default="{ row }: { row: Evaluation }">{{ fmtTs(row.startedAt) }}</template>
        </el-table-column>
        <el-table-column label="结束时间" width="170">
          <template #default="{ row }: { row: Evaluation }">{{ fmtTs(row.finishedAt) }}</template>
        </el-table-column>
        <el-table-column label="耗时" width="90">
          <template #default="{ row }: { row: Evaluation }">{{ durationText(row) }}</template>
        </el-table-column>
        <el-table-column label="错误" min-width="160" show-overflow-tooltip>
          <template #default="{ row }: { row: Evaluation }">
            <span v-if="row.error" class="text-danger">{{ row.error }}</span>
            <span v-else class="text-muted">—</span>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无评价记录" />
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  gap: 12px;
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
  margin-top: 4px;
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
  max-width: 460px;
}
</style>
