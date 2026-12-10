<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { api, errorMessage } from '../api'
import EmptyState from '../components/EmptyState.vue'
import { fmtTs } from '../utils/format'
import type { AdapterType, AgentCapabilities, AgentConfig, CreateAgentInput, ModuleId } from '../types'

const ADAPTER_LABEL: Record<AdapterType, string> = {
  demo: 'Demo（演示）',
  octoagent: 'OctoAgent API',
  'http-bridge': 'HTTP Bridge',
}

const MODULES: ModuleId[] = ['design', 'studio', 'insight', 'make', 'harness', 'external']

const DEMO_MODES = [
  { value: '', label: '正常（默认）' },
  { value: 'missing-output', label: '漏交付（missing-output）' },
  { value: 'partial', label: '只交入口（partial）' },
  { value: 'wrong-data', label: '数据缺陷（wrong-data）' },
  { value: 'slow', label: '慢速（slow）' },
  { value: 'timeout', label: '超时（timeout）' },
  { value: 'error', label: '执行失败（error）' },
  { value: 'config-mismatch', label: '配置不一致（config-mismatch）' },
]

const loading = ref(true)
const error = ref('')
const agents = ref<AgentConfig[]>([])

const createOpen = ref(false)
const creating = ref(false)
const editingId = ref('')

const form = reactive({
  name: '',
  adapter: 'octoagent' as AdapterType,
  modelProviderId: '',
  modelId: '',
  demoMode: '',
  module: 'external' as ModuleId,
  multiTurn: true,
  fileInput: true,
  imageInput: false,
  streamingEvents: true,
  contextMetrics: true,
  configInjection: true,
  faultInjection: false,
  crossSession: false,
})

const adapterTagType = (a: string): 'info' | 'warning' | 'primary' | 'success' =>
  a === 'demo' ? 'success' : a === 'octoagent' ? 'warning' : 'primary'

const capabilityText = (c: AgentCapabilities): string => {
  const parts: string[] = []
  if (c.multiTurn) parts.push('多轮')
  if (c.fileInput) parts.push('文件输入')
  if (c.imageInput) parts.push('图像输入')
  if (c.streamingEvents) parts.push('流式事件')
  if (c.contextMetrics) parts.push('上下文指标')
  if (c.configInjection) parts.push('配置注入')
  if (c.faultInjection) parts.push('故障注入')
  if (c.crossSession) parts.push('跨会话')
  return parts.length ? parts.join(' / ') : '—'
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    agents.value = (await api.agents()).items
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)

function resetForm() {
  form.name = ''
  form.adapter = 'octoagent'
  form.modelProviderId = ''
  form.modelId = ''
  form.demoMode = ''
  form.module = 'external'
  form.multiTurn = true
  form.fileInput = true
  form.imageInput = false
  form.streamingEvents = true
  form.contextMetrics = true
  form.configInjection = true
  form.faultInjection = false
  form.crossSession = false
}

function openCreate() {
  editingId.value = ''
  resetForm()
  createOpen.value = true
}

function openEdit(row: AgentConfig) {
  editingId.value = row.id
  resetForm()
  form.name = row.name
  form.adapter = (row.adapter as AdapterType) ?? 'octoagent'
  form.modelProviderId = row.modelProviderId ?? ''
  form.modelId = row.modelId ?? ''
  const harness = (row.harness ?? {}) as Record<string, unknown>
  form.demoMode = typeof harness.demoMode === 'string' ? harness.demoMode : ''
  const c = row.capabilities
  form.module = (c?.module as ModuleId) ?? 'external'
  form.multiTurn = c?.multiTurn ?? true
  form.fileInput = c?.fileInput ?? true
  form.imageInput = c?.imageInput ?? false
  form.streamingEvents = c?.streamingEvents ?? true
  form.contextMetrics = c?.contextMetrics ?? true
  form.configInjection = c?.configInjection ?? true
  form.faultInjection = c?.faultInjection ?? false
  form.crossSession = c?.crossSession ?? false
  createOpen.value = true
}

async function submitCreate() {
  if (!form.name.trim()) {
    ElMessage.warning('请填写 Agent 名称')
    return
  }
  const editing = agents.value.find((a) => a.id === editingId.value)
  const body: CreateAgentInput = {
    name: form.name.trim(),
    kind: form.adapter === 'demo' ? 'demo' : 'agent',
    adapter: form.adapter,
    modelProviderId: form.modelProviderId.trim() || undefined,
    modelId: form.modelId.trim() || undefined,
    harness:
      form.adapter === 'demo'
        ? form.demoMode
          ? { demoMode: form.demoMode }
          : {}
        : ((editing?.harness ?? {}) as Record<string, unknown>),
    capabilities: {
      agent: form.name.trim(),
      module: form.module,
      multiTurn: form.multiTurn,
      fileInput: form.fileInput,
      imageInput: form.imageInput,
      streamingEvents: form.streamingEvents,
      contextMetrics: form.contextMetrics,
      configInjection: form.configInjection,
      faultInjection: form.faultInjection,
      crossSession: form.crossSession,
    },
  }
  creating.value = true
  try {
    if (editingId.value) {
      const updated = await api.updateAgent(editingId.value, body)
      ElMessage.success(`Agent「${updated.name}」已更新 (v${updated.version})`)
    } else {
      const created = await api.createAgent(body)
      ElMessage.success(`Agent「${created.name}」创建成功`)
    }
    createOpen.value = false
    await load()
  } catch (e) {
    ElMessage.error(errorMessage(e))
  } finally {
    creating.value = false
  }
}

