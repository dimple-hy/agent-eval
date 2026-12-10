<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { api, errorMessage } from '../api'
import { normalizeTaskDetail } from '../utils/normalize'
import EmptyState from '../components/EmptyState.vue'
import { fmtBytes, fmtRaw } from '../utils/format'
import type { TaskDetail, TaskImportResult, TaskListItem, TaskSet, TaskVersion } from '../types'

const loading = ref(true)
const error = ref('')
const tasks = ref<TaskListItem[]>([])
const taskSets = ref<TaskSet[]>([])

const drawerOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<TaskDetail | null>(null)

const currentVersion = computed<TaskVersion | null>(() => {
  const versions = detail.value?.versions ?? []
  if (!versions.length) return null
  return versions.reduce((a, b) => (a.version >= b.version ? a : b))
})

const importOpen = ref(false)
const importText = ref('')
const importing = ref(false)
const importResult = ref<TaskImportResult | null>(null)

const editOpen = ref(false)
const editId = ref('')
const editVersion = ref(0)
const editLoading = ref(false)
const editSaving = ref(false)
const editText = ref('')

const taskSetName = (id?: string) => taskSets.value.find((s) => s.id === id)?.name ?? id ?? '—'

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [t, s] = await Promise.all([api.tasks(), api.tasksets()])
    tasks.value = t.items
    taskSets.value = s.items
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function openDetail(row: TaskListItem) {
  drawerOpen.value = true
  detailLoading.value = true
  detail.value = null
  try {
    const d = await api.taskDetail(row.id)
    detail.value = normalizeTaskDetail(d)
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    detailLoading.value = false
  }
}

/** 编辑任务:回填当前最新版本 YAML,保存后生成新版本(原版本不可变) */
async function openEdit(row: TaskListItem) {
  editOpen.value = true
  editId.value = row.id
  editVersion.value = row.version ?? 0
  editText.value = ''
  editLoading.value = true
  try {
    const d = await api.taskYaml(row.id)
    editText.value = d.yaml
  } catch (e) {
    ElMessage.error(errorMessage(e))
    editOpen.value = false
  } finally {
    editLoading.value = false
  }
}

async function submitEdit() {
  if (!editId.value || !editText.value.trim()) {
    ElMessage.warning('内容为空')
    return
  }
  editSaving.value = true
  try {
    const res = await api.updateTask(editId.value, editText.value)
    ElMessage.success(`已保存为新版本 v${res.version}（原 v${editVersion.value} 保留不变）`)
    editOpen.value = false
    await load()
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    editSaving.value = false
  }
}

function buildImportBody(text: string): { tasks: Array<{ yaml: string }> } {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('请粘贴任务 YAML 内容')
  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as unknown
    if (!Array.isArray(parsed)) throw new Error('JSON 数组格式不正确')
    return { tasks: parsed.map((s) => ({ yaml: String(s) })) }
  }
  const docs = trimmed
    .split(/^---\s*$/m)
    .map((s) => s.trim())
    .filter(Boolean)
  return { tasks: docs.map((yaml) => ({ yaml })) }
}

