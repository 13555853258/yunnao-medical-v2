<template>
  <view class="exam">
    <view class="tabs">
      <button v-for="(item, i) in reports" :key="i" :class="{ selected: i === active }"
        :disabled="busy" @tap="active = i">{{ item.exam_name || '报告 ' + (i + 1) }}{{ duplicate(item) ? (item.source ? ' · 院内' : ' · 手填') + (i + 1) : '' }}</button>
      <button :disabled="busy" @tap="add">＋ 添加报告</button>
    </view>
    <view v-if="report" :key="active" class="editor">
      <view class="row">
        <text>{{ report.source ? '院内报告 · 可补充摘要' : '可填写结果或仅上传图片' }}</text>
        <button v-if="reports.length > 1 || hasContent(report)" :disabled="busy" @tap="remove">移除</button>
      </view>
      <view class="row"><text>检查名称</text>
        <text v-if="report.source">{{ report.exam_name }}</text>
        <ExamNameCombobox v-else v-model="report.exam_name" :suggestions="suggestions" :disabled="busy" />
      </view>
      <picker mode="date" :value="report.reported_at" :end="hospitalDate()" :disabled="busy || !!report.source"
        @change="report.reported_at = $event.detail.value">
        <view class="row"><text>报告日期</text><text>{{ report.reported_at }}</text>
          <image v-if="!report.source" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
        </view>
      </picker>
      <textarea v-model="report.summary" class="report" :disabled="busy" :maxlength="2000"
        placeholder="填写报告结果" placeholder-class="placeholder" />
    </view>
    <text v-if="incomplete >= 0" class="warning">请补全第 {{ incomplete + 1 }} 份报告的名称和结果，或移除该报告。</text>
    <button class="primary" :loading="busy" :disabled="busy || !valid || incomplete >= 0" @tap="emit('submit')">
      {{ ai ? '提交结果' : '提交给医生' }}{{ count ? '（' + count + ' 份报告）' : '' }}
    </button>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { hospitalDate } from '@/api/gateway-triage'
import ExamNameCombobox from '@/components/ExamNameCombobox.vue'
import { blankReport, hasContent, type Report } from './useReports'

const props = defineProps<{ busy: boolean; ai: boolean; suggestions: string[]; valid: boolean; count: number }>()
const emit = defineEmits<{ (e: 'submit'): void }>()
const reports = defineModel<Report[]>({ required: true })
const active = defineModel<number>('active', { required: true })
const report = computed(() => reports.value[active.value])
const incomplete = computed(() => reports.value.findIndex(r => hasContent(r) && (!r.exam_name.trim() || !r.summary.trim())))
function duplicate(item: Report) {
  return item.exam_name && reports.value.some(r => r !== item && r.exam_name === item.exam_name)
}
function add() {
  if (props.busy) return
  const empty = reports.value.findIndex(r => !hasContent(r))
  if (empty >= 0) active.value = empty
  else {
    const next = [...reports.value, blankReport()]
    reports.value = next
    active.value = next.length - 1
  }
}
function remove() {
  const item = report.value
  const drop = () => {
    if (props.busy || report.value !== item) return
    const remaining = reports.value.filter(r => r !== item)
    active.value = Math.max(0, active.value - 1)
    reports.value = remaining.length ? remaining : [blankReport()]
  }
  if (!hasContent(item)) return drop()
  uni.showModal({ title: '移除这份报告？', confirmText: '移除', content: '将移除本次填写的内容，院内原报告不受影响。',
    success: result => { if (result.confirm) drop() } })
}
</script>

<style scoped>
.tabs, .row { display: flex; align-items: center; gap: 12rpx; }
.tabs { flex-wrap: wrap; margin: 14rpx 0; }
button { margin: 0; padding: 8rpx 14rpx; border-radius: 12rpx; color: var(--yn-teal-text); font-size: 25rpx; line-height: 1.6; }
button::after { border: none; }
.selected { background: var(--yn-teal-light); box-shadow: inset 0 0 0 1px var(--yn-teal-mark); }
.row { min-height: 70rpx; border-bottom: 1rpx solid var(--yn-rail); }
.row:first-child { justify-content: space-between; font-size: 24rpx; color: var(--yn-muted); }
.row > text:first-child { flex: none; color: var(--yn-muted); }
.row image { width: 28rpx; height: 28rpx; margin-left: auto; }
.report { display: block; box-sizing: border-box; width: 100%; background: var(--yn-hover); padding: 14rpx 18rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; margin: 16rpx 0; height: 148rpx; font-size: 28rpx; }
.warning { display: block; font-size: 24rpx; color: #a33123; margin-bottom: 12rpx; }
.primary { position: sticky; bottom: 0; z-index: 1; background: var(--yn-accent); color: white; font-size: 28rpx; line-height: 64rpx; }
.primary[disabled] { background: #e5eae7; color: var(--yn-muted); }
</style>
