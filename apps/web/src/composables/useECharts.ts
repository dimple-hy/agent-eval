import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import * as echarts from 'echarts'
import type { EChartsOption, EChartsType } from 'echarts'

/**
 * ECharts 生命周期封装：挂载时初始化、数据变化时重绘、窗口 resize 自适应、卸载时 dispose。
 */
export function useECharts(source: () => EChartsOption | null, deps: () => unknown) {
  const el: Ref<HTMLDivElement | null> = ref(null)
  let chart: EChartsType | null = null

  const render = () => {
    if (!chart) return
    const option = source()
    if (option) chart.setOption(option, true)
  }

  const onResize = () => chart?.resize()

  onMounted(() => {
    if (!el.value) return
    chart = echarts.init(el.value)
    render()
    window.addEventListener('resize', onResize)
  })

  watch(deps, render, { deep: true })

  onBeforeUnmount(() => {
    window.removeEventListener('resize', onResize)
    chart?.dispose()
    chart = null
  })

  return { el }
}
