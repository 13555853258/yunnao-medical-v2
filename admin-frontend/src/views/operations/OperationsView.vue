<template>
  <main ref="board" class="cockpit" :class="{ expanded }" @keydown.esc="leave">
    <header>
      <h1>智慧医院运营驾驶舱</h1>
      <time>{{ today }} · {{ loading ? '刷新中' : updated + ' 已刷新' }}</time>
      <div class="actions">
        <span v-if="errors.length">部分数据不可用</span>
        <button :disabled="loading" title="刷新数据" @click="refresh"><el-icon><Refresh /></el-icon></button>
        <button @click="toggle"><el-icon><FullScreen /></el-icon>{{ expanded ? '退出全屏' : '全屏' }}</button>
      </div>
    </header>
    <div class="metrics">
      <div v-for="(item,i) in metrics" :key="item.label" :title="item.tip">
        <el-icon><component :is="item.icon" /></el-icon>
        <div>{{ item.label }}<strong>{{ animated[i] ?? '—' }} <small>{{ item.unit }}</small></strong></div>
      </div>
    </div>
    <div class="middle">
      <div class="stack">
        <section>
          <h2>门诊到诊趋势 <small>近七日 · 人次</small></h2>
          <VolumeChart v-if="trend.length" :data="trend" />
          <p v-else>{{ empty('到诊') }}</p>
        </section>
        <section>
          <h2>科室到诊排行 <small>本周 · 前六名</small></h2>
          <VolumeChart v-if="current?.ranking.length" bars :data="current.ranking" />
          <p v-else>{{ empty('本周到诊') }}</p>
        </section>
      </div>
      <HospitalModel v-model="selected" :loads="loads" :rooms="roomRows" />
      <section class="right">
        <h2>检查室运行状态 <small>候检人数</small></h2>
        <div class="counts" title="正常 0–2 人，繁忙 3–7 人，拥堵 8 人及以上">
          <div v-for="key in levels" :key="key" :class="key">
            <b>{{ rooms ? roomRows.filter(r => r.level === key).length : '—' }}</b>{{ labels[key] }}
          </div>
        </div>
        <div class="rooms" :class="{ all: showAll }">
          <button v-for="r in visibleRooms" :key="r.id" :class="{ active: selected === r.id }"
            :disabled="!r.floor" @click="selected = r.id">
            <span v-if="r.floor">{{ r.floor }}F</span>
            <div>{{ r.name }}<small>{{ r.count == null ? '暂无队列数据' : r.count + ' 人候检' }}</small></div>
            <em :class="r.level">{{ r.status || labels[r.level] }}</em>
          </button>
        </div>
        <el-button v-if="roomRows.length > 4" text @click="showAll = !showAll">
          {{ showAll ? '收起检查室' : '查看全部 ' + roomRows.length + ' 个点位' }}
          <el-icon><ArrowUp v-if="showAll" /><ArrowDown v-else /></el-icon>
        </el-button>
      </section>
    </div>
    <div class="bottom">
      <section>
        <h2>AI 智能服务 <router-link to="/qa-quality">问答质量 ›</router-link></h2>
        <div class="services">
          <el-progress v-if="summary?.total_questions" type="circle" :width="96" :stroke-width="7"
            color="#108967" :percentage="matchRate">
            <b>{{ matchRate }}%</b><small>匹配率</small>
          </el-progress>
          <div class="service-list">
            <div class="row" v-for="[label,value] in services" :key="label">{{ label }}<b>{{ value ?? '—' }} <small>次</small></b></div>
          </div>
        </div>
      </section>
      <section>
        <h2>诊疗业务流转 <small>今日导诊关联</small></h2>
        <div class="flow">
          <div v-for="[label,value] in flow" :key="label"><b>{{ value ?? '—' }}</b>{{ label }}</div>
        </div>
        <small>按今日推荐记录追踪，不含其他就诊来源</small>
      </section>
      <section>
        <h2>运营提醒 <router-link to="/schedules">门诊排班 ›</router-link></h2>
        <ul><li v-for="(line,i) in reminders" :key="i">{{ line }}</li><li v-if="!reminders.length">{{ loading ? '正在刷新' : '暂无提醒' }}</li></ul>
      </section>
    </div>
  </main>
