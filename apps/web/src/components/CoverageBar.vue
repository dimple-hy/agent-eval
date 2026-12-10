<script setup lang="ts">
import { computed } from 'vue'
import { pctNumber } from '../utils/format'

const props = defineProps<{
  /** 0-1 或 0-100 均可 */
  rate?: number | null
  showLabel?: boolean
}>()

const pctVal = computed(() => {
  const v = pctNumber(props.rate)
  return Math.round(v * 10) / 10
})

const text = computed(() =>
  props.rate == null || !Number.isFinite(props.rate) ? '—' : `${pctVal.value}%`,
)

const color = computed(() =>
  pctVal.value >= 90 ? '#67C23A' : pctVal.value >= 60 ? '#E6A23C' : '#F56C6C',
)
</script>

<template>
  <div class="coverage-bar">
    <el-progress :percentage="pctVal" :color="color" :stroke-width="8" :show-text="false" />
    <span class="coverage-bar-text">{{ text }}</span>
  </div>
</template>
