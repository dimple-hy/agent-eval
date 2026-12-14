<script setup lang="ts">
import {computed,onMounted,ref,watch} from 'vue'
import axios from 'axios'
import BarChart from '../components/BarChart.vue'
import LineChart from '../components/LineChart.vue'
import {errorMessage} from '../api'
interface Point {experimentId:string;name:string;variant:string;agent:string;model?:string;agentVersion?:number;createdAt:number;scopeHash:string;score:number|null;planned:number;judged:number;passed:number;scored:number}
interface Failure {runId:string;trialId:string;experiment:string;task:string;stage:string;attribution:string;message:string;action:string}
interface Coverage {module:string;difficulty:string;tasks:number;published:number;unlabeled:number;families:number}
const includeDebug=ref(false),scope=ref(''),error=ref(''),loading=ref(false)
const points=ref<Point[]>([]),failures=ref<Failure[]>([]),coverage=ref<Coverage[]>([])
async function load(){loading.value=true;try{const r=await axios.get('/api/insights',{params:{includeDebug:includeDebug.value}});points.value=r.data.points;failures.value=r.data.failures;coverage.value=r.data.coverage;if(!points.value.some(p=>p.scopeHash===scope.value))scope.value=points.value[0]?.scopeHash ?? ''}catch(e){error.value=errorMessage(e)}finally{loading.value=false}}
onMounted(load);watch(includeDebug,load)
const scopes=computed(()=>[...new Set(points.value.map(p=>p.scopeHash))])
const selected=computed(()=>points.value.filter(p=>p.scopeHash===scope.value))
const series=computed(()=>[...new Set(selected.value.map(p=>p.agent+' / '+(p.model ?? '默认模型')))].map(name=>({name,data:selected.value.map(p=>p.agent+' / '+(p.model ?? '默认模型')===name?p.score:null)})))
const failureDist=computed(()=>{const counts=new Map<string,number>();for(const f of failures.value){const label=f.stage+' / '+f.attribution;counts.set(label,(counts.get(label) ?? 0)+1)}return {categories:[...counts.keys()],series:[{name:'原因条数（单次可有多项）',data:[...counts.values()]}]}})
const categories=computed(()=>selected.value.map(p=>new Date(p.createdAt).toLocaleDateString()+' '+p.name+' · '+p.variant))
</script>
<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" />
    <el-alert title="仅在相同任务版本与评分口径分组内比较。低样本结果需结合证据；失败归属是初步分类，需人工复核。" type="info" :closable="false" class="mb-16" />
    <section class="card mb-16"><h3>版本趋势与报告</h3>
      <el-switch v-model="includeDebug" active-text="包含调试实验" />
      <el-select v-model="scope" placeholder="选择可比口径" style="width:280px;margin-left:16px"><el-option v-for="s in scopes" :key="s" :value="s" :label="s" /></el-select>
      <LineChart :categories="categories" :series="series" y-axis-name="证据完整的任务均分" />
      <el-table :data="selected" empty-text="暂无所选范围的实验"><el-table-column prop="name" label="实验" /><el-table-column prop="variant" label="变体" /><el-table-column prop="model" label="模型" /><el-table-column prop="agentVersion" label="Agent版本" /><el-table-column prop="score" label="平均分" /><el-table-column prop="scored" label="有正式分试次" /><el-table-column label="判定覆盖"><template #default="{row}">{{row.judged}} / {{row.planned}}</template></el-table-column><el-table-column label="报告"><template #default="{row}"><a :href="'/api/experiments/'+row.experimentId+'/report?format=html'">HTML</a> · <a :href="'/api/experiments/'+row.experimentId+'/report?format=json'">JSON</a> · <router-link :to="'/experiments/'+row.experimentId">详情</router-link></template></el-table-column></el-table>
    </section>
    <section class="card mb-16"><h3>任务覆盖矩阵</h3><p>按模块与难度统计独立任务和页面家族；变体数量不能替代独立能力样本。已发布表示至少一个版本已发布。</p>
      <el-table :data="coverage"><el-table-column prop="module" label="能力模块" /><el-table-column prop="difficulty" label="难度" /><el-table-column prop="tasks" label="独立任务" /><el-table-column prop="published" label="已发布任务" /><el-table-column prop="families" label="已标注页面家族" /><el-table-column prop="unlabeled" label="待标注家族" /></el-table>
    </section>
    <section class="card"><h3>失败与待核实原因</h3><BarChart :categories="failureDist.categories" :series="failureDist.series" /><el-table :data="failures" empty-text="暂无失败或待核实记录"><el-table-column prop="task" label="任务" /><el-table-column prop="stage" label="发生阶段" /><el-table-column prop="attribution" label="初步归属" /><el-table-column prop="message" label="原因" /><el-table-column prop="action" label="建议" /><el-table-column label="证据"><template #default="{row}"><router-link :to="'/evaluation-runs/'+row.runId">查看</router-link></template></el-table-column></el-table></section>
  </div>
</template>
