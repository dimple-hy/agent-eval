<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import axios from 'axios'
import { ElMessage, ElMessageBox } from 'element-plus'
import { errorMessage } from '../api'
import type { ReviewerType, TaskFixtureBundle } from '@octoagent-eval/protocol'
withDefaults(defineProps<{section?: "sources" | "review"}>(), {section:"review"})
interface Task {id: string; version: number; name: string; module: string; family?: string; status?: string; source_id?: string;publishedVersion?:number|null;fixture_json?:string|null;review_json?:string|null}
const data = ref<{target: number; total: number; published: number; versionCount?:number;publishedVersionCount?:number;tasks: Task[]; sources: unknown[]}>({target:120,total:0,published:0,tasks:[],sources:[]})
const importText = ref('')
const fixtures = ref('')
const selected = ref<Task | null>(null)
const error = ref('')
const busy = ref(false)
const reviewerType=ref<ReviewerType>('unspecified')
const reviewerLabels:Record<ReviewerType,string>={human:'人工',ai:'AI代理',unspecified:'未声明'}
const evidenceTask=ref<Task|null>(null),evidenceLoading=ref(false)
type Review={status?:string;reviewer?:string;reviewerType?:ReviewerType;reason?:string;fixtureRef?:string;at?:number}
const reviewHistory=ref<Review[]>([])
function parseJSON<T>(value:string|null|undefined):T|null{try{return JSON.parse(value??'') as T}catch{return null}}
const fixtureEvidence=computed(()=>parseJSON<Partial<TaskFixtureBundle>>(evidenceTask.value?.fixture_json))
const latestReview=computed(()=>parseJSON<Review>(evidenceTask.value?.review_json))
function evidenceURL(ref:unknown){return typeof ref==='string' && /^\/api\/trials\/fixture\/evidence\/[a-f0-9]{64}$/.test(ref)?ref:undefined}
function fileRefs(items:TaskFixtureBundle['results'][number]['evidence']|undefined){return (items??[]).filter(item=>item.type==='file' && evidenceURL(item.ref))}
async function showEvidence(task:Task,version=task.version){
  evidenceTask.value={id:task.id,version,name:task.name,module:task.module};reviewHistory.value=[];evidenceLoading.value=true
  try {
    const response=await axios.get('/api/tasks/'+task.id+'/reviews',{params:{version}})
    evidenceTask.value={...response.data.task,...response.data.metadata}
    reviewHistory.value=response.data.history.map((row:{review_json:string})=>parseJSON<Review>(row.review_json)??{})
  } catch(e){error.value=errorMessage(e)}finally{evidenceLoading.value=false}
}
async function load() {try {data.value = (await axios.get('/api/benchmarks')).data} catch(e) {error.value=errorMessage(e)}}
async function upload() {
  busy.value=true
  try {await axios.post('/api/benchmarks/import',JSON.parse(importText.value));ElMessage.success('已导入，等待样例验证与审核');importText.value='';await load()}
  catch(e) {error.value=errorMessage(e)} finally {busy.value=false}
}
async function verify() {
  if (!selected.value) return
  const task=selected.value
  busy.value=true
  try {
    await axios.post('/api/tasks/'+task.id+'/fixtures',{...JSON.parse(fixtures.value),version:task.version})
    selected.value=null
    await load()
    await showEvidence(task)
  } catch(e) {error.value=errorMessage(e)} finally {busy.value=false}
}
async function status(task: Task, status: string) {
  try {
    const {value: reviewer}=await ElMessageBox.prompt('填写审核人','任务审核')
    const {value: reason}=await ElMessageBox.prompt('填写审核依据','任务审核')
    await axios.patch('/api/tasks/'+task.id+'/status',{version:task.version,status,reviewer,reviewerType:reviewerType.value,reason})
    await load()
  } catch(e) {if(e instanceof Error) error.value=errorMessage(e)}
}
onMounted(load)
</script>
<template>
  <el-alert v-if="error" :title="error" type="error" closable @close="error=''" />
  <section v-if="section === 'review'" class="card mb-16">
    <h2 class="card-title">任务集建设</h2>
    <el-descriptions border><el-descriptions-item label="独立任务ID">{{ data.total }}</el-descriptions-item><el-descriptions-item label="已发布任务ID">{{ data.published }}</el-descriptions-item><el-descriptions-item label="定义版本">{{ data.versionCount ?? data.total }}</el-descriptions-item><el-descriptions-item label="已发布版本">{{ data.publishedVersionCount ?? data.published }}</el-descriptions-item><el-descriptions-item label="目标">{{ data.target }}</el-descriptions-item></el-descriptions>
    <div style="margin:12px 0">审核主体 <el-select v-model="reviewerType" style="width:160px"><el-option v-for="(label,value) in reviewerLabels" :key="value" :label="label" :value="value" /></el-select></div>
    <el-table :data="data.tasks">
      <el-table-column prop="name" label="任务" /><el-table-column prop="module" label="模块" width="100" />
      <el-table-column prop="version" label="当前版本" width="90" />
      <el-table-column label="已发布版本" width="110"><template #default="{row}"><el-button v-if="row.publishedVersion" link @click="showEvidence(row as Task,row.publishedVersion as number)">v{{ row.publishedVersion }}</el-button><span v-else>—</span></template></el-table-column>
      <el-table-column prop="source_id" label="来源版本" /><el-table-column prop="family" label="页面家族" />
      <el-table-column label="状态" width="100"><template #default="{row}">{{ ({draft:'草稿',checked:'已校验',published:'已发布',archived:'已归档'} as Record<string,string>)[row.status ?? 'draft'] }}</template></el-table-column>
      <el-table-column label="审核" width="350"><template #default="{row}">
        <el-button link @click="showEvidence(row as Task)">查看证据</el-button>
        <el-button link @click="selected=row as Task">验证样例</el-button>
        <el-button link @click="status(row as Task,'checked')">校验</el-button>
        <el-button link @click="status(row as Task,'published')">发布</el-button>
        <el-button link @click="status(row as Task,'archived')">归档</el-button>
      </template></el-table-column>
    </el-table>
  </section>
  <section v-if="section === 'sources'" class="card">
    <h3 class="card-title">导入来源清单</h3>
    <p>提供 source、taskSetId 和 tasks。source 包含 id、repository、revision、license、mode。每个任务包含 yaml、originalId、family 和可选 assets。</p>
    <el-input v-model="importText" type="textarea" :rows="7" placeholder="粘贴 JSON manifest" />
    <el-button type="primary" :loading="busy" :disabled="!importText.trim()" @click="upload">校验并导入</el-button>
    <el-collapse><el-collapse-item title="已导入来源"><pre style="white-space:pre-wrap">{{ JSON.stringify(data.sources,null,2) }}</pre></el-collapse-item></el-collapse>
  </section>
  <el-dialog :model-value="!!selected" title="正确与缺陷产物验证" @close="selected=null">
    <p>提供 good、bad 文件对象，可用 badCases 按缺陷名称补充多个样例。正确样例必须全部通过，每条关键规则都需有失败样例。重新验证会撤销原发布状态，需重新审核。</p>
    <el-input v-model="fixtures" type="textarea" :rows="10" placeholder='{"good":{"index.html":"..."},"bad":{"index.html":"..."}}' />
    <template #footer><el-button type="primary" :loading="busy" @click="verify">运行评价器验证</el-button></template>
  </el-dialog>
  <el-dialog :model-value="!!evidenceTask" title="样例与审核证据" width="900px" @close="evidenceTask=null">
    <div v-loading="evidenceLoading">
      <p v-if="evidenceTask">{{ evidenceTask.name }} · v{{ evidenceTask.version }}</p>
      <p v-if="latestReview">审核人：{{ latestReview.reviewer }} · {{ reviewerLabels[latestReview.reviewerType ?? 'unspecified'] ?? '未声明' }} · {{ latestReview.reason }}</p>
      <template v-if="fixtureEvidence">
        <p>验证结果：{{ fixtureEvidence.verified ? '通过' : '未通过' }}；定义哈希：{{ fixtureEvidence.definitionHash ?? '旧记录未绑定' }}</p>
        <p><a v-if="evidenceURL(fixtureEvidence.archiveRef)" :href="evidenceURL(fixtureEvidence.archiveRef)" target="_blank" rel="noopener">验证包</a> · <a v-if="evidenceURL(fixtureEvidence.taskSnapshotRef)" :href="evidenceURL(fixtureEvidence.taskSnapshotRef)" target="_blank" rel="noopener">当时任务定义</a></p>
        <el-table :data="fixtureEvidence.samples ?? []"><el-table-column prop="sample" label="样例" width="120" /><el-table-column prop="path" label="文件" /><el-table-column prop="sha256" label="SHA-256" show-overflow-tooltip /><el-table-column label="原文件" width="130"><template #default="{row}"><a v-if="evidenceURL(row.ref)" :href="evidenceURL(row.ref)" target="_blank" rel="noopener">样例 {{ row.path }}</a></template></el-table-column></el-table>
        <el-table :data="fixtureEvidence.results ?? []"><el-table-column type="expand"><template #default="{row}"><pre style="white-space:pre-wrap">{{ JSON.stringify(row.evidence,null,2) }}</pre></template></el-table-column><el-table-column prop="sample" label="样例" /><el-table-column prop="key" label="规则" /><el-table-column prop="status" label="结果" width="100" /><el-table-column prop="evaluatorVersion" label="评价器版本" width="120" /><el-table-column label="截图等证据"><template #default="{row}"><a v-for="(item,index) in fileRefs(row.evidence)" :key="item.ref" :href="evidenceURL(item.ref)" target="_blank" rel="noopener" style="margin-right:8px">证据{{ index+1 }}</a></template></el-table-column></el-table>
      </template>
      <p v-else-if="!evidenceLoading">尚无验证记录。旧记录缺少原样例归档时，重新验证可生成完整证据。</p>
      <h4>该版本审核历史</h4>
      <el-table :data="reviewHistory"><el-table-column prop="status" label="状态" /><el-table-column prop="reviewer" label="审核人" /><el-table-column label="主体" width="100"><template #default="{row}">{{ reviewerLabels[(row.reviewerType ?? 'unspecified') as ReviewerType] ?? '未声明' }}</template></el-table-column><el-table-column prop="reason" label="依据" /><el-table-column label="当时证据" width="140"><template #default="{row}"><a v-if="evidenceURL(row.fixtureRef)" :href="evidenceURL(row.fixtureRef)" target="_blank" rel="noopener">当时验证包</a><span v-else>旧记录无归档包</span></template></el-table-column></el-table>
    </div>
  </el-dialog>
</template>