async function copyId(row: AgentConfig) {
  try {
    await navigator.clipboard.writeText(row.id)
    ElMessage.success('ID 已复制')
  } catch {
    ElMessage.warning('复制失败，请手动复制')
  }
}

async function removeAgent(row: AgentConfig) {
  try {
    await ElMessageBox.confirm(`确认删除 Agent「${row.name}」？`, '删除确认', { type: 'warning' })
  } catch {
    return
  }
  try {
    await api.deleteAgent(row.id)
    ElMessage.success('已删除')
    await load()
  } catch (e) {
    const msg = errorMessage(e)
    try {
      await ElMessageBox.confirm(
        `${msg}\n\n该 Agent 可能已被实验引用。强制删除会保留实验内已保存的配置快照（历史结果不受影响），只是不能再用于新建实验。是否强制删除？`,
        '强制删除',
        { type: 'error', confirmButtonText: '强制删除' },
      )
    } catch {
      return
    }
    try {
      await api.deleteAgent(row.id, true)
      ElMessage.success('已强制删除')
      await load()
    } catch (e2) {
      ElMessage.error(errorMessage(e2))
    }
  }
}
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mb-12" />

    <div class="card">
      <div class="card-title">
        <span>Agent 列表（{{ agents.length }}）</span>
        <el-button type="primary" :icon="Plus" @click="openCreate()">新建 Agent</el-button>
      </div>

      <el-table v-if="agents.length" :data="agents">
        <el-table-column prop="name" label="名称" min-width="180" show-overflow-tooltip />
        <el-table-column label="适配器" width="140">
          <template #default="{ row }: { row: AgentConfig }">
            <el-tag :type="adapterTagType(row.adapter)" size="small">{{ ADAPTER_LABEL[row.adapter as AdapterType] ?? row.adapter }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="模型" width="150">
          <template #default="{ row }: { row: AgentConfig }">{{ row.modelId ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="模块" width="110">
          <template #default="{ row }: { row: AgentConfig }">
            <el-tag size="small" type="info">{{ row.capabilities?.module ?? '—' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="能力摘要" min-width="220" show-overflow-tooltip>
          <template #default="{ row }: { row: AgentConfig }">{{ capabilityText(row.capabilities) }}</template>
        </el-table-column>
        <el-table-column label="版本" width="70">
          <template #default="{ row }: { row: AgentConfig }">v{{ row.version }}</template>
        </el-table-column>
        <el-table-column label="创建时间" width="170">
          <template #default="{ row }: { row: AgentConfig }">{{ fmtTs(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }: { row: AgentConfig }">
            <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button size="small" link @click="copyId(row)">复制 ID</el-button>
            <el-button size="small" link type="danger" @click="removeAgent(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无 Agent，点击右上角「新建 Agent」注册" />
    </div>

    <!-- 新建 Agent 弹窗 -->
    <el-dialog v-model="createOpen" :title="editingId ? '编辑 Agent' : '新建 Agent'" width="680px" destroy-on-close>
      <el-form label-width="140px">
        <el-form-item label="名称" required>
          <el-input v-model="form.name" placeholder="例如：我的 GPT-4o 被测 Agent" />
        </el-form-item>
        <el-form-item label="适配器" required>
          <el-radio-group v-model="form.adapter">
            <el-radio-button value="octoagent">OctoAgent API</el-radio-button>
            <el-radio-button value="http-bridge">HTTP Bridge</el-radio-button>
            <el-radio-button value="demo">Demo（演示）</el-radio-button>
          </el-radio-group>
          <div class="form-tip">
            OctoAgent / HTTP Bridge 需要后端已配置对应服务的地址（.env：OCTOAGENT_BASE_URL / HTTP_BRIDGE_BASE_URL）；
            Demo 为本地确定性执行，无需任何外部服务。
          </div>
        </el-form-item>

        <template v-if="form.adapter === 'demo'">
          <el-form-item label="演示模式">
            <el-select v-model="form.demoMode" style="width: 100%">
              <el-option v-for="opt in DEMO_MODES" :key="opt.value" :value="opt.value" :label="opt.label" />
            </el-select>
          </el-form-item>
        </template>
        <template v-else>
          <el-form-item label="模型 Provider">
            <el-input v-model="form.modelProviderId" placeholder="如 openai / anthropic，可留空" />
          </el-form-item>
          <el-form-item label="模型 ID">
            <el-input v-model="form.modelId" placeholder="如 gpt-4o / claude-3-5-sonnet" />
          </el-form-item>
        </template>

        <el-form-item label="能力模块">
          <el-select v-model="form.module" style="width: 100%">
            <el-option v-for="m in MODULES" :key="m" :value="m" :label="m" />
          </el-select>
        </el-form-item>

        <el-form-item label="能力开关">
          <div class="cap-grid">
            <div><el-switch v-model="form.multiTurn" /> 多轮对话</div>
            <div><el-switch v-model="form.fileInput" /> 文件输入</div>
            <div><el-switch v-model="form.imageInput" /> 图像输入</div>
            <div><el-switch v-model="form.streamingEvents" /> 流式事件</div>
            <div><el-switch v-model="form.contextMetrics" /> 上下文指标</div>
            <div><el-switch v-model="form.configInjection" /> 配置注入</div>
            <div><el-switch v-model="form.faultInjection" /> 故障注入</div>
            <div><el-switch v-model="form.crossSession" /> 跨会话</div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createOpen = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">{{ editingId ? '保存修改' : '创建' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.form-tip {
  font-size: 12px;
  color: #909399;
  line-height: 1.6;
  margin-top: 4px;
  width: 100%;
}
.cap-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  width: 100%;
}
</style>
