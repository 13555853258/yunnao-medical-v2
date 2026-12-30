<template><div ref="host" class="volume" role="img" :aria-label="data.map(d => d.name + ' ' + d.value + '人次').join('，')" /></template>
<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { init, use, graphic, type ECharts } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer])
const props = defineProps<{ data: { name: string, value: number }[], bars?: boolean }>()
const host = ref<HTMLDivElement>()
let chart: ECharts | undefined
let fontSize = 14
const observer = new ResizeObserver(() => {
  chart?.resize()
  const size = host.value!.clientWidth >= 420 ? 16 : 14
  if (size !== fontSize) {
    fontSize = size
    render()
  }
})
function render() {
  const names = props.data.map(d => d.name)
  const axis = { axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: '#59736c', fontSize } }
  const category = { ...axis, type: 'category', data: names }
  const value = { ...axis, type: 'value', splitNumber: 3, minInterval: 1, splitLine: { lineStyle: { color: '#e8efec', type: 'dashed' } } }
  const bars = props.bars
  chart?.setOption({
    animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    animationDuration: 520, animationDurationUpdate: 380,
    grid: { top: bars ? 2 : 11, left: 3, right: bars ? 46 : 23, bottom: bars ? 0 : 3, containLabel: true },
    tooltip: { trigger: 'axis', confine: true, renderMode: 'richText' },
    xAxis: bars ? { ...value, show: false } : { ...category, boundaryGap: false },
    yAxis: bars ? { ...category, inverse: true, axisLabel: { ...axis.axisLabel, fontSize: fontSize + 1, width: (fontSize + 1) * 6, overflow: 'truncate', interval: 0 } } : value,
    series: [{
      name: '到诊人次', data: props.data.map(d => d.value),
      ...(bars ? {
        type: 'bar', barWidth: '38%', barMaxWidth: 15, showBackground: true, backgroundStyle: { color: '#edf4f1', borderRadius: 6 },
        label: { show: true, position: 'right', fontSize: fontSize + 1, fontWeight: 600, color: '#155348' },
        itemStyle: { color: '#239779', borderRadius: 6 },
      } : {
        type: 'line', smooth: 0.22, symbolSize: 7, itemStyle: { color: '#138368' },
        lineStyle: { width: 3 }, areaStyle: { color: new graphic.LinearGradient(0, 0, 0, 1,
          [{ offset: 0, color: '#70cfb7' }, { offset: 1, color: '#effaf6' }]) },
      }),
    }],
  })
}
onMounted(() => {
  chart = init(host.value!)
  observer.observe(host.value!)
  render()
})
watch(() => props.data, render)
onBeforeUnmount(() => { observer.disconnect(); chart?.dispose() })
</script>
<style scoped>.volume{contain:size;flex:1;min-height:104px;min-width:0}</style>
