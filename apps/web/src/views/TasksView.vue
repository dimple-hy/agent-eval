<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { api, errorMessage } from '../api'
import { normalizeTaskDetail } from '../utils/normalize'
import EmptyState from '../components/EmptyState.vue'
import { fmtBytes, fmtRaw } from '../utils/format'
import type { Meta, TaskDetail, TaskImportResult, TaskListItem, TaskSet, TaskVersion } from '../types'

const search = ref('')
const statusFilter = ref('')
const visibleTasks = computed(()=>tasks.value.filter(t=>(!statusFilter.value || t.status===statusFilter.value) && (t.name+' '+t.id).toLowerCase().includes(search.value.toLowerCase())))
const meta=ref<Meta|null>(null)
const ruleError=ref('')
function updateRuleParams(index:number,value:string){try{const parsed=JSON.parse(value);if(!parsed || typeof parsed!=='object' || Array.isArray(parsed))throw new Error('参数需为对象');definition.value!.evaluators[index]!.params=parsed;ruleError.value=''}catch{ruleError.value='评价参数不是有效 JSON 对象'}}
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
const editorMode=ref('form')
interface Definition {
  id:string;name:string;module:string;difficulty:string;critical:boolean;
  input:{prompt:string;attachments:string[]};
  execution:{timeout_seconds:number};budget:{tokens:number;target_duration_seconds?:number};
  expected:{required_outputs:string[]};
  evaluators:Array<{key:string;evaluator_id:string;metric_id?:string;is_required:boolean;params:Record<string,unknown>}>;
  [key:string]:unknown
}
const definition=ref<Definition|null>(null)
const assets=ref<Array<{path:string;base64:string}>>([])

async function openNewTask() {
  ruleError.value=''
  editId.value='CUSTOM-'+Date.now();editVersion.value=0;assets.value=[];editorMode.value='form'
  definition.value={id:editId.value,name:'新任务',module:'design',difficulty:'L1',critical:false,input:{prompt:'实现一个可直接打开的 index.html 页面。',attachments:[]},execution:{timeout_seconds:300},budget:{tokens:100000,target_duration_seconds:300},expected:{required_outputs:['index.html']},evaluators:[{key:'entry',evaluator_id:'file-check',metric_id:'Q05',is_required:true,params:{path:'index.html',check:'exists'}}],scoring:{profile:'default-v1',pass_score:70,evidence_coverage_required:true}}
  try {editText.value=(await api.taskDefinition({definition:definition.value})).yaml;editOpen.value=true}
  catch(e){ElMessage.error(errorMessage(e))}
}
async function changeEditor(mode:unknown) {
  try {
    if(mode==='form') {
      definition.value=(await api.taskDefinition({yaml:editText.value})).definition as unknown as Definition
    } else if(definition.value) {
      editText.value=(await api.taskDefinition({definition:definition.value})).yaml
    }
    return true
  } catch(e) {editorMode.value=mode==='form'?'yaml':'form';ElMessage.error(errorMessage(e));return false}
}
async function uploadAssets(event:Event) {
  const input=event.target as HTMLInputElement
  try {
    if(editorMode.value==='yaml' && !await changeEditor('form')) return
    for(const file of Array.from(input.files ?? [])) {
      if(file.size>10*1024*1024) throw new Error('单个附件不能超过10MB')
      const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1] ?? '');reader.onerror=reject;reader.readAsDataURL(file)})
      assets.value=assets.value.filter(asset=>asset.path!==file.name)
      assets.value.push({path:file.name,base64})
      if(definition.value && !definition.value.input.attachments.includes(file.name)) definition.value.input.attachments.push(file.name)
    }
    if(editorMode.value==='yaml') await changeEditor('yaml')
  } catch(e) {ElMessage.error(errorMessage(e))}
  input.value=''
}

