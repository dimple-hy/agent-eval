<script setup lang="ts">
import { computed } from 'vue'
import type { TagType } from '../utils/format'

const props = defineProps<{
  verdict?: string
  score?: number | null
  pass?: boolean | null
  formal?: boolean | null
}>()

const main = computed<{ text: string; type: TagType }>(() => {
  if (props.verdict === 'unverified') return {text: '待核实', type: 'warning'}
  if (props.verdict === 'failed') return {text: '未通过', type: 'danger'}
  if (props.pass != null) {
    return props.pass
      ? { text: '通过', type: 'success' }
      : { text: '未通过', type: 'danger' }
  }
  if (props.score != null && Number.isFinite(props.score)) {
    return { text: props.score.toFixed(1), type: 'primary' }
  }
  return { text: '未评分', type: 'info' }
})
</script>

<template>
  <span class="score-badge">
    <el-tag :type="main.type" size="small" effect="light">{{ main.text }}</el-tag>
    <el-tag v-if="formal != null" :type="formal ? 'success' : 'warning'" size="small" effect="plain" class="ml-4">
      {{ formal ? '正式' : '参考' }}
    </el-tag>
  </span>
</template>

<style scoped>
.ml-4 {
  margin-left: 4px;
}
</style>
