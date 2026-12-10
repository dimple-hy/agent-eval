<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, errorMessage } from '../api'
import EmptyState from '../components/EmptyState.vue'
import { experimentStatusMeta, fmtTs, pctNumber } from '../utils/format'
import type { AgentConfig, Experiment, TaskListItem } from '../types'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const experiments = ref<Experiment[]>([])
const tasks = ref<TaskListItem[]>([])
const agents = ref<AgentConfig[]>([])

const createOpen = ref(false)
const creating = ref(false)

const form = reactive({
  name: '',
  type: 'single' as 'single' | 'ab',
  taskVersionIds: [] as string[],
  repeatCount: 1,
  budgetTokens: undefined as number | undefined,
  agentA: '' as string,
  agentB: '' as string,
  variablesA: '',
  variablesB: '',
  passScore: 70,
  evidenceCoverageRequired: true,
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [e, t, a] = await Promise.all([api.experiments(), api.tasks(), api.agents()])
    experiments.value = e.items
    tasks.value = t.items
    agents.value = a.items
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}
onMounted(load)

/** 打开新建实验弹窗前先刷新 Agent/任务列表,保证新注册的 Agent 立即可选 */
async function openCreate() {
  try {
    const [t, a] = await Promise.all([api.tasks(), api.agents()])
    tasks.value = t.items
    agents.value = a.items
  } catch (e) {
    ElMessage.warning(`刷新 Agent 列表失败: ${errorMessage(e)}`)
  }
  createOpen.value = true
}

const taskOptions = computed(() => tasks.value.map((t) => ({ value: t.id, label: `${t.name} (${t.id})` })))
const agentOptions = computed(() => agents.value.map((a) => ({ value: a.id, label: a.name })))
const agentMap = computed(() => new Map(agents.value.map((a) => [a.id, a.name])))

function parseVariables(text: string): Record<string, unknown> {
  const trimmed = text.trim()
  if (!trimmed) return {}
  const parsed = JSON.parse(trimmed) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('variables 需为 JSON 对象')
  }
  return parsed as Record<string, unknown>
}

async function submitCreate() {
  if (!form.name.trim()) {
    ElMessage.warning('请填写实验名称')
    return
  }
  if (!form.taskVersionIds.length) {
    ElMessage.warning('请至少选择 1 个任务')
    return
  }
  const variants: Array<{ label: string; agentConfigId: string; variables?: Record<string, unknown> }> = []
  try {
    if (form.type === 'single') {
      if (!form.agentA) {
        ElMessage.warning('请选择 Agent')
        return
      }
      variants.push({
        label: agentMap.value.get(form.agentA) ?? '变体 A',
        agentConfigId: form.agentA,
        variables: parseVariables(form.variablesA),
      })
    } else {
      if (!form.agentA || !form.agentB) {
        ElMessage.warning('A/B 实验需要选择 2 个 Agent')
        return
      }
      if (form.agentA === form.agentB) {
        ElMessage.warning('两个变体请选择不同的 Agent')
        return
      }
      variants.push({
        label: agentMap.value.get(form.agentA) ?? '变体 A',
        agentConfigId: form.agentA,
        variables: parseVariables(form.variablesA),
      })
      variants.push({
        label: agentMap.value.get(form.agentB) ?? '变体 B',
        agentConfigId: form.agentB,
        variables: parseVariables(form.variablesB),
      })
    }
  } catch (e) {
    ElMessage.warning(e instanceof Error ? e.message : 'JSON 解析失败')
    return
  }

  creating.value = true
  try {
    const created = await api.createExperiment({
      name: form.name.trim(),
      type: form.type,
      taskVersionIds: form.taskVersionIds,
      repeatCount: form.repeatCount,
      budget: form.budgetTokens != null && form.budgetTokens > 0 ? { tokens: form.budgetTokens } : undefined,
      variants,
      passScore: form.passScore,
      evidenceCoverageRequired: form.evidenceCoverageRequired,
    })
    ElMessage.success('实验创建成功')
    createOpen.value = false
    if (created && created.id) {
      router.push(`/experiments/${created.id}`)
    } else {
      await load()
    }
  } catch (err) {
    ElMessage.error(errorMessage(err))
  } finally {
    creating.value = false
  }
}

async function startExperiment(row: Experiment) {
  try {
    await ElMessageBox.confirm(`确认启动实验「${row.name}」？将生成任务 Trial 并入队执行。`, '启动实验', { type: 'warning' })
  } catch {
    return
  }
  try {
    await api.startExperiment(row.id)
    ElMessage.success('实验已启动')
    await load()
  } catch (err) {
    ElMessage.error(errorMessage(err))
  }
}

