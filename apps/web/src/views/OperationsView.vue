<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import axios from 'axios'
import { api, errorMessage } from '../api'
import type {AgentConfig,TaskListItem,PreflightResult} from '../types'
const result=ref<{queue:Record<string,number>;configuration:Record<string,unknown>;judgeCalibration?:{status:string;policyId:string|null;issue:string|null};usage:{tokens:number|null;knownAttempts:number;totalAttempts:number};jobs:Array<{id:string;type:string;status:string;attempts:number;error_json:string}>}|null>(null)
const error=ref('')
const agents=ref<AgentConfig[]>([]), tasks=ref<TaskListItem[]>([])
const selectedAgent=ref(''), selectedTask=ref('')
const diagnostic=ref<PreflightResult|null>(null), checking=ref(false)
const acceptanceUnlimitedTokens=ref(false)
const runs=ref<Array<{experiment_id:string;status:string;verdict:string;accepted:boolean;stages:{session:boolean;completion:boolean;artifacts:boolean;config:string}}>>([])
async function check() {
  checking.value=true; error.value=''
  try {diagnostic.value=(await axios.post('/api/diagnostics',{agentConfigId:selectedAgent.value,taskId:selectedTask.value})).data}
  catch(e){error.value=errorMessage(e)}finally{checking.value=false}
}
async function acceptance() {
  checking.value=true;error.value=''
  try {
    await axios.post('/api/diagnostics/octoagent/acceptance',{agentConfigId:selectedAgent.value,unlimitedTokens:acceptanceUnlimitedTokens.value})
    await load()
  } catch(e){error.value=errorMessage(e)}finally{checking.value=false}
}
async function choices() {
  try {const [a,t]=await Promise.all([api.agents(),api.tasks()]);agents.value=a.items;tasks.value=t.items}
  catch(e){error.value=errorMessage(e)}
}
let timer: ReturnType<typeof setInterval> | undefined
async function load(){try{const [o,r]=await Promise.all([axios.get('/api/operations'),axios.get('/api/diagnostics/acceptance')]);result.value=o.data;runs.value=r.data.items}catch(e){error.value=errorMessage(e)}}
onMounted(()=>{choices();load();timer=setInterval(load,5000)})
onUnmounted(()=>clearInterval(timer))
</script>
<template>
  <el-alert v-if="error" :title="error" type="error" />
  <section v-if="result" class="card">
    <h2 class="card-title">运行状态</h2>
    <el-descriptions border :column="4"><el-descriptions-item v-for="(n,state) in result.queue" :key="state" :label="String(state)">{{ n }}</el-descriptions-item></el-descriptions>
    <h3>接入诊断</h3>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px">
      <el-select v-model="selectedAgent" placeholder="选择 Agent" style="width:240px"><el-option v-for="a in agents" :key="a.id" :value="a.id" :label="a.name" /></el-select>
      <el-select v-model="selectedTask" placeholder="选择待执行任务" style="width:240px"><el-option v-for="t in tasks" :key="t.id" :value="t.id" :label="t.name" /></el-select>
      <el-button :disabled="!selectedAgent || !selectedTask" :loading="checking" @click="check">检查连接与任务依赖</el-button>
      <el-button type="primary" :disabled="agents.find(a=>a.id===selectedAgent)?.adapter!=='octoagent'" :loading="checking" @click="acceptance">运行真实接入验收</el-button>
      <el-checkbox v-model="acceptanceUnlimitedTokens">验收Token不设上限</el-checkbox>
    </div>
    <p>依赖检查可能调用 Judge 产生少量用量；真实接入验收会调用模型，验证输入文件读取、输出采集和配置回读。验收任务不代表能力测评成绩。</p>
    <el-table v-if="diagnostic" :data="diagnostic.checks"><el-table-column prop="status" label="状态" width="100" /><el-table-column prop="message" label="检查结果" /></el-table>
    <el-table :data="runs" empty-text="尚无真实接入验收记录">
      <el-table-column label="验收实验"><template #default="{row}"><router-link :to="'/experiments/'+row.experiment_id">查看执行与证据</router-link></template></el-table-column>
      <el-table-column prop="status" label="执行状态" /><el-table-column prop="stages.session" label="会话已创建" /><el-table-column prop="stages.completion" label="执行已完成" /><el-table-column prop="stages.artifacts" label="产物已采集" /><el-table-column prop="stages.config" label="配置回读" />
      <el-table-column label="验收结论"><template #default="{row}">{{ row.accepted ? '通过' : row.verdict==='pending' ? '等待结果' : '未通过／待核实' }}</template></el-table-column>
    </el-table>
    <h3>已采集用量</h3><p>Token {{ result.usage.tokens ?? '未采集' }}，覆盖 {{ result.usage.knownAttempts }} / {{ result.usage.totalAttempts }} 次尝试。</p>
    <h3>服务配置</h3><el-descriptions border :column="2"><el-descriptions-item v-for="(v,k) in result.configuration" :key="k" :label="String(k)">{{ typeof v === 'boolean' ? (v ? '已配置' : '未配置') : v }}</el-descriptions-item></el-descriptions>
    <p v-if="result.judgeCalibration">Judge校准：{{ result.judgeCalibration.status==='approved' ? '已有批准策略，具体Rubric以任务预检为准' : '待核实，仅提供参考观测' }}<span v-if="result.judgeCalibration.policyId">（{{ result.judgeCalibration.policyId }}）</span><span v-if="result.judgeCalibration.issue"> · {{ result.judgeCalibration.issue }}</span></p>
    <h3>运行中与失败作业</h3>
    <el-table :data="result.jobs"><el-table-column prop="id" label="作业" /><el-table-column prop="type" label="类型" width="100" /><el-table-column prop="status" label="状态" width="100" /><el-table-column prop="attempts" label="认领次数" width="100" /><el-table-column prop="error_json" label="错误" /></el-table>
  </section>
</template>
