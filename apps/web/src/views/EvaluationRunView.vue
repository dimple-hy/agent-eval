<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, errorMessage } from '../api'
const route = useRoute()
const report = ref<Awaited<ReturnType<typeof api.runEvidence>> | null>(null)
const error = ref('')
onMounted(async () => {
  try { report.value = await api.runEvidence(String(route.params.id)) }
  catch (e) { error.value = errorMessage(e) }
})
</script>
<template>
  <el-alert v-if="error" :title="error" type="error" />
  <section v-if="report" class="card">
    <h2 class="card-title">评价证据</h2>
    <el-descriptions border :column="3">
      <el-descriptions-item label="判定">{{ report.verdict }}</el-descriptions-item>
      <el-descriptions-item label="得分">{{ report.score == null ? '暂无得分' : report.score.toFixed(1) }}</el-descriptions-item>
      <el-descriptions-item label="证据覆盖">{{ (100 * report.coverage).toFixed(1) }}%</el-descriptions-item>
    </el-descriptions>
    <el-alert v-if="report.review" title="当前判定包含人工复核" type="info" :closable="false" />
    <p v-if="report.review">复核人：{{report.review.reviewer}} · 复核结论：{{report.review.verdict}} · 依据：{{report.review.reason}}</p>
    <p>{{ report.experimentMode === 'formal' ? '正式实验' : '调试实验' }} · {{ report.formal ? '评价证据完整' : '参考分或待核实' }}</p>
    <p v-if="report.policyHash" style="overflow-wrap:anywhere">评分口径：{{ report.policyHash }}</p>
    <template v-if="report.explanation">
      <p>{{ report.explanation.formula }}</p><p>{{ report.explanation.scope }}</p>
      <el-table :data="report.explanation.reasons" empty-text="未发现阻断项；判定以当前评分及复核为准"><el-table-column prop="message" label="判定依据" /><el-table-column prop="action" label="处理建议" /></el-table>
      <el-table :data="report.explanation.metrics"><el-table-column prop="metricId" label="指标" /><el-table-column prop="weight" label="权重" /><el-table-column prop="rating" label="评级（0~5）" /><el-table-column prop="coverage" label="证据状态" /></el-table>
    </template>
    <p v-else>历史评价未保存解释，可通过执行详情重新评价生成。</p>
    <el-collapse>
      <el-collapse-item v-for="record in report.records" :key="record.key" :title="record.key + ' · ' + record.evaluation.status">
        <el-alert v-if="record.evaluation.error" :title="record.evaluation.error" type="warning" />
        <div v-for="evidence in record.evidence" :key="evidence.id" style="margin: 12px 0">
          <el-image v-if="evidence.type === 'file' && evidence.ref.startsWith('/api/trials/')" :src="evidence.ref" :preview-src-list="[evidence.ref]" style="max-width: 100%; max-height: 400px" fit="contain" />
          <strong>{{ evidence.ref }}</strong>
          <pre style="white-space: pre-wrap; overflow-wrap: anywhere">{{ JSON.stringify(evidence.content, null, 2) }}</pre>
        </div>
      </el-collapse-item>
    </el-collapse>
  </section>
</template>