/** 已完成/已停止的实验不可重启(一次性不可变执行),复制为新的可运行实验 */
async function cloneExperiment(row: Experiment) {
  try {
    await ElMessageBox.confirm(
      `复制实验「${row.name}」？将按原配置（任务 / Agent 变体 / 评分口径）创建新实验，状态为「已创建」，可重新启动。`,
      '复制实验',
      { type: 'info' },
    )
  } catch {
    return
  }
  try {
    const created = await api.createExperiment({
      name: `${row.name}（副本）`,
      type: row.type,
      taskVersionIds: row.taskVersionIds,
      repeatCount: row.repeatCount,
      budget: row.budget as { tokens?: number } | undefined,
      scoringProfileId: row.scoringProfileId,
      passScore: row.passScore ?? 70,
      evidenceCoverageRequired: row.evidenceCoverageRequired ?? true,
      variants: (row.variants ?? []).map((v) => ({
        label: v.label,
        agentConfigId: v.agentConfigId,
        variables: v.variables ?? {},
      })),
    })
    ElMessage.success('已复制为新实验，可在列表点击启动')
    await load()
    router.push(`/experiments/${created.id}`)
  } catch (err) {
    ElMessage.error(errorMessage(err))
  }
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card">
      <div class="card-title">
        <span>实验列表（{{ experiments.length }}）</span>
        <el-button type="primary" @click="openCreate()">新建实验</el-button>
      </div>

      <el-table v-if="experiments.length" :data="experiments" row-class-name="row-clickable" @row-click="(row: Experiment) => router.push(`/experiments/${row.id}`)">
        <el-table-column prop="name" label="名称" min-width="180" show-overflow-tooltip />
        <el-table-column label="类型" width="90">
          <template #default="{ row }: { row: Experiment }">
            <el-tag :type="row.type === 'ab' ? 'warning' : 'info'" size="small">
              {{ row.type === 'ab' ? 'A/B' : '单 Agent' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="任务数" width="70">
          <template #default="{ row }: { row: Experiment }">{{ row.taskVersionIds?.length ?? 0 }}</template>
        </el-table-column>
        <el-table-column prop="repeatCount" label="重复次数" width="80" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }: { row: Experiment }">
            <el-tag :type="experimentStatusMeta(row.status).type" size="small">{{ experimentStatusMeta(row.status).label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="通过率" width="90">
          <template #default="{ row }: { row: Experiment }">{{ pctNumber(row.summary?.passRate).toFixed(1) }}%</template>
        </el-table-column>
        <el-table-column label="平均分" width="80">
          <template #default="{ row }: { row: Experiment }">{{ row.summary?.scoreAvg?.toFixed(1) ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="创建时间" width="170">
          <template #default="{ row }: { row: Experiment }">{{ fmtTs(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }: { row: Experiment }">
            <el-button size="small" type="primary" link :disabled="row.status !== 'created'" @click.stop="startExperiment(row)">启动</el-button>
            <el-button size="small" link @click.stop="cloneExperiment(row)">复制</el-button>
            <el-button size="small" link @click.stop="router.push(`/experiments/${row.id}`)">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无实验，点击右上角「新建实验」创建" />
    </div>

    <!-- 新建实验向导弹窗 -->
    <el-dialog v-model="createOpen" title="新建实验" width="680px" destroy-on-close>
      <el-form label-width="130px">
        <el-form-item label="实验名称" required>
          <el-input v-model="form.name" placeholder="例如：Design 模块回归对比" />
        </el-form-item>
        <el-form-item label="实验类型" required>
          <el-radio-group v-model="form.type">
            <el-radio-button value="single">单 Agent</el-radio-button>
            <el-radio-button value="ab">A/B 对比</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="选择任务" required>
          <el-select v-model="form.taskVersionIds" multiple filterable placeholder="从任务列表选择（多选）" style="width: 100%">
            <el-option v-for="opt in taskOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="重复次数">
          <el-input-number v-model="form.repeatCount" :min="1" :max="50" />
        </el-form-item>
        <el-form-item label="Token 预算">
          <el-input-number v-model="form.budgetTokens" :min="0" :step="10000" placeholder="可留空" />
        </el-form-item>

        <el-form-item :label="form.type === 'single' ? '选择 Agent' : '变体 A Agent'" required>
          <el-select v-model="form.agentA" filterable placeholder="选择 Agent">
            <el-option v-for="opt in agentOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.type === 'single'" label="变量（JSON）">
          <el-input v-model="form.variablesA" type="textarea" :rows="3" placeholder='可选，如 {"mode": "fast"}，留空表示无' />
        </el-form-item>
        <template v-if="form.type === 'ab'">
          <el-form-item label="变体 B Agent" required>
            <el-select v-model="form.agentB" filterable placeholder="选择 Agent">
              <el-option v-for="opt in agentOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
            </el-select>
          </el-form-item>
          <el-form-item label="变体 A 变量（JSON）">
            <el-input v-model="form.variablesA" type="textarea" :rows="3" placeholder='可选，如 {"mode": "fast"}' />
          </el-form-item>
          <el-form-item label="变体 B 变量（JSON）">
            <el-input v-model="form.variablesB" type="textarea" :rows="3" placeholder='可选，如 {"mode": "careful"}' />
          </el-form-item>
        </template>

        <el-form-item label="通过分">
          <el-input-number v-model="form.passScore" :min="0" :max="100" />
        </el-form-item>
        <el-form-item label="证据覆盖率要求">
          <el-switch v-model="form.evidenceCoverageRequired" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createOpen = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">创建并进入详情</el-button>
      </template>
    </el-dialog>
  </div>
</template>
