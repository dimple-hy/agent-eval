<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type {AgentConfig,Experiment} from '../types'
import { ElMessageBox } from 'element-plus'
import { api, errorMessage } from '../api'

const baselines = ref<Awaited<ReturnType<typeof api.baselines>>['items']>([])
const regressions = ref<Awaited<ReturnType<typeof api.regressions>>['items']>([])
const error = ref('')
const router=useRouter()
const agents=ref<AgentConfig[]>([])
const experiments=ref<Experiment[]>([])
const links=ref<Array<{regression_id:string;experiment_id:string}>>([])
const retestTarget=ref<typeof regressions.value[number]|null>(null)
const closeTarget=ref<typeof regressions.value[number]|null>(null)
const selectedAgent=ref('')
const selectedExperiment=ref('')
const linkedOptions=computed(()=>links.value.filter(link=>link.regression_id===closeTarget.value?.id).map(link=>experiments.value.find(e=>e.id===link.experiment_id)).filter((e):e is Experiment=>!!e))
async function retest() {
  if(!retestTarget.value) return
  try {
    const result=await api.retest(retestTarget.value.id,retestTarget.value.updated_at,selectedAgent.value || undefined)
    retestTarget.value=null
    await router.push('/experiments/'+result.experiment.id)
  } catch(e) {error.value=errorMessage(e)}
}
async function closeIssue() {
  if(!closeTarget.value || !selectedExperiment.value) return
  await move(closeTarget.value,'closed',selectedExperiment.value)
  closeTarget.value=null
}
async function load() {
  try {
    const [b, r, a, e] = await Promise.all([api.baselines(), api.regressions(),api.agents(),api.experiments()])
    links.value=r.links
    agents.value=a.items
    experiments.value=e.items
    baselines.value = b.items
    regressions.value = r.items
  } catch (e) { error.value = errorMessage(e) }
}
onMounted(load)
async function move(row: typeof regressions.value[number], status: string, experimentId?:string) {
  try {
    const {value: actor} = await ElMessageBox.prompt('填写处理人', '更新状态')
    const {value: reason} = await ElMessageBox.prompt('填写处理依据', '更新状态')
    await api.updateRegression(row.id,{status,actor,reason,experimentId,expectedUpdatedAt: row.updated_at})
    await load()
  } catch(e) {if(e instanceof Error) error.value=errorMessage(e)}
}
</script>

<template>
  <el-dialog :model-value="!!retestTarget" title="创建复验实验" @close="retestTarget=null">
    <p>保留原任务版本、重复次数及评分规则。默认使用候选 Agent 原快照；选择 Agent 后使用其当前配置。</p>
    <el-select v-model="selectedAgent" clearable placeholder="候选 Agent 原快照" style="width:100%"><el-option v-for="agent in agents" :key="agent.id" :label="agent.name+' · v'+agent.version" :value="agent.id" /></el-select>
    <template #footer><el-button type="primary" @click="retest">创建并进入实验</el-button></template>
  </el-dialog>
  <el-dialog :model-value="!!closeTarget" title="选择关联复验实验" @close="closeTarget=null">
    <el-select v-model="selectedExperiment" style="width:100%" placeholder="请选择已完成的关联实验"><el-option v-for="e in linkedOptions" :key="e.id" :value="e.id" :label="e.name+' · '+e.status" :disabled="e.status!=='completed'" /></el-select>
    <p>后端将检查原任务版本与全部重复试次是否通过。</p>
    <template #footer><el-button type="primary" :disabled="!selectedExperiment" @click="closeIssue">验证并关闭</el-button></template>
  </el-dialog>
  <el-alert v-if="error" :title="error" type="error" />
  <section class="card mb-16">
    <h3 class="card-title">问题与修复复验</h3><el-button @click="load">刷新状态</el-button>
    <el-table :data="regressions" empty-text="暂无已确认的退化">
      <el-table-column prop="task_id" label="任务" />
      <el-table-column prop="task_version" label="版本" />
      <el-table-column prop="status" label="处理状态" />
      <el-table-column label="操作" width="340"><template #default="{row}">
        <el-button v-if="row.status==='confirmed' || row.status==='closed'" link @click="move(row as typeof regressions[number], 'in_progress')">处理</el-button>
        <el-button v-if="row.status==='in_progress' || row.status==='pending_verification'" link @click="retestTarget=row as typeof regressions[number];selectedAgent=''">创建复验实验</el-button>
        <el-button v-if="row.status==='pending_verification'" link @click="closeTarget=row as typeof regressions[number];selectedExperiment=''">验证并关闭</el-button>
      </template></el-table-column>
      <el-table-column label="关联实验"><template #default="{row}"><div v-for="link in links.filter(l=>l.regression_id===row.id)" :key="link.experiment_id"><router-link :to="'/experiments/'+link.experiment_id">{{ experiments.find(e=>e.id===link.experiment_id)?.name ?? link.experiment_id }}</router-link></div></template></el-table-column>
      <el-table-column prop="reason" label="确认依据" />
      <el-table-column label="回归用例"><template #default="{ row }"><a :href="'/api/regressions/' + row.id + '/draft'">下载草稿</a></template></el-table-column>
      <el-table-column label="评价证据">
        <template #default="{ row }">
          <a :href="'/evaluation-runs/' + row.baseline_run" target="_blank" rel="noopener">基线</a> ·
          <a :href="'/evaluation-runs/' + row.candidate_run" target="_blank" rel="noopener">候选</a>
        </template>
      </el-table-column>
    </el-table>
  </section>
  <section class="card">
    <h3 class="card-title">已保存基线</h3>
    <el-table :data="baselines" empty-text="暂无基线快照">
      <el-table-column prop="name" label="实验与变体" />
      <el-table-column label="快照"><template #default="{ row }"><a :href="'/api/baselines/' + row.id" target="_blank" rel="noopener">查看固定版本</a></template></el-table-column>
    </el-table>
  </section>
</template>