async function submitImport() {
  importing.value = true
  importResult.value = null
  try {
    const body = buildImportBody(importText.value)
    const res = await api.importTasks(body)
    importResult.value = res
    const errCount = res.errors?.length ?? 0
    ElMessage.success(`导入完成：成功 ${res.imported} 条，跳过 ${res.skipped} 条${errCount ? `，失败 ${errCount} 条` : ''}`)
    if (!errCount) {
      importOpen.value = false
      importText.value = ''
    }
    await load()
  } catch (e) {
    if (e instanceof SyntaxError) ElMessage.warning(`解析失败：${e.message}`)
    else ElMessage.error(errorMessage(e))
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card">
      <div class="card-title">
        <span>任务列表（{{ tasks.length }}）</span>
        <el-button type="primary" @click="importOpen = true">
          <el-icon class="mr-4"><Plus /></el-icon>
          导入任务
        </el-button>
      </div>

      <el-table
        v-if="tasks.length"
        :data="tasks"
        row-class-name="row-clickable"
        @row-click="openDetail"
      >
        <el-table-column prop="id" label="ID" min-width="220">
          <template #default="{ row }: { row: TaskListItem }"><span class="id-cell">{{ row.id }}</span></template>
        </el-table-column>
        <el-table-column prop="name" label="名称" min-width="160" show-overflow-tooltip />
        <el-table-column label="模块" width="100">
          <template #default="{ row }: { row: TaskListItem }">
            <el-tag size="small" effect="plain">{{ row.module || '—' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="difficulty" label="难度" width="90" />
        <el-table-column label="关键" width="80">
          <template #default="{ row }: { row: TaskListItem }">
            <el-tag v-if="row.critical" size="small" type="danger">关键</el-tag>
            <span v-else class="text-muted">普通</span>
          </template>
        </el-table-column>
        <el-table-column prop="version" label="版本" width="70" />
        <el-table-column label="评测项数" width="90">
          <template #default="{ row }: { row: TaskListItem }">{{ row.evaluators?.length ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="任务集" min-width="120">
          <template #default="{ row }: { row: TaskListItem }">{{ taskSetName(row.taskSetId ?? row.task_set_id) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }: { row: TaskListItem }">
            <el-button size="small" link type="primary" @click.stop="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无任务，点击右上角「导入任务」添加" />
    </div>

    <!-- 任务详情抽屉 -->
    <el-drawer v-model="drawerOpen" title="任务详情" size="560px">
      <div v-loading="detailLoading">
        <template v-if="currentVersion">
          <el-descriptions :column="2" border size="small" class="mb-16">
            <el-descriptions-item label="名称">{{ currentVersion.name }}</el-descriptions-item>
            <el-descriptions-item label="版本">v{{ currentVersion.version }}</el-descriptions-item>
            <el-descriptions-item label="模块">{{ currentVersion.module || '—' }}</el-descriptions-item>
            <el-descriptions-item label="难度">{{ currentVersion.difficulty || '—' }}</el-descriptions-item>
            <el-descriptions-item label="关键">{{ currentVersion.critical ? '是' : '否' }}</el-descriptions-item>
            <el-descriptions-item label="任务集">{{ taskSetName(currentVersion.task_set_id ?? detail?.taskSetId) }}</el-descriptions-item>
          </el-descriptions>

          <h4 class="section-title">Prompt</h4>
          <pre class="pre-block mb-16">{{ currentVersion.prompt }}</pre>

          <h4 class="section-title">评测项（evaluators）</h4>
          <el-table v-if="currentVersion.evaluators?.length" :data="currentVersion.evaluators" size="small" class="mb-16">
            <el-table-column prop="key" label="Key" width="120" />
            <el-table-column prop="name" label="名称" min-width="100" />
            <el-table-column prop="evaluator_id" label="Evaluator" width="120" />
            <el-table-column prop="weight" label="权重" width="60" />
            <el-table-column label="必选" width="60">
              <template #default="{ row }: { row: NonNullable<TaskVersion['evaluators']>[number] }">
                <el-tag v-if="row.is_required" size="small" type="danger">是</el-tag>
                <span v-else class="text-muted">否</span>
              </template>
            </el-table-column>
            <el-table-column label="Params" min-width="120">
              <template #default="{ row }: { row: NonNullable<TaskVersion['evaluators']>[number] }">
                <span class="id-cell">{{ row.params != null ? fmtRaw(row.params) : '—' }}</span>
              </template>
            </el-table-column>
          </el-table>
          <EmptyState v-else text="无评测项" compact class="mb-16" />

          <h4 class="section-title">附件（attachments）</h4>
          <el-table v-if="currentVersion.attachments?.length" :data="currentVersion.attachments" size="small" class="mb-16">
            <el-table-column prop="path" label="路径" min-width="200" />
            <el-table-column label="SHA256" width="120">
              <template #default="{ row }: { row: { sha256: string } }"><span class="id-cell">{{ row.sha256.slice(0, 8) }}</span></template>
            </el-table-column>
            <el-table-column label="大小" width="80">
              <template #default="{ row }: { row: { size: number } }">{{ fmtBytes(row.size) }}</template>
            </el-table-column>
          </el-table>
          <EmptyState v-else text="无附件" compact class="mb-16" />

          <h4 class="section-title">执行与预算</h4>
          <el-descriptions :column="2" border size="small" class="mb-16">
            <el-descriptions-item label="模式">{{ currentVersion.execution?.mode ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="重复">{{ currentVersion.execution?.repeat ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="超时(秒)">{{ currentVersion.execution?.timeout_seconds ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="最大重试">{{ currentVersion.execution?.max_infra_retries ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="交互">{{ currentVersion.execution?.interaction ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="Token 预算">{{ currentVersion.budget?.tokens ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="目标耗时(秒)">{{ currentVersion.budget?.target_duration_seconds ?? '—' }}</el-descriptions-item>
          </el-descriptions>

          <h4 class="section-title">预期产物（expected）</h4>
          <el-descriptions :column="1" border size="small" class="mb-16">
            <el-descriptions-item label="产物类型">{{ currentVersion.expected?.artifact_type ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="入口文件">{{ currentVersion.expected?.entry_file ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="必需输出">
              <span v-if="currentVersion.expected?.required_outputs?.length" class="id-cell">{{ currentVersion.expected.required_outputs.join(', ') }}</span>
              <span v-else>—</span>
            </el-descriptions-item>
          </el-descriptions>

          <h4 class="section-title">评分（scoring）</h4>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="评分档">{{ currentVersion.scoring?.profile ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="通过分">{{ currentVersion.scoring?.pass_score ?? '—' }}</el-descriptions-item>
            <el-descriptions-item label="证据覆盖率要求" :span="2">
              {{ currentVersion.scoring?.evidence_coverage_required ? '是' : '否' }}
            </el-descriptions-item>
          </el-descriptions>
        </template>
        <EmptyState v-else-if="!detailLoading" text="未加载到任务版本" />
      </div>
    </el-drawer>

    <!-- 编辑任务弹窗 -->
    <el-dialog v-model="editOpen" :title="`编辑任务 · ${editId}（当前 v${editVersion}）`" width="760px" destroy-on-close>
      <el-alert
        title="保存将创建新版本（原版本保留不变，历史实验不受影响）。可修改 prompt、附件、执行参数、评测项等全部内容。"
        type="info"
        :closable="false"
        class="mb-12"
      />
      <el-input
        v-model="editText"
        v-loading="editLoading"
        type="textarea"
        :rows="18"
        placeholder="任务 YAML 内容…"
      />
      <template #footer>
        <el-button @click="editOpen = false">取消</el-button>
        <el-button type="primary" :loading="editSaving" @click="submitEdit">保存为新版本</el-button>
      </template>
    </el-dialog>

    <!-- 导入任务弹窗 -->
    <el-dialog v-model="importOpen" title="导入任务" width="640px" destroy-on-close>
      <el-input
        v-model="importText"
        type="textarea"
        :rows="12"
        placeholder="粘贴任务 YAML（单条），或 YAML 数组 / 多条 YAML（用 --- 分隔），或 JSON 字符串数组"
      />
      <el-alert
        v-if="importResult?.errors?.length"
        title="部分任务导入失败"
        type="error"
        :closable="false"
        class="mt-12"
      >
        <div v-for="(e, i) in importResult.errors" :key="i" class="text-muted">
          {{ e.id ? `${e.id}：` : '' }}{{ e.message }}
        </div>
      </el-alert>
      <template #footer>
        <el-button @click="importOpen = false">取消</el-button>
        <el-button type="primary" :loading="importing" @click="submitImport">导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.mr-4 {
  margin-right: 4px;
}
.section-title {
  font-size: 14px;
  font-weight: 600;
  color: #1f2937;
  margin: 0 0 8px;
}
</style>