const taskSetName = (id?: string) => taskSets.value.find((s) => s.id === id)?.name ?? id ?? '—'

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [t, s, m] = await Promise.all([api.tasks(), api.tasksets(),api.meta()])
    meta.value=m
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
  ruleError.value=''
  definition.value=null;assets.value=[];editorMode.value='form'
  editLoading.value = true
  try {
    const d = await api.taskYaml(row.id)
    editText.value = d.yaml
    await changeEditor('form')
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
    if(ruleError.value) throw new Error(ruleError.value)
    if(editorMode.value==='form' && definition.value) {
      editText.value=(await api.taskDefinition({definition:definition.value})).yaml
    } else if(editorMode.value==='yaml') {
      definition.value=(await api.taskDefinition({yaml:editText.value})).definition as unknown as Definition
    }
    const checked = await api.validateTask(editText.value)
    if (!checked.ok) throw new Error(checked.errors?.join("；") || "任务校验失败")
    const selectedAssets=assets.value.filter(a=>definition.value?.input.attachments.includes(a.path))
    if(editVersion.value===0) {
      await api.createLibraryTask(editText.value,definition.value!.id,selectedAssets)
      ElMessage.success('任务已创建为草稿，可前往验证与发布')
      editOpen.value=false;await load();return
    }
    const res = await api.updateTask(editId.value, editText.value,selectedAssets)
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
        <el-button type="primary" @click="openNewTask">新建任务</el-button>
        <el-button @click="importOpen = true">
          <el-icon class="mr-4"><Plus /></el-icon>
          导入任务
        </el-button>
      </div>

      <div style="display:flex;gap:12px;margin-bottom:16px">
        <el-input v-model="search" placeholder="搜索任务名称或 ID" clearable />
        <el-select v-model="statusFilter" placeholder="全部状态" clearable style="width:180px">
          <el-option v-for="state in ['draft','checked','published','archived']" :key="state" :value="state" :label="({draft:'草稿',checked:'已校验',published:'已发布',archived:'已归档'} as Record<string,string>)[state]" />
        </el-select>
      </div>
      <el-table
        v-if="tasks.length"
        :data="visibleTasks"
        row-class-name="row-clickable"
        @row-click="openDetail"
      >
        <el-table-column prop="id" label="ID" min-width="220">
          <template #default="{ row }"><span class="id-cell">{{ row.id }}</span></template>
        </el-table-column>
        <el-table-column prop="name" label="名称" min-width="160" show-overflow-tooltip />
        <el-table-column label="模块" width="100">
          <template #default="{ row }">
            <el-tag size="small" effect="plain">{{ row.module || '—' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="difficulty" label="难度" width="90" />
        <el-table-column label="关键" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.critical" size="small" type="danger">关键</el-tag>
            <span v-else class="text-muted">普通</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100"><template #default="{row}">{{ ({draft:'草稿',checked:'已校验',published:'已发布',archived:'已归档'} as Record<string,string>)[row.status] ?? row.status }}</template></el-table-column>
        <el-table-column prop="version" label="版本" width="70" />
        <el-table-column label="评测项数" width="90">
          <template #default="{ row }">{{ row.evaluators?.length ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="任务集" min-width="120">
          <template #default="{ row }">{{ taskSetName(row.taskSetId ?? row.task_set_id) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openEdit(row as TaskListItem)">编辑</el-button>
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
              <template #default="{ row }">
                <el-tag v-if="row.is_required" size="small" type="danger">是</el-tag>
                <span v-else class="text-muted">否</span>
              </template>
            </el-table-column>
            <el-table-column label="Params" min-width="120">
              <template #default="{ row }">
                <span class="id-cell">{{ row.params != null ? fmtRaw(row.params) : '—' }}</span>
              </template>
            </el-table-column>
          </el-table>
          <EmptyState v-else text="无评测项" compact class="mb-16" />

          <h4 class="section-title">附件（attachments）</h4>
          <el-table v-if="currentVersion.attachments?.length" :data="currentVersion.attachments" size="small" class="mb-16">
            <el-table-column prop="path" label="路径" min-width="200" />
            <el-table-column label="SHA256" width="120">
              <template #default="{ row }"><span class="id-cell">{{ row.sha256.slice(0, 8) }}</span></template>
            </el-table-column>
            <el-table-column label="大小" width="80">
              <template #default="{ row }">{{ fmtBytes(row.size) }}</template>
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
      <el-radio-group v-model="editorMode" @change="changeEditor"><el-radio-button value="form">表单编辑</el-radio-button><el-radio-button value="yaml">YAML 编辑</el-radio-button></el-radio-group>
      <el-form v-if="editorMode==='form' && definition" label-width="110px" style="margin-top:16px">
        <el-form-item label="任务ID"><el-input v-model="definition.id" :disabled="editVersion>0" /></el-form-item>
        <el-form-item label="任务名称"><el-input v-model="definition.name" /></el-form-item>
        <el-form-item label="模块"><el-select v-model="definition.module"><el-option v-for="m in ['design','studio','insight','make','harness','external']" :key="m" :value="m" :label="m" /></el-select></el-form-item>
        <el-form-item label="难度"><el-select v-model="definition.difficulty"><el-option v-for="d in ['L1','L2','L3','L4']" :key="d" :value="d" :label="d" /></el-select></el-form-item>
        <el-form-item label="提示词"><el-input v-model="definition.input.prompt" type="textarea" :rows="5" /></el-form-item>
        <el-form-item label="超时（秒）"><el-input-number v-model="definition.execution.timeout_seconds" :min="1" /></el-form-item>
        <el-form-item label="单次Token"><el-input-number v-model="definition.budget.tokens" :min="1" /></el-form-item>
        <el-form-item label="附件路径"><el-select v-model="definition.input.attachments" multiple filterable allow-create default-first-option style="width:100%"><el-option v-for="path in definition.input.attachments" :key="path" :value="path" :label="path" /></el-select></el-form-item>
        <el-form-item label="交付文件"><el-select v-model="definition.expected.required_outputs" multiple filterable allow-create default-first-option style="width:100%"><el-option v-for="path in definition.expected.required_outputs" :key="path" :value="path" :label="path" /></el-select></el-form-item>
        <el-form-item label="验收规则">
          <div style="width:100%"><div v-for="(rule,index) in definition.evaluators" :key="index" style="border:1px solid #dce3eb;padding:12px;margin-bottom:12px">
            <el-input v-model="rule.key" placeholder="规则唯一标识" />
            <el-select v-model="rule.evaluator_id" placeholder="评价器"><el-option v-for="e in meta?.evaluators ?? []" :key="e.id" :value="e.id" :label="e.id" /></el-select>
            <el-select v-model="rule.metric_id" placeholder="评分指标"><el-option v-for="m in meta?.metrics ?? []" :key="m.id" :value="m.id" :label="m.id+' '+m.name" /></el-select>
            <el-checkbox v-model="rule.is_required">关键验收项</el-checkbox>
            <el-input :model-value="JSON.stringify(rule.params,null,2)" type="textarea" :rows="3" @change="(value:string)=>updateRuleParams(index,value)" />
            <el-button link type="danger" @click="definition.evaluators.splice(index,1)">删除规则</el-button>
          </div><el-button @click="definition.evaluators.push({key:'rule-'+(definition.evaluators.length+1),evaluator_id:'file-check',metric_id:'Q05',is_required:false,params:{path:'index.html',check:'exists'}})">添加验收规则</el-button><el-alert v-if="ruleError" :title="ruleError" type="error" /></div>
        </el-form-item>
      </el-form>
      <p><input type="file" multiple @change="uploadAssets" /> 上传附件按文件名加入路径；保存后随新版本归档。</p>
      <el-input v-if="editorMode==='yaml'"
        v-model="editText"
        v-loading="editLoading"
        type="textarea"
        :rows="18"
        placeholder="任务 YAML 内容…"
      />
      <template #footer>
        <el-button @click="editOpen = false">取消</el-button>
        <el-button type="primary" :loading="editSaving" @click="submitEdit">{{ editVersion===0 ? '创建草稿' : '保存为新版本' }}</el-button>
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
