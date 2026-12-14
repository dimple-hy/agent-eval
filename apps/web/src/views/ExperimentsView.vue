<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, errorMessage } from '../api'
import EmptyState from '../components/EmptyState.vue'
import { experimentStatusMeta, fmtTs, pctNumber } from '../utils/format'
import type { AgentConfig, Experiment, PreflightResult, TaskListItem } from '../types'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const experiments = ref<Experiment[]>([])
const tasks = ref<TaskListItem[]>([])
const agents = ref<AgentConfig[]>([])

const createOpen = ref(false)
const creating = ref(false)
const preflightResult = ref<PreflightResult | null>(null)
const cloneTarget = ref<Experiment | null>(null)
const cloneStrategy = ref<"snapshot" | "latest">("snapshot")

const form = reactive({
  name: '',
  mode: 'debug' as 'debug' | 'formal',
  type: 'single' as 'single' | 'ab',
  taskVersionIds: [] as string[],
  repeatCount: 1,
  budgetTokens: undefined as number | undefined,
  unlimitedTokens: false,
  totalTokens:undefined as number | undefined,
  totalDurationSeconds:undefined as number | undefined,
  maxCost:undefined as number | undefined,
  tokenCostPerMillion:undefined as number | undefined,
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
    const [e, t, a] = await Promise.all([api.experiments(), api.tasks({allVersions:true}), api.agents()])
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
    const [t, a] = await Promise.all([api.tasks({allVersions:true}), api.agents()])
    tasks.value = t.items
    agents.value = a.items
  } catch (e) {
    ElMessage.warning(`刷新 Agent 列表失败: ${errorMessage(e)}`)
  }
  createOpen.value = true
}

const selectableTasks=computed(()=>{
  const selected=new Map<string,TaskListItem>()
  for(const task of tasks.value.filter(t=>t.status!=="archived" && (form.mode!=="formal" || t.status==="published"))) {
    if(!selected.has(task.id) || (selected.get(task.id)?.version ?? 0)<(task.version ?? 0)) selected.set(task.id,task)
  }
  return [...selected.values()]
})
const taskOptions=computed(()=>selectableTasks.value.map(t=>({value:t.id,label:`${t.name} · v${t.version} (${t.id})`})))
watch(()=>form.mode,()=>{form.taskVersionIds=[];preflightResult.value=null})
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