</template>
<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import HospitalModel from './HospitalModel.vue'
import VolumeChart from './VolumeChart.vue'
import { loadLevel } from './metrics'
import { labels, examRooms, type Loads } from './scene'
import { useOperations } from './useOperations'

const { rooms, today, updated, loading, errors, refresh, trend, current, resources, summary, reminders, flow } = useOperations()
const selected = ref('')
const showAll = ref(false)
const levels = ['normal', 'busy', 'tight'] as const
const roomRows = computed(() => {
  const data = new Map(rooms.value?.map(r => [r.id, r]))
  const points = new Map(examRooms.map(r => [r.id, r]))
  return [...new Set([...data.keys(), ...points.keys()])].map(id => {
    const item = data.get(id), point = points.get(id)
    const status = item?.status === 'CLOSED' ? '关闭' : item?.status === 'SUSPENDED' ? '暂停' : ''
    const count = item?.waiting_count
    return { id, name: item?.name ?? point?.name ?? id, floor: point?.floor, count, status,
      level: loadLevel(status ? undefined : count) }
  }).sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
})
const visibleRooms = computed(() => {
  if (showAll.value) return roomRows.value
  const top = roomRows.value.slice(0, 4)
  const active = roomRows.value.find(r => r.id === selected.value)
  return active && !top.includes(active) ? [...top.slice(0, 3), active] : top
})
const loads = computed<Loads>(() => Object.fromEntries(roomRows.value.map(r => [r.id, r.level])))
const matchRate = computed(() => {
  const s = summary.value
  return s?.total_questions ? Math.max(0, Math.round(100 * (1 - s.unresolved_questions / s.total_questions))) : 0
})
function empty(key: string) {
  return loading.value ? '正在加载' : errors.value.some(s => s.includes(key)) ? '统计加载失败' : '暂无到诊统计'
}
const metrics = computed(() => [
  { label: '今日到诊', unit: '人次', value: current.value?.today, icon: 'User', tip: '已签到或有就诊记录的有效预约' },
  { label: '今日排班医生', unit: '人', value: resources.value?.doctors, icon: 'Avatar', tip: '今日实际已发布号源按医生去重，不代表实际在岗' },
  { label: '今日号源', unit: '个', value: resources.value?.capacity, icon: 'Calendar', tip: '今日实际已发布号源总容量，非剩余数量' },
  { label: '开诊科室', unit: '个', value: resources.value?.departments, icon: 'OfficeBuilding', tip: '今日实际有已发布号源的科室去重数' },
  { label: 'AI 导诊推荐', unit: '次', value: summary.value?.triage_recommendations, icon: 'Guide', tip: '今日导诊推荐记录数' },
])
const services = computed(() => [
  ['今日问答', summary.value?.total_questions],
  ['协助请求', summary.value?.assistance_requests],
  ['未匹配查询', summary.value?.unresolved_questions],
] as const)
const animated = ref<(number | undefined)[]>([])
let frame = 0
watch(metrics, items => {
  cancelAnimationFrame(frame)
  const start = performance.now(), from = animated.value
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  function update(now: number) {
    const t = reduced ? 1 : Math.min(1, (now - start) / 420)
    animated.value = items.map(({value}, i) => value == null ? undefined :
      Math.round(value + ((from[i] ?? 0) - value) * (1 - t) ** 3))
    if (t < 1) frame = requestAnimationFrame(update)
  }
  update(start)
})
const board = ref<HTMLElement>()
const expanded = ref(false)
function sync() { expanded.value = document.fullscreenElement === board.value }
function leave() {
  if (document.fullscreenElement === board.value) void document.exitFullscreen()
  expanded.value = false
}
async function toggle() {
  if (expanded.value) return leave()
  try { await board.value!.requestFullscreen() }
  catch { expanded.value = true }
}
onMounted(() => document.addEventListener('fullscreenchange', sync))
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', sync)
  cancelAnimationFrame(frame)
})
</script>
<style scoped src="./operations.css"></style>
