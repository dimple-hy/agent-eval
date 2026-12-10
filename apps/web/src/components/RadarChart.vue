<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import { useECharts } from '../composables/useECharts'

const props = withDefaults(
  defineProps<{
    indicators: Array<{ name: string; max?: number }>
    series: Array<{ name: string; value: number[]; color?: string }>
    height?: number
  }>(),
  { height: 320 },
)

const option = computed<EChartsOption | null>(() => {
  if (!props.indicators.length || !props.series.length) return null
  const all = props.series.flatMap((s) => s.value)
  const maxFromData = all.length ? Math.max(...all, 0) : 0
  const indicators = props.indicators.map((ind, i) => {
    const colMax = props.series.reduce((m, s) => Math.max(m, s.value[i] ?? 0), 0)
    return {
      name: ind.name,
      max: ind.max ?? Math.max(5, Math.ceil(Math.max(maxFromData, colMax) * 1.2)),
    }
  })
  return {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0, textStyle: { color: '#606266' } },
    radar: {
      indicator: indicators,
      radius: '62%',
      splitArea: { areaStyle: { color: ['#f7f9fc', '#eef1f6'] } },
      axisName: { color: '#606266', fontSize: 12 },
    },
    series: [
      {
        type: 'radar',
        data: props.series.map((s) => ({
          name: s.name,
          value: s.value,
          areaStyle: s.color ? { color: s.color + '33' } : undefined,
          lineStyle: s.color ? { color: s.color } : undefined,
          itemStyle: s.color ? { color: s.color } : undefined,
        })),
      },
    ],
  }
})

const { el } = useECharts(() => option.value, () => props)
</script>

<template>
  <div ref="el" class="chart-box" :style="{ height: height + 'px' }" />
</template>
