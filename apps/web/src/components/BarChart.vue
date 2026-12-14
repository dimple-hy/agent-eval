<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import { useECharts } from '../composables/useECharts'

const props = withDefaults(
  defineProps<{
    categories: string[]
    series: Array<{ name: string; data: Array<number | null>; color?: string }>
    height?: number
    yAxisName?: string
    stack?: boolean
  }>(),
  { height: 320, stack: false },
)

const option = computed<EChartsOption | null>(() => {
  if (!props.categories.length || !props.series.length) return null
  const series = props.series.map((s) => ({
    name: s.name,
    type: 'bar' as const,
    data: s.data,
    stack: props.stack ? 'total' : undefined,
    barMaxWidth: 42,
    itemStyle: s.color ? { color: s.color } : undefined,
  }))
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { bottom: 0, textStyle: { color: '#606266' } },
    grid: { left: 8, right: 16, top: 24, bottom: 40, containLabel: true },
    xAxis: {
      type: 'category',
      data: props.categories,
      axisLabel: { color: '#606266', interval: 0, rotate: props.categories.length > 6 ? 24 : 0 },
      axisLine: { lineStyle: { color: '#dcdfe6' } },
    },
    yAxis: {
      type: 'value',
      name: props.yAxisName,
      nameTextStyle: { color: '#909399' },
      axisLabel: { color: '#606266' },
      splitLine: { lineStyle: { color: '#f0f2f5' } },
    },
    series,
  }
})

const { el } = useECharts(() => option.value, () => props)
</script>

<template>
  <div ref="el" class="chart-box" :style="{ height: height + 'px' }" />
</template>
