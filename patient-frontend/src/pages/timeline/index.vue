<template>
  <view class="page">
    <view class="heading">
      <view>
        <text class="tag">CARE HISTORY</text>
        <text class="title">就医动态</text>
      </view>
      <button class="action" :disabled="loading" @tap="refresh">刷新</button>
    </view>
    <view class="filters">
      <button v-for="tab in tabs" :key="tab.key" :class="{ selected: filter === tab.key }"
        @tap="filter = tab.key">{{ tab.name }}{{ tab.key === 'unread' ? ' (' + unread.length + ')' : '' }}</button>
    </view>
    <view class="summary">
      <text>{{ filter === 'unread' ? '本机未读提醒' : '按北京时间倒序显示，不含演示记录' }}</text>
      <button v-if="visibleUnread.length" class="action" @tap="readAll">本页标为已读</button>
    </view>
    <view v-if="error" role="alert" class="error">{{ error }}</view>
    <view v-for="day in days" :key="day.date" class="day">
      <text class="date">{{ day.date }}</text>
      <navigator v-for="row in day.items" :key="row.key" :url="row.url" class="entry"
        hover-class="pressed" @tap="open(row)">
        <view class="line">
          <view class="time">{{ timestamp(row.time).slice(11) || '—' }}</view>
          <view class="content">
            <view class="label">
              <text>{{ sources[row.source] }}</text>
              <text v-if="isUnread(row)" class="unread">未读</text>
            </view>
            <text class="subject">{{ row.title }}</text>
          </view>
          <text class="status">{{ row.status }}</text>
          <text class="arrow">›</text>
        </view>
      </navigator>
    </view>
    <text v-if="loading" class="empty">正在加载就医动态…</text>
    <text v-else-if="!days.length && !error" class="empty">{{ filter === 'unread' ? '暂无未读提醒' : '暂无相关动态' }}</text>
    <button v-if="!loading && more" class="more" @tap="loadMore">{{ failed.length ? '继续加载并重试' : '加载更多' }}</button>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { channels, loadTimeline, mergeTimeline, sources, type Source, type TimelineEntry } from '@/api/gateway-timeline'
import { markRead, readIds } from '@/utils/timeline-notices'
import { useAuthStore } from '@/stores/auth'
import { isCurrent, requirePatient, timestamp } from '../billing/shared'

const tabs = [{ key: 'all', name: '全部' }, { key: 'unread', name: '未读' },
  ...channels.map(key => ({ key, name: sources[key] }))]
const auth = useAuthStore()
const filter = ref('all')
const loading = ref(false)
const rows = ref<TimelineEntry[]>([])
const seen = ref(new Set<string>())
const error = ref('')
const failed = ref<Source[]>([])
const offsets = ref<Partial<Record<Source, number>>>({})
const more = computed(() => !!Object.keys(offsets.value).length)
const isUnread = (row: TimelineEntry) => !!row.notice && !seen.value.has(row.key)
const unread = computed(() => rows.value.filter(isUnread))
const visible = computed(() => filter.value === 'all' ? rows.value
  : filter.value === 'unread' ? unread.value : rows.value.filter(row => row.source === filter.value))
const visibleUnread = computed(() => visible.value.filter(isUnread))
const days = computed(() => {
  const groups: { date: string; items: TimelineEntry[] }[] = []
  for (const row of visible.value) {
    const date = timestamp(row.time).slice(0, 10)
    if (groups[groups.length - 1]?.date !== date) groups.push({ date, items: [] })
    groups[groups.length - 1].items.push(row)
  }
  return groups
})

let generation = 0
let owner = ''
let token = ''

function acknowledge(keys: string[]) {
  if (!isCurrent(token) || auth.gatewayProfile?.patient_id !== owner) return
  markRead(owner, keys)
  for (const key of keys) seen.value.add(key)
}
function open(row: TimelineEntry) {
  if (isUnread(row)) acknowledge([row.key])
}
function readAll() {
  acknowledge(visibleUnread.value.map(row => row.key))
}