async function submitCreate(preview = false) {
  preflightResult.value = null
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
    const draft = {
      name: form.name.trim(),
      mode: form.mode,
      taskVersions: Object.fromEntries(form.taskVersionIds.map(id=>[id,selectableTasks.value.find(t=>t.id===id)!.version!])),
      type: form.type,
      taskVersionIds: form.taskVersionIds,
      repeatCount: form.repeatCount,
      budget: {tokens:form.unlimitedTokens ? undefined : form.budgetTokens || undefined,unlimitedTokens:form.unlimitedTokens || undefined,totalTokens:form.totalTokens || undefined,totalDurationSeconds:form.totalDurationSeconds || undefined,maxCost:form.maxCost || undefined,tokenCostPerMillion:form.tokenCostPerMillion || undefined},
      variants,
      passScore: form.passScore,
      evidenceCoverageRequired: form.evidenceCoverageRequired,
    }
    const preflight = await api.preflight(draft)
    preflightResult.value = preflight
    if (!preflight.ok) throw new Error(preflight.checks.filter(item=>item.status==='failed').map(item=>item.message).join('；'))
    if (preview) return
    const created = await api.createExperiment(draft)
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
function cloneExperiment(row: Experiment) {cloneTarget.value=row;cloneStrategy.value='snapshot'}
async function submitClone() {
  if (!cloneTarget.value) return
  creating.value=true
  try {
    const created=await api.cloneExperiment(cloneTarget.value.id,cloneStrategy.value)
    cloneTarget.value=null
    await router.push('/experiments/'+created.id)
  } catch(error) {ElMessage.error(errorMessage(error))}
  finally {creating.value=false}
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
          <template #default="{ row }">
            <el-tag :type="row.type === 'ab' ? 'warning' : 'info'" size="small">
              {{ row.type === 'ab' ? 'A/B' : '单 Agent' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="任务数" width="70">
          <template #default="{ row }">{{ row.taskVersionIds?.length ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="用途" width="100"><template #default="{row}">{{ row.mode==='formal' ? '正式实验' : '调试实验' }}</template></el-table-column>
        <el-table-column prop="repeatCount" label="重复次数" width="80" />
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
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link :disabled="row.status !== 'created'" @click.stop="startExperiment(row as Experiment)">启动</el-button>
            <el-button size="small" link @click.stop="cloneExperiment(row as Experiment)">复制</el-button>
            <el-button size="small" link @click.stop="router.push(`/experiments/${row.id}`)">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <EmptyState v-else text="暂无实验，点击右上角「新建实验」创建" />
    </div>

    <el-dialog :model-value="!!cloneTarget" title="复制实验" width="520px" @close="cloneTarget=null">
      <el-radio-group v-model="cloneStrategy"><el-radio value="snapshot">按原快照复现</el-radio><el-radio value="latest">使用最新配置重跑</el-radio></el-radio-group>
      <p>按原快照保留任务版本、Agent 配置和评分规则；最新配置会重新解析任务与 Agent。原实验保留。</p>
      <template #footer><el-button :loading="creating" type="primary" @click="submitClone">创建副本</el-button></template>
    </el-dialog>
    <!-- 新建实验向导弹窗 -->
    <el-dialog v-model="createOpen" title="新建实验" width="680px" destroy-on-close>
      <el-form label-width="130px">
        <el-form-item label="实验名称" required>
          <el-input v-model="form.name" placeholder="例如：Design 模块回归对比" />
        </el-form-item>
        <el-form-item label="使用目的">
          <el-radio-group v-model="form.mode"><el-radio-button value="debug">调试实验</el-radio-button><el-radio-button value="formal">正式实验</el-radio-button></el-radio-group>
        </el-form-item>
        <el-alert :title="form.mode==='formal' ? '仅允许已发布任务和真实 Agent；启动前重新检查依赖。' : '可使用草稿和 Demo；实验目的与评价证据完整度分别记录。'" type="info" :closable="false" class="mb-16" />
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
        <el-form-item label="单次 Token 预算">
          <el-input-number v-model="form.budgetTokens" :disabled="form.unlimitedTokens" :min="0" :step="10000" placeholder="留空使用任务预算" />
          <el-checkbox v-model="form.unlimitedTokens">不限制单次Token（整场限制仍生效）</el-checkbox>
        </el-form-item>

        <el-form-item label="整场Token预算"><el-input-number v-model="form.totalTokens" :min="1" :step="100000" /></el-form-item>
        <el-form-item label="整场时长（秒）"><el-input-number v-model="form.totalDurationSeconds" :min="1" /></el-form-item>
        <el-form-item label="整场估算金额"><el-input-number v-model="form.maxCost" :min="0.01" :precision="2" /></el-form-item>
        <el-form-item label="每百万Token单价"><el-input-number v-model="form.tokenCostPerMillion" :min="0.01" :precision="2" /></el-form-item>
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
      <p>单次预算与整场预算分别限制。整场包含重试，Token 缺失时停止继续执行；金额按填写单价估算，不代表账单。正在执行的请求可能有上报延迟。</p>
      <el-table v-if="preflightResult" :data="preflightResult.checks" max-height="300"><el-table-column prop="status" label="状态" width="100" /><el-table-column prop="message" label="预检结果" /></el-table>
      <template #footer>
        <el-button @click="createOpen = false">取消</el-button>
        <el-button :loading="creating" @click="submitCreate(true)">运行预检</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate(false)">创建并进入详情</el-button>
      </template>
    </el-dialog>
  </div>
</template>