function leave() {
  generation++
  loading.value = false
}
function refresh() {
  leave()
  rows.value = []
  error.value = ''
  failed.value = []
  offsets.value = { visit: 0, consult: 0, order: 0, exam: 0 }
  void loadMore()
}
async function loadMore() {
  if (loading.value || !more.value) return
  const current = generation
  const credential = requirePatient()
  if (!credential) { rows.value = []; return }
  if (token !== credential) {
    rows.value = []
    offsets.value = { visit: 0, consult: 0, order: 0, exam: 0 }
    token = credential
  }
  loading.value = true
  try {
    if (!auth.gatewayProfile) await auth.loadProfile()
    const patient = auth.gatewayProfile?.patient_id
    if (current !== generation) return
    if (!isCurrent(credential)) {
      rows.value = []
      error.value = '登录信息已变化，请重新打开就医动态。'
      return
    }
    if (!patient) throw Error('无法读取就诊人信息，请重新登录。')
    const result = await loadTimeline(offsets.value)
    if (current !== generation) return
    if (!isCurrent(credential) || auth.gatewayProfile?.patient_id !== patient) {
      rows.value = []
      error.value = '登录信息已变化，请重新打开就医动态。'
      return
    }
    owner = patient
    seen.value = readIds(patient)
    rows.value = mergeTimeline(rows.value, result.entries)
    offsets.value = result.next
    failed.value = result.failures
    error.value = failed.value.length ? failed.value.map(source => sources[source]).join('、') + '暂时无法加载，请稍后重试。' : ''
  } catch {
    if (generation === current) {
      if (!isCurrent(credential)) rows.value = []
      error.value = '暂时无法加载就医动态，请刷新重试。'
    }
  } finally {
    if (generation === current) loading.value = false
  }
}
onLoad(query => { if (query?.unread === '1') filter.value = 'unread' })
onShow(refresh)
onHide(leave)
onUnload(leave)
</script>

<style scoped>
.page { background: var(--yn-hover); color: var(--yn-ink); min-height: calc(100vh - var(--window-top, 0px)); padding: 22rpx 24rpx calc(40rpx + env(safe-area-inset-bottom)); box-sizing: border-box; font-size: 26rpx; }
.heading, .line, .summary, .label { display: flex; align-items: center; gap: 14rpx; }
.heading, .summary { justify-content: space-between; }
.tag, .title, .date, .subject, .empty { display: block; }
.tag { color: var(--yn-muted); letter-spacing: 2rpx; font-size: 18rpx; }
.title { border-left: 6rpx solid var(--yn-teal-mark); margin: 10rpx 0; padding-left: 12rpx; font-size: 36rpx; font-weight: 700; line-height: 1.2; }
button { background: white; border: 1rpx solid var(--yn-line); border-radius: 6rpx; margin: 0; font-size: 25rpx; line-height: 68rpx; padding: 0; white-space: nowrap; color: var(--yn-ink); }
button::after { border: none; }
.action { border: 0; background: transparent; color: var(--yn-teal-mark); flex: none; }
.filters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12rpx; margin: 20rpx 0 8rpx; }
.selected { background: var(--yn-accent); color: var(--yn-accent-ink); border-color: var(--yn-accent); }
.summary, .empty, .label, .time { color: var(--yn-muted); font-size: 23rpx; }
.summary { min-height: 68rpx; }
.error { padding: 18rpx 0; color: #9a402d; }
.day { margin-bottom: 24rpx; }
.date { font-weight: 650; padding: 12rpx 0; font-variant-numeric: tabular-nums; }
.entry { padding: 22rpx 16rpx; background: var(--yn-paper); border-bottom: 1rpx solid var(--yn-line); }
.pressed { background: var(--yn-teal-light); }
.time { font-variant-numeric: tabular-nums; align-self: flex-start; min-width: 66rpx; }
.content { flex: 1; min-width: 0; }
.subject { font-weight: 650; margin-top: 6rpx; overflow-wrap: anywhere; font-size: 28rpx; }
.unread { color: #9a402d; font-size: 21rpx; }
.status, .arrow { color: var(--yn-teal-mark); }
.arrow { font-size: 34rpx; }
.empty { padding: 60rpx 0; text-align: center; }
.more { width: 100%; }
</style>
